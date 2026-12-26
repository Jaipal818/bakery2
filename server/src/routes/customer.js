import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { one, query } from '../db.js';
import { requireRole } from '../middleware.js';
import { razorpayOrder, uploadImage, validSignature } from '../services/integrations.js';
import { notifyStaff } from '../services/notify.js';
import { createOrder, markPaid, setStatus } from '../services/orders.js';
import { quote, settings } from '../services/pricing.js';
import { fail, id, parse, text } from '../util.js';

export const router = Router();
const customer = requireRole('customer');

const lines = z.array(z.object({ product_id: id, qty: z.number().int().min(1).max(50) })).min(1).max(50);
const checkout = {
  fulfilment: z.enum(['delivery', 'takeaway']), address_id: id.nullish(), coupon: z.string().trim().max(30).nullish(),
  use_points: z.boolean().default(false), scheduled_for: z.iso.datetime({ offset: true }).nullish(),
  instructions: z.string().trim().max(500).default(''), payment_method: z.enum(['cod', 'upi_qr', 'razorpay']).default('cod'),
};

router.post('/quote', customer, async (req, res) => {
  const b = parse({ lines, ...checkout }, req.body);
  const { settings: _, address: __, ...q } = await quote({ query, one }, req.user, b);
  res.json(q);
});

router.post('/orders', customer, async (req, res) => {
  const b = parse({ lines, ...checkout }, req.body);
  const o = await createOrder(req.user, b);
  res.status(201).json({ id: o.id, code: o.code });
});

router.get('/cakes/options', async (req, res) => res.json((await settings({ query })).cake));

router.post('/cakes', customer, async (req, res) => {
  const b = parse({ occasion: z.enum(['Birthday', 'Anniversary', 'Celebration']), flavour: text(40), design: text(40),
    weight_kg: z.number().positive(), eggless: z.boolean(), message: z.string().trim().max(80).default(''),
    image: z.string().max(4_500_000).nullish(), ...checkout }, req.body);
  const c = (await settings({ query })).cake;
  if (!Object.hasOwn(c.flavours, b.flavour) || !Object.hasOwn(c.designs, b.design) || !c.weights.includes(b.weight_kg)) fail(400, 'Choose from the listed options');
  if (!b.scheduled_for || new Date(b.scheduled_for) < new Date(Date.now() + c.notice_hours * 36e5)) fail(400, `Custom cakes need ${c.notice_hours} hours’ notice`);
  const estimate = Math.round((c.flavours[b.flavour] * b.weight_kg + c.designs[b.design] + (b.eggless ? c.eggless_per_kg * b.weight_kg : 0)) * 100);
  const reference = b.image ? await uploadImage(b.image, 'cakes') : null;
  const name = `${b.occasion} cake: ${b.flavour}, ${b.weight_kg} kg, ${b.design}${b.eggless ? ', eggless' : ''}`;
  const o = await createOrder(req.user, { ...b, lines: [{ name, unit_paise: estimate }] }, (db, order) => db.query(
    `insert into cake_bookings(order_id,user_id,occasion,flavour,weight_kg,design,eggless,message,reference_url,deliver_at,estimate_paise)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [order.id, req.user.id, b.occasion, b.flavour, b.weight_kg, b.design, b.eggless, b.message, reference, b.scheduled_for, estimate]));
  res.status(201).json({ id: o.id, code: o.code });
});

router.get('/orders', customer, async (req, res) => {
  res.json(await query(`select o.id,o.code,o.status,o.total_paise,o.payment_method,o.payment_status,o.created_at,o.fulfilment,
      (select string_agg(i.qty || ' × ' || i.name, ', ') from order_items i where i.order_id=o.id) as summary
    from orders o where o.user_id=$1 order by o.id desc limit 100`, [req.user.id]));
});

const owned = async (req) => {
  const o = await one('select * from orders where id=$1 and user_id=$2', [parse({ id }, req.params).id, req.user.id]);
  if (!o) fail(404, 'Order not found');
  return o;
};

router.get('/orders/:id', customer, async (req, res) => {
  const o = await owned(req);
  const shop = (await settings({ query })).shop;
  const driver = await one(
    `select u.name,u.phone,d.lat,d.lng,d.located_at from delivery_assignments a join users u on u.id=a.driver_id join delivery_personnel d on d.user_id=a.driver_id
      where a.order_id=$1 and a.status in ('accepted','completed')`, [o.id]);
  // the driver's position is only shared while this order is on the way
  if (driver && o.status !== 'out_for_delivery') { driver.lat = driver.lng = null; }
  const upi = o.payment_method === 'upi_qr' && o.payment_status !== 'paid' && o.status !== 'cancelled'
    ? `upi://pay?${new URLSearchParams({ pa: shop.upi_id, pn: shop.name, am: (o.total_paise / 100).toFixed(2), cu: 'INR', tn: o.code })}` : null;
  res.json({ ...o, otp: ['delivered', 'cancelled'].includes(o.status) ? null : o.otp, shop, driver: driver || null, upi,
    items: await query('select * from order_items where order_id=$1 order by id', [o.id]),
    cake: await one('select * from cake_bookings where order_id=$1', [o.id]) || null,
    feedback: await one("select * from feedback where order_id=$1 and kind='delivery'", [o.id]) || null });
});

router.post('/orders/:id/cancel', customer, async (req, res) => {
  const o = await owned(req);
  await setStatus(o.id, 'cancelled', req.user.id, (cur) => ['placed', 'accepted'].includes(cur.status) || fail(409, 'We have started preparing this order. Call the bakery to cancel.'));
  res.json({ ok: true });
});

router.post('/orders/:id/razorpay', customer, async (req, res) => {
  const o = await owned(req);
  if (o.payment_method !== 'razorpay' || o.payment_status !== 'pending' || o.status === 'cancelled') fail(409, 'This order does not need an online payment');
  let p = await one('select * from payments where order_id=$1', [o.id]);
  if (!p.gateway_order_id) {
    const g = await razorpayOrder(o.total_paise, o.code);
    p = await one('update payments set gateway_order_id=$1 where id=$2 returning *', [g.id, p.id]);
  }
  res.json({ key: config.razorpay.id, order_id: p.gateway_order_id, amount: o.total_paise, name: req.user.name, email: req.user.email, phone: req.user.phone });
});

router.post('/orders/:id/razorpay/verify', customer, async (req, res) => {
  const o = await owned(req);
  const b = parse({ razorpay_payment_id: text(100), razorpay_signature: text(200) }, req.body);
  const p = await one('select gateway_order_id from payments where order_id=$1', [o.id]);
  if (!p.gateway_order_id || !validSignature(`${p.gateway_order_id}|${b.razorpay_payment_id}`, b.razorpay_signature, config.razorpay.secret))
    fail(400, 'Payment verification failed');
  await markPaid(o.id, b.razorpay_payment_id);
  res.json({ ok: true });
});

router.post('/orders/:id/utr', customer, async (req, res) => {
  const o = await owned(req);
  const { utr } = parse({ utr: z.string().trim().regex(/^[0-9A-Za-z]{10,30}$/, 'enter the UPI reference number') }, req.body);
  if (o.payment_method !== 'upi_qr' || o.payment_status !== 'pending' || o.status === 'cancelled') fail(409, 'This order does not need a UPI reference');
  if (await one('select 1 from payments where reference=$1', [utr])) fail(409, 'That reference number was already used');
  await query("update payments set reference=$1, status='submitted' where order_id=$2", [utr, o.id]);
  await query("update orders set payment_status='submitted' where id=$1", [o.id]);
  await notifyStaff('Verify UPI payment', `${o.code}: reference ${utr}`);
  res.json({ ok: true });
});

router.get('/payments', customer, async (req, res) => res.json(await query(
  'select p.*, o.code from payments p join orders o on o.id=p.order_id where p.user_id=$1 order by p.id desc limit 100', [req.user.id])));

router.get('/loyalty', customer, async (req, res) => res.json(await query(
  'select * from loyalty_points where user_id=$1 order by id desc limit 100', [req.user.id])));

const address = { label: text(30), line: text(200), city: text(60), pincode: z.string().regex(/^\d{6}$/, '6 digit pincode'),
  lat: z.number().min(-90).max(90).nullish(), lng: z.number().min(-180).max(180).nullish() };
router.get('/addresses', customer, async (req, res) => res.json(await query('select * from addresses where user_id=$1 and not deleted order by id', [req.user.id])));
router.post('/addresses', customer, async (req, res) => {
  const b = parse(address, req.body);
  res.status(201).json(await one('insert into addresses(user_id,label,line,city,pincode,lat,lng) values ($1,$2,$3,$4,$5,$6,$7) returning *',
    [req.user.id, b.label, b.line, b.city, b.pincode, b.lat ?? null, b.lng ?? null]));
});
router.delete('/addresses/:id', customer, async (req, res) => {
  await query('update addresses set deleted=true where id=$1 and user_id=$2', [parse({ id }, req.params).id, req.user.id]);
  res.json({ ok: true });
});

router.get('/saved', customer, async (req, res) => res.json(await query('select product_id,kind from saved_products where user_id=$1', [req.user.id])));
router.post('/saved', customer, async (req, res) => {
  const b = parse({ product_id: id, kind: z.enum(['favourite', 'wishlist']), on: z.boolean() }, req.body);
  if (b.on) await query('insert into saved_products(user_id,product_id,kind) values ($1,$2,$3) on conflict do nothing', [req.user.id, b.product_id, b.kind]);
  else await query('delete from saved_products where user_id=$1 and product_id=$2 and kind=$3', [req.user.id, b.product_id, b.kind]);
  res.json({ ok: true });
});

router.post('/reviews', customer, async (req, res) => {
  const b = parse({ product_id: id, rating: z.number().int().min(1).max(5), body: z.string().trim().max(600).default('') }, req.body);
  if (!await one("select 1 from order_items i join orders o on o.id=i.order_id where i.product_id=$1 and o.user_id=$2 and o.status='delivered'", [b.product_id, req.user.id]))
    fail(403, 'You can review a product after it has been delivered to you');
  await query('insert into reviews(product_id,user_id,rating,body) values ($1,$2,$3,$4) on conflict (product_id,user_id) do update set rating=$3, body=$4',
    [b.product_id, req.user.id, b.rating, b.body]);
  res.json({ ok: true });
});

router.get('/feedback', customer, async (req, res) => res.json(await query('select * from feedback where user_id=$1 order by id desc', [req.user.id])));
router.post('/feedback', customer, async (req, res) => {
  const b = parse({ kind: z.enum(['delivery', 'complaint', 'support']), body: text(1000), rating: z.number().int().min(1).max(5).nullish(), order_id: id.nullish() }, req.body);
  if (b.order_id && !await one('select 1 from orders where id=$1 and user_id=$2', [b.order_id, req.user.id])) fail(404, 'Order not found');
  await query('insert into feedback(user_id,order_id,kind,rating,body) values ($1,$2,$3,$4,$5)', [req.user.id, b.order_id || null, b.kind, b.rating || null, b.body]);
  if (b.kind !== 'delivery') await notifyStaff(`New ${b.kind}`, b.body.slice(0, 150));
  res.json({ ok: true });
});

router.get('/notifications', requireRole(), async (req, res) => res.json(await query('select * from notifications where user_id=$1 order by id desc limit 50', [req.user.id])));
router.post('/notifications/read', requireRole(), async (req, res) => {
  await query('update notifications set read=true where user_id=$1', [req.user.id]);
  res.json({ ok: true });
});
