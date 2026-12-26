// Owner and admin dashboards
import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { one, query, tx } from '../db.js';
import { requireRole } from '../middleware.js';
import { uploadImage } from '../services/integrations.js';
import { log, notify } from '../services/notify.js';
import { assignDriver, markPaid, setStatus } from '../services/orders.js';
import { fail, id, ist, parse, text } from '../util.js';

export const router = Router();
router.use(requireRole('owner', 'admin'));
const adminOnly = (req, res, next) => (req.user.role === 'admin' ? next() : fail(403, 'Admins only'));
/** Free the jobs of a driver who is suspended, so another driver can be found. */
const releaseJobs = (uid) => query(`update delivery_assignments a set status='expired' from orders o
    where o.id=a.order_id and a.driver_id=$1 and a.status in ('offered','accepted') and o.status<>'out_for_delivery'`, [uid]);
const paramId = (req) => parse({ id }, req.params).id;
const day = "(created_at at time zone 'Asia/Kolkata')";

router.get('/overview', async (req, res) => {
  const today = ist().date;
  const stats = await one(`select count(*)::int as total,
      (count(*) filter (where ${day}::date=$1::date))::int as today,
      (count(*) filter (where status not in ('delivered','cancelled')))::int as pending,
      (count(*) filter (where status='delivered'))::int as completed,
      (count(*) filter (where status='cancelled'))::int as cancelled,
      coalesce(sum(total_paise) filter (where status='delivered' and (delivered_at at time zone 'Asia/Kolkata')::date=$1::date),0)::int as revenue_today,
      coalesce(sum(total_paise) filter (where status='delivered' and to_char(delivered_at at time zone 'Asia/Kolkata','YYYY-MM')=$2),0)::int as revenue_month
    from orders`, [today, today.slice(0, 7)]);
  res.json({ stats,
    low_stock: await query('select id,name,stock,low_stock_at from products where not deleted and stock<=low_stock_at order by stock'),
    expiring: await query(`select i.id,p.name,i.change as qty,i.expires_on from inventory i join products p on p.id=i.product_id
        where i.expires_on between $1::date - 7 and $1::date + 2 and i.change>0 order by i.expires_on`, [today]),
    best: await query(`select i.name, sum(i.qty)::int as sold from order_items i join orders o on o.id=i.order_id
        where o.status<>'cancelled' group by i.name order by sold desc limit 5`) });
});

router.get('/orders', async (req, res) => res.json(await query(
  `select o.id,o.code,o.status,o.fulfilment,o.total_paise,o.payment_method,o.payment_status,o.created_at,o.scheduled_for,o.instructions,o.address_text,
      u.name as customer,u.phone, p.reference,
      (select string_agg(i.qty+i.free_qty || ' × ' || i.name, ', ') from order_items i where i.order_id=o.id) as items,
      (select d.name || ' (' || a.status || ')' from delivery_assignments a join users d on d.id=a.driver_id
        where a.order_id=o.id and a.status in ('offered','accepted','completed')) as driver,
      c.message as cake_message, c.reference_url
    from orders o join users u on u.id=o.user_id join payments p on p.order_id=o.id left join cake_bookings c on c.order_id=o.id
    order by o.id desc limit 200`)));

router.post('/orders/:id/status', async (req, res) => {
  const b = parse({ status: z.enum(['accepted', 'preparing', 'ready', 'cancelled', 'delivered']), otp: z.string().max(4).optional() }, req.body);
  await setStatus(paramId(req), b.status, req.user.id, (o) => {
    // the counter hands over takeaway orders; deliveries are completed by the driver with the OTP
    if (b.status !== 'delivered') return;
    if (o.fulfilment !== 'takeaway') fail(409, 'Delivery orders are completed by the delivery person');
    if (o.otp !== b.otp) fail(400, 'Wrong OTP');
  });
  res.json({ ok: true });
});
router.post('/orders/:id/verify-payment', async (req, res) => {
  const o = await one("select id,code from orders where id=$1 and payment_method='upi_qr' and payment_status='submitted'", [paramId(req)]);
  if (!o) fail(409, 'Nothing to verify');
  await markPaid(o.id);
  await log(req.user.id, `verified UPI payment ${o.code}`);
  res.json({ ok: true });
});
router.post('/orders/:id/assign', async (req, res) => {
  const oid = paramId(req);
  // re-offer to everyone, including drivers who passed earlier
  await query("delete from delivery_assignments where order_id=$1 and status in ('rejected','expired')", [oid]);
  await query('update orders set otp_attempts=0 where id=$1', [oid]);
  await assignDriver(oid);
  res.json({ ok: true });
});

// Products
const product = { category_id: id, name: text(100), description: z.string().trim().max(600).default(''), price_paise: z.number().int().positive().max(10_000_000),
  discount_price_paise: z.number().int().positive().nullish(), low_stock_at: z.number().int().min(0).default(5), available: z.boolean().default(true),
  is_special: z.boolean().default(false), is_combo: z.boolean().default(false), bogo: z.boolean().default(false), image: z.string().max(4_500_000).nullish() };
const COLS = ['category_id', 'name', 'description', 'price_paise', 'discount_price_paise', 'low_stock_at', 'available', 'is_special', 'is_combo', 'bogo'];

router.get('/products', async (req, res) => res.json(await query('select * from products where not deleted order by category_id,id')));
router.post('/products', async (req, res) => {
  const b = parse(product, req.body);
  const image = b.image ? await uploadImage(b.image, 'products') : '';
  const p = await one(`insert into products(${COLS},image_url) values (${COLS.map((_, i) => '$' + (i + 1))},$${COLS.length + 1}) returning *`,
    [...COLS.map((c) => b[c] ?? null), image]);
  await log(req.user.id, `added product ${p.name}`);
  res.status(201).json(p);
});
router.put('/products/:id', async (req, res) => {
  const pid = paramId(req), b = parse(product, req.body);
  const image = b.image ? await uploadImage(b.image, 'products') : null;
  const p = await one(`update products set ${COLS.map((c, i) => `${c}=$${i + 1}`)}, image_url=coalesce($${COLS.length + 1},image_url)
      where id=$${COLS.length + 2} and not deleted returning *`, [...COLS.map((c) => b[c] ?? null), image, pid]);
  if (!p) fail(404, 'Product not found');
  await log(req.user.id, `edited product ${p.name} (₹${p.price_paise / 100})`);
  res.json(p);
});
router.delete('/products/:id', async (req, res) => {
  // soft delete keeps old orders and reports intact
  await query('update products set deleted=true where id=$1', [paramId(req)]);
  await log(req.user.id, `deleted product ${paramId(req)}`);
  res.json({ ok: true });
});
router.post('/products/:id/stock', async (req, res) => {
  const pid = paramId(req);
  const b = parse({ change: z.number().int().min(-10000).max(10000), reason: text(100), expires_on: z.iso.date().nullish() }, req.body);
  await tx(async (db) => {
    const p = await db.one('select stock from products where id=$1 for update', [pid]);
    if (!p) fail(404, 'Product not found');
    if (p.stock + b.change < 0) fail(400, 'Stock cannot go below zero');
    await db.query('update products set stock=stock+$1 where id=$2', [b.change, pid]);
    await db.query('insert into inventory(product_id,change,reason,expires_on,created_by) values ($1,$2,$3,$4,$5)', [pid, b.change, b.reason, b.expires_on || null, req.user.id]);
  });
  res.json({ ok: true });
});
router.get('/stock-report', async (req, res) => {
  const { date } = parse({ date: z.iso.date().default(ist().date) }, req.query);
  res.json(await query(`select p.name,
      coalesce(sum(i.change) filter (where i.change>0 and (i.created_at at time zone 'Asia/Kolkata')::date=$1::date),0)::int as added,
      coalesce(-sum(i.change) filter (where i.change<0 and (i.created_at at time zone 'Asia/Kolkata')::date=$1::date),0)::int as used,
      (p.stock - coalesce(sum(i.change) filter (where (i.created_at at time zone 'Asia/Kolkata')::date>$1::date),0))::int as closing
    from products p left join inventory i on i.product_id=p.id where not p.deleted group by p.id order by p.name`, [date]));
});

// Categories, coupons, offers: same create/update shape
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d/, 'use HH:MM');
const day_ = z.iso.date();
const RESOURCES = {
  categories: { name: text(60), slot: z.enum(['morning', 'afternoon', 'evening', 'all']), slot_start: time, slot_end: time, sort: z.number().int().default(0), active: z.boolean().default(true) },
  coupons: { code: z.string().trim().regex(/^[A-Z0-9]{3,20}$/, '3-20 capital letters or digits'), description: text(120), kind: z.enum(['percent', 'flat', 'free_delivery']),
    value: z.number().int().min(0), min_order_paise: z.number().int().min(0).default(0), max_discount_paise: z.number().int().positive().nullish(),
    first_order_only: z.boolean().default(false), birthday_only: z.boolean().default(false), per_user_limit: z.number().int().positive().default(100),
    expires_on: day_.nullish(), active: z.boolean().default(true) },
  offers: { title: text(100), percent: z.number().int().min(1).max(90), category_id: id.nullish(), starts_on: day_, ends_on: day_, active: z.boolean().default(true) },
};
for (const [table, schema] of Object.entries(RESOURCES)) {
  const cols = Object.keys(schema);
  const values = (req) => {
    const b = parse(schema, req.body);
    if (table === 'coupons' && b.kind === 'percent' && b.value > 90) fail(400, 'Percent discount cannot exceed 90');
    return cols.map((c) => b[c] ?? null);
  };
  router.get(`/${table}`, async (req, res) => res.json(await query(`select * from ${table} order by id`)));
  router.post(`/${table}`, async (req, res) => {
    const row = await one(`insert into ${table}(${cols}) values (${cols.map((_, i) => '$' + (i + 1))}) returning *`, values(req));
    await log(req.user.id, `added to ${table}`);
    res.status(201).json(row);
  });
  router.put(`/${table}/:id`, async (req, res) => {
    const row = await one(`update ${table} set ${cols.map((c, i) => `${c}=$${i + 1}`)} where id=$${cols.length + 1} returning *`, [...values(req), paramId(req)]);
    await log(req.user.id, `edited ${table} ${paramId(req)}`);
    res.json(row);
  });
}

router.get('/settings', async (req, res) => res.json(await query('select * from settings order by key')));
const num = z.number().min(0);
const SETTINGS = {
  shop: z.object({ name: text(60), phone: text(20), whatsapp: z.string().regex(/^\d{10,15}$/), email: z.email(), address: text(300), lat: z.number(), lng: z.number(), opens: time, closes: time, upi_id: z.string().max(80) }),
  delivery: z.object({ base_paise: num, base_km: num, per_km_paise: num, free_above_paise: num, max_km: num }),
  loyalty: z.object({ rupees_per_point: z.number().positive(), max_redeem_percent: num.max(100), referral_points: z.number().int().min(0) }),
  menu: z.object({ enforce_times: z.boolean() }),
  cake: z.object({ flavours: z.record(z.string(), num), designs: z.record(z.string(), num), weights: z.array(z.number().positive()).min(1), eggless_per_kg: num, notice_hours: num }),
};
router.put('/settings/:key', async (req, res) => {
  const schema = SETTINGS[req.params.key];
  if (!schema) fail(404, 'Unknown setting');
  const r = schema.safeParse(req.body);
  if (!r.success) fail(400, r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  await query('update settings set value=$1 where key=$2', [JSON.stringify(r.data), req.params.key]);
  await log(req.user.id, `changed ${req.params.key} settings`);
  res.json({ ok: true });
});

router.get('/customers', async (req, res) => res.json(await query(
  `select u.id,u.name,u.email,u.phone,u.created_at,u.active,
      (select count(*)::int from orders o where o.user_id=u.id and o.status<>'cancelled') as orders,
      (select coalesce(sum(total_paise),0)::int from orders o where o.user_id=u.id and o.status='delivered') as spent_paise
    from users u where u.role='customer' order by spent_paise desc, u.created_at desc limit 500`)));
router.get('/drivers', async (req, res) => res.json(await query(
  `select u.id,u.name,u.phone,u.email,u.active,d.vehicle,d.approved,d.available,
      (select count(*)::int from delivery_assignments a where a.driver_id=d.user_id and a.status='completed') as delivered
    from delivery_personnel d join users u on u.id=d.user_id order by u.name`)));
router.post('/drivers/:uid/approve', async (req, res) => {
  const b = parse({ uid: z.guid() }, req.params), { approved } = parse({ approved: z.boolean() }, req.body);
  await query('update delivery_personnel set approved=$1, available=available and $1 where user_id=$2', [approved, b.uid]);
  if (!approved) await releaseJobs(b.uid);
  await log(req.user.id, `${approved ? 'approved' : 'suspended'} driver ${b.uid}`);
  if (approved) await notify(b.uid, 'Account approved', 'Go online in your dashboard to receive deliveries.');
  res.json({ ok: true });
});

router.post('/broadcast', async (req, res) => {
  const b = parse({ title: text(80), body: text(500) }, req.body);
  const users = await query("select id from users where role='customer' and active");
  for (const u of users) await notify(u.id, b.title, b.body);
  await log(req.user.id, `sent offer "${b.title}" to ${users.length} customers`);
  res.json({ sent: users.length });
});

router.get('/reports', async (req, res) => {
  const delivered = "from orders where status='delivered'";
  const series = (fmt, since) => query(
    `select to_char(delivered_at at time zone 'Asia/Kolkata','${fmt}') as label, sum(total_paise)::int as revenue, count(*)::int as orders
       ${delivered} and delivered_at > now() - interval '${since}' group by 1 order by 1`);
  res.json({
    daily: await series('YYYY-MM-DD', '30 days'), weekly: await series('IYYY-"W"IW', '12 weeks'),
    monthly: await series('YYYY-MM', '12 months'), yearly: await series('YYYY', '10 years'),
    popular: await query(`select i.name as label, sum(i.qty)::int as units, sum(i.qty*i.unit_paise)::int as revenue
        from order_items i join orders o on o.id=i.order_id where o.status='delivered' group by i.name order by units desc limit 50`),
    hours: await query(`select to_char(${day},'HH24') as label, count(*)::int as orders from orders where status<>'cancelled' group by 1 order by 1`),
    patterns: await query(`select label, value from (
        select 'Customers who ordered once' as label, (count(*) filter (where n=1))::int as value, 1 as k from (select count(*) n ${delivered} group by user_id) a
        union all select 'Repeat customers', (count(*) filter (where n>1))::int, 2 from (select count(*) n ${delivered} group by user_id) b
        union all select 'Home delivery orders', (count(*) filter (where fulfilment='delivery'))::int, 3 ${delivered}
        union all select 'Takeaway orders', (count(*) filter (where fulfilment='takeaway'))::int, 4 ${delivered}
        union all select 'Cash on delivery orders', (count(*) filter (where payment_method='cod'))::int, 5 ${delivered}
        union all select 'Online and UPI orders', (count(*) filter (where payment_method<>'cod'))::int, 6 ${delivered}
        union all select 'Average order value (₹)', coalesce(round(avg(total_paise)/100),0)::int, 7 ${delivered}) x order by k`),
    delivery: await query(`select u.name as label, count(*)::int as deliveries,
        round(avg(extract(epoch from (a.completed_at - a.responded_at))/60))::int as avg_minutes,
        (count(*) filter (where o.delivered_at <= o.eta))::int as on_time
      from delivery_assignments a join users u on u.id=a.driver_id join orders o on o.id=a.order_id where a.status='completed' group by u.id,u.name order by deliveries desc`),
  });
});

// Admin only
router.get('/users', adminOnly, async (req, res) => res.json(await query('select id,name,email,phone,role,active,created_at from users order by created_at desc limit 500')));
router.post('/users/:uid/active', adminOnly, async (req, res) => {
  const { uid } = parse({ uid: z.guid() }, req.params), { active } = parse({ active: z.boolean() }, req.body);
  if (uid === req.user.id) fail(400, 'You cannot deactivate yourself');
  await query('update users set active=$1 where id=$2', [active, uid]);
  if (!active) await query('update delivery_personnel set available=false where user_id=$1', [uid]);
  if (!active) await releaseJobs(uid);
  await log(req.user.id, `${active ? 'activated' : 'deactivated'} account ${uid}`);
  res.json({ ok: true });
});
router.get('/payments', adminOnly, async (req, res) => res.json(await query(
  'select p.*,o.code,u.name as customer from payments p join orders o on o.id=p.order_id join users u on u.id=p.user_id order by p.id desc limit 300')));
router.post('/payments/:id/refunded', adminOnly, async (req, res) => {
  const p = await one("update payments set status='refunded' where id=$1 and status='refund_pending' returning *", [paramId(req)]);
  if (!p) fail(409, 'No refund is pending for this payment');
  await query("update orders set payment_status='refunded' where id=$1", [p.order_id]);
  await notify(p.user_id, 'Refund processed', `Your refund of ₹${p.amount_paise / 100} has been processed.`);
  await log(req.user.id, `marked payment ${p.id} refunded`);
  res.json({ ok: true });
});
router.get('/reviews', adminOnly, async (req, res) => res.json(await query(
  'select r.*,p.name as product,u.name as customer from reviews r join products p on p.id=r.product_id join users u on u.id=r.user_id order by r.id desc limit 300')));
router.post('/reviews/:id/hidden', adminOnly, async (req, res) => {
  const { hidden } = parse({ hidden: z.boolean() }, req.body);
  await query('update reviews set hidden=$1 where id=$2', [hidden, paramId(req)]);
  await log(req.user.id, `${hidden ? 'hid' : 'restored'} review ${paramId(req)}`);
  res.json({ ok: true });
});
router.get('/feedback', adminOnly, async (req, res) => res.json(await query(
  "select f.*,u.name as customer,u.phone,o.code from feedback f join users u on u.id=f.user_id left join orders o on o.id=f.order_id order by (f.status='open') desc, f.id desc limit 300")));
router.post('/feedback/:id', adminOnly, async (req, res) => {
  const { reply } = parse({ reply: text(500) }, req.body);
  const f = await one("update feedback set status='resolved', reply=$1 where id=$2 returning *", [reply, paramId(req)]);
  if (!f) fail(404, 'Not found');
  await notify(f.user_id, 'Reply from SHIVAM BAKERY', reply);
  res.json({ ok: true });
});
router.get('/activity', adminOnly, async (req, res) => res.json(await query(
  "select l.id,l.action,l.created_at,coalesce(u.name,'System') as who,u.role from activity_logs l left join users u on u.id=l.user_id order by l.id desc limit 300")));
