import { Router } from 'express';
import crypto from 'node:crypto';
import { z } from 'zod';
import { config } from '../config.js';
import { one, query, tx } from '../db.js';
import { requireRole, rateLimit, userFromToken } from '../middleware.js';
import { auth } from '../services/integrations.js';
import { notify, notifyStaff, log } from '../services/notify.js';
import { balance } from '../services/pricing.js';
import { fail, parse, text } from '../util.js';

export const router = Router();
const limited = rateLimit(Number(process.env.AUTH_RATE_LIMIT || 30), 10 * 60000);
const role = z.enum(['customer', 'owner', 'admin', 'delivery']);
const email = z.email().max(200).transform((s) => s.toLowerCase());
const password = z.string().min(8, 'use at least 8 characters').max(72);
const phone = z.string().trim().regex(/^\+?[0-9 ]{10,15}$/, 'enter a valid phone number');
const birthday = z.iso.date().nullish();

const session = (s) => ({ access_token: s.access_token, refresh_token: s.refresh_token });

router.post('/register', limited, async (req, res) => {
  const b = parse({ role, email, password, name: text(80), phone, birthday, referral: text(20).optional(),
    vehicle: text(40).optional(), invite_code: z.string().max(200).optional(), whatsapp_opt_in: z.boolean().default(false) }, req.body);
  if (b.role === 'owner' || b.role === 'admin') {
    const code = config.invite[b.role];
    if (!code || b.invite_code !== code) fail(403, 'A valid invite code is needed for this account type');
  }
  if (await one('select 1 from users where email=$1', [b.email])) fail(409, 'An account with this email already exists');
  const referrer = b.referral ? await one("select id from users where referral_code=$1 and role='customer'", [b.referral.toUpperCase()]) : null;
  if (b.referral && !referrer) fail(400, 'That referral code does not exist');

  const redirect = encodeURIComponent(`${config.appUrl}/login/${b.role}`);
  const data = await auth(`signup?redirect_to=${redirect}`, { body: { email: b.email, password: b.password } });
  const authUser = data.user || data;
  // Supabase returns a placeholder with no identities when the email is already registered
  if (!authUser.id || authUser.identities?.length === 0) fail(409, 'An account with this email already exists. Sign in or reset the password.');

  await tx(async (db) => {
    await db.query(
      `insert into users(id,email,name,phone,role,birthday,referral_code,referred_by,whatsapp_opt_in) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [authUser.id, b.email, b.name, b.phone, b.role, b.birthday || null, 'SB' + crypto.randomBytes(4).toString('hex').toUpperCase(),
        b.role === 'customer' ? referrer?.id || null : null, b.whatsapp_opt_in]);
    if (b.role === 'delivery') await db.query('insert into delivery_personnel(user_id,vehicle) values ($1,$2)', [authUser.id, b.vehicle || '']);
  });
  await log(authUser.id, `registered as ${b.role}`);
  if (b.role === 'delivery') await notifyStaff('Delivery sign-up', `${b.name} is waiting for approval.`);
  else await notify(authUser.id, 'Welcome to SHIVAM BAKERY', b.role === 'customer' ? 'Use WELCOME50 on your first order.' : 'Your staff account is ready.');
  res.status(201).json({ verify_email: !data.access_token });
});

router.post('/login', limited, async (req, res) => {
  const b = parse({ email, password: z.string().min(1).max(72), role }, req.body);
  const s = await auth('token?grant_type=password', { body: { email: b.email, password: b.password } });
  const user = await userFromToken(s.access_token);
  if (user.role !== b.role) fail(403, `This is not a ${b.role} account. Use the ${user.role} login.`);
  await log(user.id, 'signed in');
  res.json({ ...session(s), user });
});

router.post('/refresh', async (req, res) => {
  const b = parse({ refresh_token: z.string().min(5).max(2000) }, req.body);
  const s = await auth('token?grant_type=refresh_token', { body: b }).catch(() => fail(401, 'Please sign in again'));
  await userFromToken(s.access_token);
  res.json(session(s));
});

router.post('/forgot', limited, async (req, res) => {
  const b = parse({ email }, req.body);
  await auth(`recover?redirect_to=${encodeURIComponent(`${config.appUrl}/reset`)}`, { body: b }).catch((e) => console.error(e.message));
  res.json({ ok: true }); // same answer whether or not the account exists
});

router.post('/verify/resend', limited, async (req, res) => {
  await auth('resend', { body: { type: 'signup', ...parse({ email }, req.body) } }).catch((e) => console.error(e.message));
  res.json({ ok: true });
});

router.post('/reset', limited, async (req, res) => {
  const b = parse({ access_token: z.string().min(5).max(4000), password }, req.body);
  await auth('user', { method: 'PUT', token: b.access_token, body: { password: b.password } });
  await auth('logout', { token: b.access_token }).catch(() => {});
  res.json({ ok: true });
});

router.post('/logout', requireRole(), async (req, res) => {
  await auth('logout?scope=local', { token: req.token }).catch(() => {});
  res.json({ ok: true });
});

router.get('/me', requireRole(), async (req, res) => {
  const u = req.user;
  res.json({ ...u, points: await balance({ one }, u.id),
    unread: (await one('select count(*)::int as n from notifications where user_id=$1 and not read', [u.id])).n });
});

router.put('/me', requireRole(), async (req, res) => {
  const b = parse({ name: text(80), phone, birthday, whatsapp_opt_in: z.boolean() }, req.body);
  // a birthday can be set once, so the birthday reward cannot be moved around
  const [u] = await query('update users set name=$1, phone=$2, birthday=coalesce(birthday,$3), whatsapp_opt_in=$4 where id=$5 returning *',
    [b.name, b.phone, b.birthday || null, b.whatsapp_opt_in, req.user.id]);
  res.json(u);
});
