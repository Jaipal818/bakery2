import crypto from 'node:crypto';
import { tx, one, query } from '../db.js';
import { fail, ist, km, money } from '../util.js';
import { notify, notifyStaff, log } from './notify.js';
import { quote, settings } from './pricing.js';

export const STATUS = { placed: 'Order Placed', accepted: 'Order Accepted', preparing: 'Preparing', ready: 'Ready for Pickup',
  out_for_delivery: 'Out for Delivery', delivered: 'Delivered', cancelled: 'Cancelled' };
const NEXT = { placed: ['accepted', 'cancelled'], accepted: ['preparing', 'cancelled'], preparing: ['ready', 'cancelled'],
  ready: ['out_for_delivery', 'delivered', 'cancelled'], out_for_delivery: ['delivered', 'cancelled'], delivered: [], cancelled: [] };

async function assertMenuTime(db, items, when) {
  const time = ist(when).time;
  for (const i of items.filter((x) => x.category_id)) {
    const c = await db.one("select name, to_char(slot_start,'HH24:MI') as a, to_char(slot_end,'HH24:MI') as b from categories where id=$1", [i.category_id]);
    if (time < c.a || time > c.b) fail(409, `${i.name} is served from ${c.a} to ${c.b}. Change the delivery time or remove it.`);
  }
}

/** Create an order: price, reserve stock and record payment in one transaction. */
export async function createOrder(user, input, extra) {
  const order = await tx(async (db) => {
    // one checkout at a time per customer, so points and one-use coupons cannot be spent twice
    await db.query('select id from users where id=$1 for update', [user.id]);
    const q = await quote(db, user, input, { lock: true });
    if (input.fulfilment === 'delivery' && !q.address) fail(400, 'Choose a delivery address');
    const when = input.scheduled_for ? new Date(input.scheduled_for) : new Date();
    if (input.scheduled_for && (when < new Date(Date.now() - 60000) || when > new Date(Date.now() + 30 * 864e5)))
      fail(400, 'Choose a time within the next 30 days');
    if (q.settings.menu.enforce_times) await assertMenuTime(db, q.items, when);
    if (input.payment_method === 'upi_qr' && !q.settings.shop.upi_id) fail(400, 'UPI QR payment is not set up yet');
    const paid = q.total_paise === 0;
    const eta = new Date(input.scheduled_for ? when : Date.now() + (25 + Math.ceil((q.distance ?? 3) * 3)) * 60000);
    const a = q.address;
    let o = await db.one(
      `insert into orders(user_id,fulfilment,address_text,lat,lng,scheduled_for,instructions,subtotal_paise,discount_paise,points_used,
         delivery_paise,total_paise,coupon_code,payment_method,payment_status,otp,eta)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) returning id`,
      [user.id, input.fulfilment, a && `${a.line}, ${a.city} - ${a.pincode}`, a?.lat ?? null, a?.lng ?? null,
        input.scheduled_for ? when.toISOString() : null, input.instructions || '', q.subtotal_paise, q.discount_paise, q.points_used,
        q.delivery_paise, q.total_paise, q.coupon_code, input.payment_method, paid ? 'paid' : 'pending',
        String(crypto.randomInt(1000, 10000)), eta.toISOString()]);
    const code = `SB-${ist().date.replaceAll('-', '')}-${String(o.id).padStart(5, '0')}`;
    o = await db.one('update orders set code=$1 where id=$2 returning *', [code, o.id]);
    for (const i of q.items) {
      await db.query('insert into order_items(order_id,product_id,name,qty,free_qty,unit_paise) values ($1,$2,$3,$4,$5,$6)',
        [o.id, i.product_id, i.name, i.qty, i.free_qty, i.unit_paise]);
      if (!i.product_id) continue;
      const n = i.qty + i.free_qty;
      const p = await db.one('update products set stock=stock-$1 where id=$2 returning stock,low_stock_at,name', [n, i.product_id]);
      await db.query('insert into inventory(product_id,change,reason) values ($1,$2,$3)', [i.product_id, -n, `order ${code}`]);
      if (p.stock <= p.low_stock_at && p.stock + n > p.low_stock_at) (o.low ||= []).push(`${p.name}: ${p.stock} left`);
    }
    if (q.points_used) await db.query("insert into loyalty_points(user_id,order_id,points,reason) values ($1,$2,$3,'redeemed')", [user.id, o.id, -q.points_used]);
    await db.query('insert into payments(order_id,user_id,method,amount_paise,status) values ($1,$2,$3,$4,$5)',
      [o.id, user.id, o.payment_method, o.total_paise, o.payment_status]);
    if (extra) await extra(db, o);
    return o;
  });
  await notify(user.id, 'Order placed', `Order ${order.code} for ${money(order.total_paise)} is placed.`);
  await notifyStaff('New order', `${order.code}: ${money(order.total_paise)} (${order.payment_method.toUpperCase()})`);
  if (order.low) await notifyStaff('Low stock', order.low.join(', '));
  return order;
}

async function restock(db, order) {
  for (const i of await db.query('select product_id, qty+free_qty as n from order_items where order_id=$1 and product_id is not null', [order.id])) {
    await db.query('update products set stock=stock+$1 where id=$2', [i.n, i.product_id]);
    await db.query('insert into inventory(product_id,change,reason) values ($1,$2,$3)', [i.product_id, i.n, `cancelled ${order.code}`]);
  }
}

async function reward(db, order) {
  const s = await settings(db);
  const pts = Math.floor(order.total_paise / 100 / s.loyalty.rupees_per_point);
  if (pts) await db.query("insert into loyalty_points(user_id,order_id,points,reason) values ($1,$2,$3,'earned')", [order.user_id, order.id, pts]);
  const u = await db.one('select referred_by from users where id=$1', [order.user_id]);
  const { n } = await db.one("select count(*)::int as n from orders where user_id=$1 and status='delivered'", [order.user_id]);
  if (u.referred_by && n === 1)
    for (const uid of [order.user_id, u.referred_by])
      await db.query("insert into loyalty_points(user_id,order_id,points,reason) values ($1,$2,$3,'referral reward')", [uid, order.id, s.loyalty.referral_points]);
}

/** The only place an order changes status. `check` can veto after the row is locked. */
export async function setStatus(orderId, status, actorId, check) {
  const order = await tx(async (db) => {
    const o = await db.one('select * from orders where id=$1 for update', [orderId]);
    if (!o) fail(404, 'Order not found');
    if (check) await check(o, db);
    if (!NEXT[o.status].includes(status)) fail(409, `An order that is "${STATUS[o.status]}" cannot move to "${STATUS[status]}"`);
    if (status === 'out_for_delivery' && o.fulfilment !== 'delivery') fail(409, 'This is a takeaway order');
    if (status !== 'cancelled' && o.payment_method !== 'cod' && o.payment_status !== 'paid') fail(409, 'Payment has not been verified yet');
    let pay = o.payment_status;
    if (status === 'cancelled') {
      pay = ['paid', 'submitted'].includes(pay) && o.total_paise > 0 ? 'refund_pending' : 'failed';
      await restock(db, o);
      if (o.points_used) await db.query("insert into loyalty_points(user_id,order_id,points,reason) values ($1,$2,$3,'refunded')", [o.user_id, o.id, o.points_used]);
      await db.query("update delivery_assignments set status='cancelled' where order_id=$1 and status in ('offered','accepted')", [o.id]);
    }
    if (status === 'delivered') {
      pay = 'paid';
      await db.query("update delivery_assignments set status='completed', completed_at=now() where order_id=$1 and status='accepted'", [o.id]);
    }
    const updated = await db.one(
      `update orders set status=$1, payment_status=$2, delivered_at=case when $1='delivered' then now() else delivered_at end where id=$3 returning *`,
      [status, pay, o.id]);
    if (pay !== o.payment_status) await db.query('update payments set status=$1 where order_id=$2', [pay, o.id]);
    if (status === 'delivered') await reward(db, updated);
    return updated;
  });
  await log(actorId, `order ${order.code} → ${status}`);
  const otp = status === 'out_for_delivery' || (status === 'ready' && order.fulfilment === 'takeaway') ? ` Share OTP ${order.otp} only when you receive it.` : '';
  await notify(order.user_id, STATUS[status], `Order ${order.code}: ${STATUS[status]}.${otp}`);
  if (['preparing', 'ready'].includes(status)) await assignDriver(order.id);
  return order;
}

/** Offer the order to the closest free driver who has not already declined it. */
export async function assignDriver(orderId) {
  const driverId = await tx(async (db) => {
    await db.query('select pg_advisory_xact_lock(4242)');
    const o = await db.one("select * from orders where id=$1 and fulfilment='delivery' and status in ('preparing','ready')", [orderId]);
    if (!o || await db.one("select 1 from delivery_assignments where order_id=$1 and status in ('offered','accepted')", [orderId])) return null;
    const drivers = await db.query(
      `select d.user_id, d.lat, d.lng,
          (select count(*)::int from delivery_assignments a where a.driver_id=d.user_id and a.status in ('offered','accepted')) as load
         from delivery_personnel d join users u on u.id=d.user_id
        where d.approved and d.available and u.active
          and not exists (select 1 from delivery_assignments a where a.order_id=$1 and a.driver_id=d.user_id and a.status in ('rejected','expired'))`, [orderId]);
    const shop = (await settings(db)).shop;
    const best = drivers.filter((d) => d.load < 3)
      .sort((a, b) => (km(shop, a) ?? 1e9) - (km(shop, b) ?? 1e9) || a.load - b.load)[0];
    if (!best) return null;
    await db.query('insert into delivery_assignments(order_id,driver_id) values ($1,$2)', [orderId, best.user_id]);
    return best.user_id;
  });
  if (driverId) await notify(driverId, 'New delivery', 'You have a delivery request. Open your dashboard to accept or reject it.');
}

export async function markPaid(orderId, gatewayPaymentId) {
  const o = await tx(async (db) => {
    const cur = await db.one('select * from orders where id=$1 for update', [orderId]);
    if (!cur) fail(404, 'Order not found');
    if (['paid', 'refund_pending', 'refunded'].includes(cur.payment_status)) return null;
    // money that arrives after a cancellation must be returned
    const pay = cur.status === 'cancelled' ? 'refund_pending' : 'paid';
    await db.query('update orders set payment_status=$1 where id=$2', [pay, orderId]);
    await db.query('update payments set status=$1, gateway_payment_id=coalesce($2,gateway_payment_id) where order_id=$3', [pay, gatewayPaymentId || null, orderId]);
    return cur;
  });
  if (o) await notify(o.user_id, 'Payment confirmed', `We received ${money(o.total_paise)} for order ${o.code}.`);
}

/** Runs every 30 seconds: unpaid orders expire, unanswered delivery offers move on, birthdays get greeted. */
export async function sweep() {
  for (const o of await query("select id from orders where status='placed' and payment_method<>'cod' and payment_status='pending' and created_at < now() - interval '30 minutes'"))
    await setStatus(o.id, 'cancelled', null, (cur) => cur.payment_status === 'pending' || fail(409, 'paid meanwhile')).catch((e) => console.error(e.message));
  await query("update delivery_assignments set status='expired' where status='offered' and created_at < now() - interval '2 minutes'");
  for (const o of await query("select id from orders o where fulfilment='delivery' and status in ('preparing','ready') and not exists (select 1 from delivery_assignments a where a.order_id=o.id and a.status in ('offered','accepted'))"))
    await assignDriver(o.id);
  const today = ist().date;
  const birthdays = await query(
    `select id,name from users u where role='customer' and active and to_char(birthday,'MM-DD')=$1
        and not exists (select 1 from notifications n where n.user_id=u.id and n.title='Happy birthday!' and n.created_at > now() - interval '300 days')`, [today.slice(5)]);
  if (birthdays.length && await one("select 1 from coupons where code='BIRTHDAY' and active"))
    for (const u of birthdays) await notify(u.id, 'Happy birthday!', `${u.name}, use code BIRTHDAY today for your birthday treat.`);
}
