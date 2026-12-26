import { Router } from 'express';
import { z } from 'zod';
import { one, query } from '../db.js';
import { requireRole } from '../middleware.js';
import { assignDriver, setStatus } from '../services/orders.js';
import { settings } from '../services/pricing.js';
import { fail, id, parse } from '../util.js';

export const router = Router();
router.use(requireRole('delivery'));
const me = (req) => one('select * from delivery_personnel where user_id=$1', [req.user.id]);

router.get('/', async (req, res) => {
  const jobs = await query(
    `select a.id, a.status, o.id as order_id, o.code, o.status as order_status, o.address_text, o.lat, o.lng, o.total_paise,
        o.payment_method, o.payment_status, o.instructions, o.eta, u.name as customer, u.phone,
        (select string_agg(i.qty+i.free_qty || ' × ' || i.name, ', ') from order_items i where i.order_id=o.id) as items
       from delivery_assignments a join orders o on o.id=a.order_id join users u on u.id=o.user_id
      where a.driver_id=$1 and a.status in ('offered','accepted','completed') order by a.id desc limit 40`, [req.user.id]);
  // contact details are shown only for an accepted, ongoing job
  for (const j of jobs) if (j.status !== 'accepted') j.phone = null;
  res.json({ profile: await me(req), shop: (await settings({ query })).shop, jobs });
});

router.put('/status', async (req, res) => {
  const b = parse({ available: z.boolean(), lat: z.number().min(-90).max(90).nullish(), lng: z.number().min(-180).max(180).nullish() }, req.body);
  if (b.available && !(await me(req)).approved) fail(403, 'Your account is waiting for approval');
  await query(`update delivery_personnel set available=$1, lat=coalesce($2,lat), lng=coalesce($3,lng),
      located_at=case when $2::float8 is null then located_at else now() end where user_id=$4`, [b.available, b.lat ?? null, b.lng ?? null, req.user.id]);
  res.json({ ok: true });
});

const job = async (req, status) => {
  const a = await one('select * from delivery_assignments where id=$1 and driver_id=$2 and status=$3', [parse({ id }, req.params).id, req.user.id, status]);
  if (!a) fail(404, 'This delivery is no longer assigned to you');
  return a;
};

router.post('/:id/respond', async (req, res) => {
  const { accept } = parse({ accept: z.boolean() }, req.body);
  const a = await job(req, 'offered');
  const [u] = await query("update delivery_assignments set status=$1, responded_at=now() where id=$2 and status='offered' returning id", [accept ? 'accepted' : 'rejected', a.id]);
  if (!u) fail(409, 'This request has expired');
  if (!accept) await assignDriver(a.order_id);
  res.json({ ok: true });
});

router.post('/:id/pickup', async (req, res) => {
  const a = await job(req, 'accepted');
  await setStatus(a.order_id, 'out_for_delivery', req.user.id);
  res.json({ ok: true });
});

router.post('/:id/deliver', async (req, res) => {
  const { otp } = parse({ otp: z.string().regex(/^\d{4}$/, '4 digit OTP') }, req.body);
  const a = await job(req, 'accepted');
  const o = await one('update orders set otp_attempts=otp_attempts+1 where id=$1 returning otp,otp_attempts,status', [a.order_id]);
  if (o.otp_attempts > 5) fail(429, 'Too many wrong OTPs. Ask the bakery to reset it.');
  if (o.status !== 'out_for_delivery') fail(409, 'Mark the order as picked up first');
  if (o.otp !== otp) fail(400, 'Wrong OTP');
  await setStatus(a.order_id, 'delivered', req.user.id);
  res.json({ ok: true });
});
