// Public catalogue
import { Router } from 'express';
import { one, query } from '../db.js';
import { razorpayEnabled } from '../services/integrations.js';
import { activeOffers, sellingPrice, settings } from '../services/pricing.js';
import { fail, id, ist, parse } from '../util.js';

export const router = Router();

export async function catalogue() {
  const offers = await activeOffers({ query });
  const products = await query(`
    select p.*, c.name as category, c.slot,
      coalesce((select avg(rating) from reviews r where r.product_id=p.id and not r.hidden),0)::float8 as rating,
      (select count(*) from reviews r where r.product_id=p.id and not r.hidden)::int as reviews,
      coalesce((select sum(i.qty) from order_items i join orders o on o.id=i.order_id where i.product_id=p.id and o.status<>'cancelled'),0)::int as sold,
      coalesce((select sum(i.qty) from order_items i join orders o on o.id=i.order_id where i.product_id=p.id and o.status<>'cancelled' and o.created_at > now() - interval '7 days'),0)::int as sold_week
    from products p join categories c on c.id=p.category_id
    where not p.deleted and c.active order by c.sort, p.id`);
  const top = (key) => new Set([...products].filter((p) => p[key] > 0).sort((a, b) => b[key] - a[key]).slice(0, 8).map((p) => p.id));
  const best = top('sold'), trending = top('sold_week');
  return products.map((p) => ({ ...p, sell_paise: sellingPrice(p, offers), bestseller: best.has(p.id), trending: trending.has(p.id) }));
}

router.get('/home', async (req, res) => {
  const s = await settings({ query });
  res.json({
    shop: s.shop, delivery: s.delivery, cake: s.cake, loyalty: s.loyalty, menu: s.menu, now: ist().time,
    payments: { razorpay: razorpayEnabled(), upi_qr: Boolean(s.shop.upi_id), cod: true },
    categories: await query("select id,name,slot,to_char(slot_start,'HH24:MI') as slot_start,to_char(slot_end,'HH24:MI') as slot_end from categories where active order by sort"),
    products: await catalogue(),
    offers: await activeOffers({ query }),
    coupons: await query('select code,description from coupons where active and (expires_on is null or expires_on >= $1::date) order by id', [ist().date]),
  });
});

router.get('/products/:id', async (req, res) => {
  const pid = parse({ id }, req.params).id;
  const product = (await catalogue()).find((p) => p.id === pid);
  if (!product) fail(404, 'Product not found');
  res.json({ product, reviews: await query(
    "select r.id,r.rating,r.body,r.created_at,split_part(u.name,' ',1) as name from reviews r join users u on u.id=r.user_id where r.product_id=$1 and not r.hidden order by r.id desc limit 50", [pid]) });
});

router.get('/health', async (req, res) => { await one('select 1'); res.json({ ok: true }); });
