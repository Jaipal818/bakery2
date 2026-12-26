import { z } from 'zod';

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export const fail = (status, message) => { throw new HttpError(status, message); };

export function parse(schema, data) {
  const r = z.object(schema).safeParse(data ?? {});
  if (!r.success) fail(400, r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  return r.data;
}

export const text = (max = 200, min = 1) => z.string().trim().min(min).max(max);
export const id = z.coerce.number().int().positive();

export const money = (paise) => `₹${(paise / 100).toFixed(2)}`;

/** Current date and time in India, whatever the server's timezone. */
export function ist(date = new Date()) {
  const s = new Date(date.getTime() + 330 * 60000).toISOString();
  return { date: s.slice(0, 10), time: s.slice(11, 16) };
}

export function km(a, b) {
  if (a?.lat == null || a?.lng == null || b?.lat == null || b?.lng == null) return null;
  const rad = (d) => (d * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
