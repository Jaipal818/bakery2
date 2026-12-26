// All prices are calculated here on the server. Amounts sent by the browser are never trusted.
import { fail, ist, km, money } from '../util.js';

export async function settings(db) {
  const rows = await db.query('select key,value from settings');
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

export const activeOffers = (db) => db.query('select * from offers where active and $1::date between starts_on and ends_on', [ist().date]);

/** Price after the product's own discount or the best running offer, whichever is lower. */
export function sellingPrice(p, offers) {
  const pct = Math.max(0, ...offers.filter((o) => o.category_id == null || o.category_id === p.category_id).map((o) => o.percent));
  return Math.min(p.price_paise, p.discount_price_paise ?? p.price_paise, Math.round(p.price_paise * (1 - pct / 100)));
}

export const balance = async (db, userId) =>
  (await db.one('select coalesce(sum(points),0)::int as n from loyalty_points where user_id=$1', [userId])).n;

async function couponDiscount(db, user, code, subtotal, delivery) {
  const c = await db.one('select * from coupons where code=$1 and active', [code.toUpperCase()]);
  const today = ist().date;
  if (!c || (c.expires_on && c.expires_on < today)) fail(400, 'That coupon is not valid');
  if (subtotal < c.min_order_paise) fail(400, `Add items worth ${money(c.min_order_paise - subtotal)} more to use ${c.code}`);
  const used = await db.one(
    `select count(*)::int as total, (count(*) filter (where coupon_code=$2))::int as this_code,
            (count(*) filter (where coupon_code=$2 and created_at > now() - interval '360 days'))::int as this_year
       from orders where user_id=$1 and status<>'cancelled'`, [user.id, c.code]);
  if (c.first_order_only && used.total > 0) fail(400, `${c.code} is for your first order only`);
  if (c.birthday_only) {
    if (!user.birthday || user.birthday.slice(5) !== today.slice(5)) fail(400, `${c.code} works only on your birthday`);
    if (used.this_year >= c.per_user_limit) fail(400, 'You have already used this year’s birthday reward');
  } else if (used.this_code >= c.per_user_limit) fail(400, `You have already used ${c.code}`);
  let off = c.kind === 'percent' ? Math.round((subtotal * c.value) / 100) : c.kind === 'flat' ? c.value : delivery;
  if (c.max_discount_paise != null) off = Math.min(off, c.max_discount_paise);
  return { code: c.code, off: Math.min(off, c.kind === 'free_delivery' ? delivery : subtotal) };
}

/**
 * Price a basket. `lines` is [{product_id, qty}] or one custom line [{name, qty, unit_paise}].
 * With lock=true the product rows are locked until the surrounding transaction ends.
 */
export async function quote(db, user, { lines, fulfilment, address_id, coupon, use_points }, { lock = false } = {}) {
  const s = await settings(db);
  const offers = await activeOffers(db);
  const items = [];
  const wanted = new Map();
  for (const l of lines) {
    if (l.unit_paise) { items.push({ product_id: null, name: l.name, qty: 1, free_qty: 0, unit_paise: l.unit_paise }); continue; }
    wanted.set(l.product_id, (wanted.get(l.product_id) || 0) + l.qty);
  }
  for (const [pid, qty] of [...wanted].sort((a, b) => a[0] - b[0])) {
    const p = await db.one(`select * from products where id=$1 and not deleted${lock ? ' for update' : ''}`, [pid]);
    if (!p || !p.available) fail(409, `${p?.name || 'An item'} is not available right now`);
    const free_qty = p.bogo ? qty : 0;
    if (p.stock < qty + free_qty) fail(409, p.stock ? `Only ${p.stock} of ${p.name} left` : `${p.name} is out of stock`);
    items.push({ product_id: p.id, category_id: p.category_id, name: p.name, qty, free_qty, unit_paise: sellingPrice(p, offers) });
  }
  if (!items.length) fail(400, 'Your cart is empty');
  const subtotal = items.reduce((n, i) => n + i.unit_paise * i.qty, 0);

  let delivery = 0, address = null, distance = null;
  if (fulfilment === 'delivery') {
    if (address_id) {
      address = await db.one('select * from addresses where id=$1 and user_id=$2 and not deleted', [address_id, user.id]);
      if (!address) fail(400, 'Choose a delivery address');
      distance = km(s.shop, address);
      if (distance != null && distance > s.delivery.max_km) fail(400, `We deliver within ${s.delivery.max_km} km. Choose takeaway instead.`);
    }
    delivery = s.delivery.base_paise + Math.ceil(Math.max(0, (distance ?? 0) - s.delivery.base_km)) * s.delivery.per_km_paise;
    if (subtotal >= s.delivery.free_above_paise) delivery = 0;
  }

  const applied = coupon ? await couponDiscount(db, user, coupon, subtotal, delivery) : null;
  const discount = applied?.off || 0;
  const points = await balance(db, user.id);
  const points_used = use_points ? Math.max(0, Math.min(points, Math.floor((subtotal * s.loyalty.max_redeem_percent) / 10000), Math.floor((subtotal + delivery - discount) / 100))) : 0;
  return {
    items, address, distance, settings: s, points_balance: points, points_used,
    subtotal_paise: subtotal, delivery_paise: delivery, discount_paise: discount, coupon_code: applied?.code || null,
    total_paise: subtotal + delivery - discount - points_used * 100,
  };
}
