// Thin REST clients. No SDKs: Supabase Auth and Storage, Razorpay, Resend, WhatsApp Cloud API.
import crypto from 'node:crypto';
import { config } from '../config.js';
import { fail, HttpError } from '../util.js';

/** Supabase Auth (GoTrue). Passwords are hashed and stored by Supabase, never by this server. */
export async function auth(path, { method = 'POST', body, token } = {}) {
  const res = await fetch(`${config.supabaseUrl}/auth/v1/${path}`, {
    method,
    headers: { apikey: config.anonKey, Authorization: `Bearer ${token || config.anonKey}`, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError(res.status === 429 ? 429 : res.status >= 500 ? 502 : res.status === 401 ? 401 : 400,
    data.msg || data.error_description || data.message || 'Authentication failed');
  return data;
}

const TYPES = { 'image/jpeg': ['jpg', 'ffd8ff'], 'image/png': ['png', '89504e47'], 'image/webp': ['webp', '52494646'] };

/** Upload a data: URL to Supabase Storage and return its public URL. */
export async function uploadImage(dataUrl, folder) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || '');
  if (!m) fail(400, 'Upload a JPG, PNG or WebP image');
  const [ext, magic] = TYPES[m[1]];
  const bytes = Buffer.from(m[2], 'base64');
  if (bytes.length > 3 * 1024 * 1024) fail(400, 'Image must be under 3 MB');
  if (!bytes.subarray(0, magic.length / 2).equals(Buffer.from(magic, 'hex'))) fail(400, 'That file is not a valid image');
  const path = `${folder}/${crypto.randomUUID()}.${ext}`;
  const res = await fetch(`${config.supabaseUrl}/storage/v1/object/images/${path}`, {
    method: 'POST',
    headers: { apikey: config.serviceKey, Authorization: `Bearer ${config.serviceKey}`, 'Content-Type': m[1], 'cache-control': '31536000' },
    body: bytes,
  });
  if (!res.ok) fail(502, 'Image upload failed');
  return `${config.supabaseUrl}/storage/v1/object/public/images/${path}`;
}

export const razorpayEnabled = () => Boolean(config.razorpay.id && config.razorpay.secret);

export async function razorpayOrder(amountPaise, receipt) {
  if (!razorpayEnabled()) fail(400, 'Online payment is not set up yet');
  const res = await fetch(`${config.razorpay.base}/v1/orders`, {
    method: 'POST',
    headers: { Authorization: 'Basic ' + Buffer.from(`${config.razorpay.id}:${config.razorpay.secret}`).toString('base64'), 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount: amountPaise, currency: 'INR', receipt }),
  });
  if (!res.ok) fail(502, 'Payment gateway is unavailable. Try again.');
  return res.json();
}

export function validSignature(payload, signature, secret) {
  if (!secret || !signature) return false;
  const a = Buffer.from(crypto.createHmac('sha256', secret).update(payload).digest('hex'));
  const b = Buffer.from(String(signature));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function sendEmail(to, subject, body) {
  if (!config.email.key) return;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.email.key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: config.email.from, to, subject, text: body }),
  });
  if (!res.ok) console.error('email failed', res.status);
}

export async function sendWhatsApp(phone, title, body) {
  const w = config.whatsapp;
  if (!w.token || !w.phoneId || !phone) return;
  let to = phone.replace(/\D/g, '');
  if (to.length === 10) to = '91' + to;
  const res = await fetch(`https://graph.facebook.com/v23.0/${w.phoneId}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${w.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'template', template: {
      name: w.template, language: { code: w.lang },
      components: [{ type: 'body', parameters: [title, body].map((t) => ({ type: 'text', text: t.replace(/\s+/g, ' ') })) }] } }),
  });
  if (!res.ok) console.error('whatsapp failed', res.status, await res.text());
}
