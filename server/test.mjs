// End-to-end API test. Run `bash ../test/setup.sh` first, then `node test.mjs` (from server/).
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { fakeSupabase } from '../test/fake-supabase.mjs';

Object.assign(process.env, { SUPABASE_URL: 'http://127.0.0.1:5599', SUPABASE_ANON_KEY: 'a', SUPABASE_SERVICE_ROLE_KEY: 's', AUTH_RATE_LIMIT: '1000',
  DATABASE_URL: 'postgres://postgres@127.0.0.1:5499/postgres', OWNER_INVITE_CODE: 'own', ADMIN_INVITE_CODE: 'adm',
  RAZORPAY_KEY_ID: 'k', RAZORPAY_KEY_SECRET: 'sec', RAZORPAY_WEBHOOK_SECRET: 'hook', RAZORPAY_BASE_URL: 'http://127.0.0.1:5598' });
const supa = fakeSupabase(5599);
const http = await import('node:http');
const rzp = http.createServer((q, s) => { s.setHeader('Content-Type', 'application/json'); s.end(JSON.stringify({ id: 'order_' + crypto.randomUUID() })); }).listen(5598);
const { app } = await import('./src/app.js');
const { query } = await import('./src/db.js');
const { sweep } = await import('./src/services/orders.js');
const server = app.listen(5597);

let passed = 0;
const ok = (cond, label) => { assert.ok(cond, label); passed++; console.log('  ✓', label); };
async function call(path, { token, body, method = body ? 'POST' : 'GET', status = [200, 201], raw, headers } = {}) {
  const res = await fetch('http://127.0.0.1:5597/api' + path, { method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }), ...headers }, body: raw ?? (body && JSON.stringify(body)) });
  const data = await res.json();
  assert.ok([].concat(status).includes(res.status), `${method} ${path} → ${res.status} ${JSON.stringify(data)}`);
  return data;
}
const account = async (role, email, extra = {}) => {
  await call('/auth/register', { body: { role, email, password: 'password123', name: role + ' user', phone: '9876543210', ...extra } });
  return call('/auth/login', { body: { role, email, password: 'password123' } });
};

await call('/auth/register', { body: { role: 'admin', email: 'x@x.com', password: 'password123', name: 'x', phone: '9876543210' }, status: 403 });
ok(true, 'admin sign-up needs an invite code');
const owner = await account('owner', 'owner@t.in', { invite_code: 'own' });
const admin = await account('admin', 'admin@t.in', { invite_code: 'adm' });
const cust = await account('customer', 'c@t.in', { birthday: '1995-05-05' });
const friend = await account('customer', 'f@t.in', { referral: cust.user.referral_code });
const drv = await account('delivery', 'd@t.in', { vehicle: 'Bike' });
const C = cust.access_token, O = owner.access_token, A = admin.access_token, D = drv.access_token, F = friend.access_token;
await call('/auth/login', { body: { role: 'owner', email: 'c@t.in', password: 'password123' }, status: 403 });
await call('/manage/overview', { token: C, status: 403 });
await call('/manage/overview', { status: 401 });
await call('/manage/users', { token: O, status: 403 });
await call('/delivery', { token: C, status: 403 });
ok(true, 'role checks block the wrong dashboards');

const home = await call('/home');
ok(home.products.length === 27 && home.categories.length === 10, 'catalogue loads');
const dosa = home.products.find((p) => p.name === 'Masala Dosa'), egg = home.products.find((p) => p.name === 'Egg Puff');

await call('/delivery/status', { token: D, method: 'PUT', body: { available: true }, status: 403 });
await call(`/manage/drivers/${drv.user.id}/approve`, { token: O, body: { approved: true } });
await call('/delivery/status', { token: D, method: 'PUT', body: { available: true, lat: 17.386, lng: 78.487 } });
const addr = await call('/addresses', { token: C, body: { label: 'Home', line: '1 Main Road', city: 'Hyderabad', pincode: '500001', lat: 17.40, lng: 78.49 } });

const cart = { lines: [{ product_id: dosa.id, qty: 4 }, { product_id: egg.id, qty: 2 }], fulfilment: 'delivery', address_id: addr.id, coupon: 'welcome50', payment_method: 'cod' };
const q = await call('/quote', { token: C, body: cart });
ok(q.subtotal_paise === 4 * 6000 + 2 * 2500 && q.discount_paise === 10000 && q.items[1].free_qty === 2 && q.total_paise === q.subtotal_paise - 10000 + q.delivery_paise, 'bill: discount price, coupon cap, BOGO, delivery fee');
await call('/quote', { token: C, body: { ...cart, lines: [{ product_id: dosa.id, qty: 50 }, { product_id: dosa.id, qty: 50 }] }, status: 409 });
ok(true, 'cannot order more than stock');

const order = await call('/orders', { token: C, body: { ...cart, instructions: 'less spicy' } });
ok(/^SB-\d{8}-\d{5}$/.test(order.code), 'unique order ID ' + order.code);
const stock = async (id) => (await query('select stock from products where id=$1', [id]))[0].stock;
ok(await stock(dosa.id) === 46 && await stock(egg.id) === 66, 'stock reduced, including free items');
await call('/orders', { token: C, body: cart, status: 400 });
ok(true, 'first-order coupon cannot be reused');
await call(`/orders/${order.id}`, { token: F, status: 404 });
ok(true, "customers cannot see others' orders");

await call(`/manage/orders/${order.id}/status`, { token: O, body: { status: 'ready' }, status: 409 });
await call(`/manage/orders/${order.id}/status`, { token: O, body: { status: 'accepted' } });
await call(`/manage/orders/${order.id}/status`, { token: O, body: { status: 'preparing' } });
let board = await call('/delivery', { token: D });
ok(board.jobs[0]?.status === 'offered' && board.jobs[0].phone === null, 'driver auto-assigned; phone hidden until accepted');
await call(`/delivery/${board.jobs[0].id}/respond`, { token: D, body: { accept: true } });
await call(`/manage/orders/${order.id}/status`, { token: O, body: { status: 'ready' } });
await call(`/delivery/${board.jobs[0].id}/pickup`, { token: D, body: {} });
const tracked = await call(`/orders/${order.id}`, { token: C });
ok(tracked.status === 'out_for_delivery' && tracked.driver.lat && /^\d{4}$/.test(tracked.otp), 'customer sees driver location and OTP');
await call(`/delivery/${board.jobs[0].id}/deliver`, { token: D, body: { otp: tracked.otp === '1111' ? '2222' : '1111' }, status: 400 });
await call(`/delivery/${board.jobs[0].id}/deliver`, { token: D, body: { otp: tracked.otp } });
let me = await call('/auth/me', { token: C });
ok(me.points === Math.floor(q.total_paise / 2000), 'OTP delivery completes and awards loyalty points');
await call('/reviews', { token: C, body: { product_id: dosa.id, rating: 5, body: 'Crisp!' } });
await call('/reviews', { token: F, body: { product_id: dosa.id, rating: 1 }, status: 403 });
ok((await call(`/products/${dosa.id}`)).product.rating === 5, 'only buyers can review; rating shown');
await call('/feedback', { token: C, body: { kind: 'delivery', order_id: order.id, rating: 4, body: 'Quick' } });

// Razorpay
const o2 = await call('/orders', { token: F, body: { lines: [{ product_id: dosa.id, qty: 1 }], fulfilment: 'takeaway', payment_method: 'razorpay' } });
await call(`/manage/orders/${o2.id}/status`, { token: O, body: { status: 'accepted' }, status: 409 });
const g = await call(`/orders/${o2.id}/razorpay`, { token: F, body: {} });
await call(`/orders/${o2.id}/razorpay/verify`, { token: F, body: { razorpay_payment_id: 'pay_1', razorpay_signature: 'forged' }, status: 400 });
const sig = crypto.createHmac('sha256', 'sec').update(`${g.order_id}|pay_1`).digest('hex');
await call(`/orders/${o2.id}/razorpay/verify`, { token: F, body: { razorpay_payment_id: 'pay_1', razorpay_signature: sig } });
ok((await call(`/orders/${o2.id}`, { token: F })).payment_status === 'paid', 'Razorpay signature verified, forged one rejected');
for (const status of ['accepted', 'preparing', 'ready']) await call(`/manage/orders/${o2.id}/status`, { token: O, body: { status } });
const t = await call(`/orders/${o2.id}`, { token: F });
await call(`/manage/orders/${o2.id}/status`, { token: O, body: { status: 'delivered', otp: t.otp } });
ok((await call('/auth/me', { token: F })).points >= 50 && (await call('/auth/me', { token: C })).points >= me.points + 50, 'referral reward to both on first delivery');

const o3 = await call('/orders', { token: F, body: { lines: [{ product_id: dosa.id, qty: 1 }], fulfilment: 'takeaway', payment_method: 'razorpay' } });
const g3 = await call(`/orders/${o3.id}/razorpay`, { token: F, body: {} });
const hook = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_3', order_id: g3.order_id, amount: g3.amount } } } });
await call('/webhooks/razorpay', { raw: hook, method: 'POST', headers: { 'x-razorpay-signature': 'no' }, status: 400 });
await call('/webhooks/razorpay', { raw: hook, method: 'POST', headers: { 'x-razorpay-signature': crypto.createHmac('sha256', 'hook').update(hook).digest('hex') } });
const before = await stock(dosa.id);
await call(`/orders/${o3.id}/cancel`, { token: F, body: {} });
ok(await stock(dosa.id) === before + 1, 'cancellation restores stock');
const pay = (await call('/manage/payments', { token: A })).find((p) => p.order_id === o3.id);
ok(pay.status === 'refund_pending', 'webhook-paid then cancelled order awaits refund');
await call(`/manage/payments/${pay.id}/refunded`, { token: A, body: {} });

// Unpaid online orders expire
const o4 = await call('/orders', { token: F, body: { lines: [{ product_id: dosa.id, qty: 1 }], fulfilment: 'takeaway', payment_method: 'razorpay' } });
await query("update orders set created_at=now()-interval '1 hour' where id=$1", [o4.id]);
await sweep();
ok((await call(`/orders/${o4.id}`, { token: F })).status === 'cancelled', 'unpaid online order auto-cancels');

// Custom cake + UPI QR
const shop = (await call('/manage/settings', { token: O })).find((s) => s.key === 'shop').value;
await call('/manage/settings/shop', { token: O, method: 'PUT', body: { ...shop, upi_id: 'bakery@upi' } });
const cake = { occasion: 'Birthday', flavour: 'Chocolate', design: 'Floral', weight_kg: 1, eggless: true, message: 'Happy Birthday', fulfilment: 'takeaway', payment_method: 'upi_qr',
  image: 'data:image/png;base64,' + Buffer.from('89504e470d0a1a0a', 'hex').toString('base64') };
await call('/cakes', { token: C, body: { ...cake, scheduled_for: new Date().toISOString() }, status: 400 });
const ck = await call('/cakes', { token: C, body: { ...cake, scheduled_for: new Date(Date.now() + 3 * 864e5).toISOString() } });
const ckd = await call(`/orders/${ck.id}`, { token: C });
ok(ckd.total_paise === 103000 && ckd.cake.reference_url && ckd.upi.startsWith('upi://pay?'), 'cake booking: estimate ₹1030, image upload, UPI link');
await call(`/orders/${ck.id}/utr`, { token: C, body: { utr: '123456789012' } });
await call(`/manage/orders/${ck.id}/verify-payment`, { token: O, body: {} });

// Management
const p = await call('/manage/products', { token: O, body: { category_id: 1, name: 'Test Bun', price_paise: 2000 } });
await call(`/manage/products/${p.id}/stock`, { token: O, body: { change: 10, reason: 'fresh batch', expires_on: new Date().toISOString().slice(0, 10) } });
await call(`/manage/products/${p.id}`, { token: O, method: 'PUT', body: { category_id: 1, name: 'Test Bun', price_paise: 2500 } });
await call(`/manage/products/${p.id}`, { token: O, method: 'DELETE' });
const cat = await call('/manage/categories', { token: O, body: { name: 'Breads', slot: 'all', slot_start: '00:00', slot_end: '23:59' } });
await call(`/manage/categories/${cat.id}`, { token: O, method: 'PUT', body: { name: 'Breads', slot: 'evening', slot_start: '17:00', slot_end: '21:00' } });
await call('/manage/offers', { token: A, body: { title: 'Festival', percent: 10, starts_on: '2020-01-01', ends_on: '2099-01-01' } });
await call('/manage/coupons', { token: A, body: { code: 'NEW10', description: '10% off', kind: 'percent', value: 10 } });
ok((await call('/home')).products.find((x) => x.name === 'Veg Burger').sell_paise === 7110, 'festival offer applies to prices');
const ov = await call('/manage/overview', { token: O });
ok(ov.stats.completed === 2 && ov.stats.revenue_today > 0, 'owner overview totals');
const rep = await call('/manage/reports', { token: O });
ok(rep.daily.length && rep.yearly.length && rep.popular.length && rep.delivery[0].deliveries === 1, 'sales and delivery reports');
ok((await call('/manage/stock-report', { token: O })).length > 0, 'daily stock report');
for (const path of ['customers', 'drivers', 'orders', 'products', 'categories', 'coupons', 'offers', 'settings']) await call('/manage/' + path, { token: O });
for (const path of ['users', 'reviews', 'feedback', 'activity', 'payments']) await call('/manage/' + path, { token: A });
const rv = (await call('/manage/reviews', { token: A }))[0];
await call(`/manage/reviews/${rv.id}/hidden`, { token: A, body: { hidden: true } });
ok((await call(`/products/${dosa.id}`)).reviews.length === 0, 'admin can hide a review');
await call('/manage/broadcast', { token: A, body: { title: 'Offer', body: '10% off' } });
ok((await call('/notifications', { token: C })).length > 3, 'in-app notifications');
for (const path of ['/orders', '/payments', '/loyalty', '/saved', '/feedback', '/cakes/options']) await call(path, { token: C });
await call('/saved', { token: C, body: { product_id: dosa.id, kind: 'wishlist', on: true } });
await call(`/manage/users/${cust.user.id}/active`, { token: A, body: { active: false } });
await call('/auth/me', { token: C, status: 403 });
ok(true, 'deactivated account is locked out');

// Database policies: an anonymous or other user of the public key sees only public data
const { default: pg } = await import('pg');
const c = await new pg.Pool({ connectionString: process.env.DATABASE_URL }).connect();
await c.query('set role anon');
await assert.rejects(c.query('select * from users'), /permission denied/);
await assert.rejects(c.query('update products set price_paise=1'), /permission denied/);
ok((await c.query('select count(*)::int n from products')).rows[0].n > 0, 'RLS: anon reads menu only');
await c.query('set role authenticated');
await c.query(`set request.jwt.claim.sub = '${friend.user.id}'`);
ok((await c.query('select distinct user_id from orders')).rows.every((r) => r.user_id === friend.user.id), 'RLS: users see only their own orders');

console.log(`\n${passed} checks passed`);
server.close(); supa.close(); rzp.close(); process.exit(0);
