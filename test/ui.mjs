// Browser walkthrough (needs playwright): start test/dev-server.mjs on a fresh database first.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT || 'playwright');
const base = 'http://localhost:4000', shots = '/tmp/shots';
const browser = await chromium.launch();
const errors = [];
async function person(viewport = { width: 1280, height: 850 }) {
  const ctx = await browser.newContext({ viewport, geolocation: { latitude: 17.39, longitude: 78.488 }, permissions: ['geolocation'] });
  const p = await ctx.newPage();
  p.setDefaultTimeout(8000);
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (d) => d.accept(d.type() === 'prompt' ? p.otp || 'Thanks' : undefined));
  return p;
}
const button = (p, name) => p.getByRole('button', { name, exact: true }).first().click();
async function signup(p, role, email, extra = {}) {
  await p.goto(`${base}/register/${role}`);
  const fill = { 'Full name': `Test ${role}`, Email: email, 'Mobile number': '9876543210', 'Password (8 characters or more)': 'password123', ...extra };
  for (const [l, v] of Object.entries(fill)) await p.getByLabel(l).fill(v);
  await button(p, 'Register');
  await p.getByRole('link', { name: 'Go to login' }).click();
  await p.getByLabel('Email').fill(email);
  await p.getByLabel('Password').fill('password123');
  await p.getByLabel('Remember me').check();
  await button(p, 'Sign in');
  await p.getByRole('button', { name: 'Logout' }).first().waitFor();
}
const step = (s) => console.log('  ✓', s);
try {
  const c = await person(), o = await person(), d = await person({ width: 390, height: 800 }), a = await person(), m = await person({ width: 390, height: 800 });
  await c.goto(base); await c.getByText('Best sellers').or(c.getByText('Served now')).first().waitFor();
  await c.screenshot({ path: `${shots}/home.png` });
  await m.goto(base); await m.getByText('serving now').waitFor(); await m.screenshot({ path: `${shots}/mobile.png` });
  const overflow = await m.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (overflow > 0) errors.push(`mobile overflow ${overflow}px`);
  await signup(c, 'customer', 'c@ui.in'); step('customer registers and signs in');
  await signup(o, 'owner', 'o@ui.in', { 'Invite code': 'own' });
  await signup(a, 'admin', 'a@ui.in', { 'Invite code': 'adm' });
  await signup(d, 'delivery', 'd@ui.in', { 'Vehicle type and number': 'Bike' }); step('owner, admin, delivery sign in');
  await o.goto(`${base}/owner/delivery`); await button(o, 'Approve'); await o.getByRole('button', { name: 'Suspend' }).waitFor();
  await d.reload(); await button(d, 'Go online'); await d.getByText('You are online').waitFor(); step('driver approved and online');

  await c.goto(`${base}/menu?q=dosa`); await button(c, 'Add'); await button(c, 'Increase quantity');
  await c.getByRole('link', { name: /Cart/ }).click();
  await c.getByLabel('House, street, landmark').fill('12 Lake Road'); await c.getByLabel('City').fill('Hyderabad'); await c.getByLabel('Pincode').fill('500001');
  await c.getByRole('button', { name: /Pin my current/ }).click(); await c.getByRole('button', { name: /Location pinned/ }).waitFor();
  await button(c, 'Save address');
  await c.getByLabel('Coupon code').fill('WELCOME50'); await button(c, 'Apply'); await c.getByText('more to use WELCOME50').waitFor(); await button(c, 'Increase quantity'); await button(c, 'Increase quantity'); await button(c, 'Apply'); await c.getByText('Coupon WELCOME50').waitFor();
  await c.screenshot({ path: `${shots}/cart.png`, fullPage: true });
  await button(c, 'Confirm order'); await c.getByRole('heading', { name: 'Receipt' }).waitFor(); step('cart, address, coupon, order placed');

  await o.goto(`${base}/owner/orders`);
  await button(o, 'Accept'); await button(o, 'Start preparing'); await o.getByRole('button', { name: 'Mark ready' }).waitFor();
  await d.reload(); await button(d, 'Accept'); await button(o, 'Mark ready');
  await d.reload(); await button(d, 'Picked up, start delivery');
  await c.reload(); await c.getByText('Your delivery OTP').waitFor();
  const otp = (await c.locator('b.tracking-widest').textContent()).trim();
  await c.screenshot({ path: `${shots}/tracking.png` });
  await d.getByLabel('Customer’s OTP').waitFor(); await d.screenshot({ path: `${shots}/driver.png` });
  await d.getByLabel('Customer’s OTP').fill(otp); await button(d, 'Complete'); await d.getByText('No deliveries waiting.').waitFor(); step('accept, prepare, pick up, OTP delivery');
  await c.reload(); await button(c, 'Post review'); await c.getByText('Review posted').waitFor(); step('review posted');

  await c.goto(`${base}/cake`);
  const d3 = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 16);
  await c.getByLabel('Message on the cake').fill('Happy Birthday');
  await c.getByRole('button', { name: /Takeaway/ }).click(); await c.getByLabel('Delivery date and time').fill(d3);
  await button(c, 'Book this cake'); await c.getByRole('heading', { name: 'Receipt' }).waitFor(); step('custom cake booked');
  for (const tab of ['current-orders', 'previous-orders', 'profile', 'addresses', 'payments', 'favourites', 'wishlist', 'loyalty', 'notifications', 'support']) { await c.goto(`${base}/account/${tab}`); await c.getByRole('heading', { name: 'My account' }).waitFor(); }
  await c.goto(`${base}/account/previous-orders`); await button(c, 'Reorder'); await c.getByText('Bill details').waitFor(); step('account tabs and reorder');

  await o.goto(`${base}/owner/products`); await button(o, '+ Add product');
  await o.getByLabel('Name').fill('Plum Cake'); await o.getByLabel('Price ₹', { exact: true }).fill('250');
  await o.getByLabel('Photo').setInputFiles(`${shots}/home.png`); await button(o, 'Add'); await o.getByRole('cell', { name: 'Plum Cake' }).waitFor(); step('owner adds a product with photo');
  await o.goto(`${base}/owner/offers`); await button(o, '+ Add new'); await o.getByLabel('Code (capitals)').fill('DIWALI10'); await o.getByLabel('Description').fill('10% off'); await o.getByLabel('Percent, or paise for flat').fill('10'); await button(o, 'Add'); await o.getByRole('cell', { name: 'DIWALI10' }).waitFor();
  await o.goto(`${base}/owner/categories`); await button(o, '+ Add new'); await o.getByLabel('Name').fill('Breads'); await button(o, 'Add'); await o.getByRole('cell', { name: 'Breads' }).waitFor(); step('owner adds a coupon and a category');
  for (const tab of ['overview', 'orders', 'categories', 'inventory', 'offers', 'delivery', 'customers', 'reports', 'settings', 'notifications']) { await o.goto(`${base}/owner/${tab}`); await o.waitForLoadState('networkidle'); }
  await o.goto(`${base}/owner/settings`); await o.getByRole('button', { name: 'Save changes' }).nth(1).click(); await o.getByRole('status').filter({ hasText: 'Saved' }).waitFor();
  await o.goto(`${base}/owner/overview`); await o.getByText('Total orders').waitFor(); await o.screenshot({ path: `${shots}/owner.png` });
  await o.goto(`${base}/owner/reports`); await o.getByText('Peak ordering hours').waitFor(); await o.screenshot({ path: `${shots}/reports.png` });
  for (const tab of ['accounts', 'payments', 'reviews', 'complaints', 'activity']) { await a.goto(`${base}/admin/${tab}`); await a.locator('table').waitFor(); }
  step('all owner and admin tabs load');
  for (const page of ['about', 'contact', 'location', 'hours', 'privacy', 'terms', 'refunds', 'support', 'qr']) { await m.goto(`${base}/${page}`); await m.locator('h1').waitFor(); if (await m.evaluate(() => document.documentElement.scrollWidth - innerWidth) > 0) errors.push('overflow ' + page); }
  await m.screenshot({ path: `${shots}/qr.png` }); step('information and QR pages');
  await c.goto(base); await button(c, 'Logout'); await c.getByRole('link', { name: 'Sign in' }).waitFor(); step('logout');
} catch (e) { errors.push(e.message.slice(0, 700)); for (const [i, ctx] of browser.contexts().entries()) await ctx.pages()[0].screenshot({ path: `${shots}/fail${i}.png`, fullPage: true }); }
console.log(errors.length ? 'PROBLEMS:\n' + errors.join('\n') : 'UI walkthrough passed, no page errors');
await browser.close();
