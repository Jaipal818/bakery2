import { one } from './db.js';
import { auth } from './services/integrations.js';
import { fail } from './util.js';

export async function userFromToken(token) {
  const u = await auth('user', { method: 'GET', token }).catch(() => fail(401, 'Please sign in again'));
  const row = await one('select * from users where id=$1', [u.id]);
  if (!row) fail(401, 'Account not found');
  if (!row.active) fail(403, 'This account has been deactivated');
  return row;
}

/** require signed-in user, optionally with one of these roles */
export const requireRole = (...roles) => async (req, res, next) => {
  const token = req.headers.authorization?.replace(/^Bearer /, '');
  if (!token) fail(401, 'Please sign in');
  req.user = await userFromToken(token);
  req.token = token;
  if (roles.length && !roles.includes(req.user.role)) fail(403, 'You do not have access to this');
  next();
};

export function rateLimit(max, windowMs) {
  const hits = new Map();
  setInterval(() => hits.clear(), windowMs).unref();
  return (req, res, next) => {
    const n = (hits.get(req.ip) || 0) + 1;
    hits.set(req.ip, n);
    if (n > max) fail(429, 'Too many attempts. Wait a few minutes.');
    next();
  };
}
