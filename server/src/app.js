import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { config } from './config.js';
import { one } from './db.js';
import { router as auth } from './routes/auth.js';
import { router as shop } from './routes/shop.js';
import { router as customer } from './routes/customer.js';
import { router as delivery } from './routes/delivery.js';
import { router as manage } from './routes/manage.js';
import { validSignature } from './services/integrations.js';
import { markPaid } from './services/orders.js';
import { HttpError } from './util.js';

export const app = express();
app.disable('x-powered-by');
app.set('trust proxy', Number(process.env.TRUST_PROXY || 0));
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Strict-Transport-Security': 'max-age=31536000' });
  next();
});

// Razorpay webhook needs the raw body for its signature
app.post('/api/webhooks/razorpay', express.raw({ type: '*/*', limit: '200kb' }), async (req, res) => {
  if (!validSignature(req.body, req.headers['x-razorpay-signature'], config.razorpay.webhook)) return res.status(400).json({ error: 'bad signature' });
  const event = JSON.parse(req.body);
  const pay = event.payload?.payment?.entity;
  if (event.event === 'payment.captured' && pay) {
    const row = await one('select order_id, amount_paise from payments where gateway_order_id=$1', [pay.order_id]);
    if (row && row.amount_paise === pay.amount) await markPaid(row.order_id, pay.id);
  }
  res.json({ ok: true });
});

app.use(express.json({ limit: '5mb' }));
app.use('/api/auth', auth);
app.use('/api', shop);
app.use('/api/delivery', delivery);
app.use('/api/manage', manage);
app.use('/api', customer);
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

const dist = path.resolve(import.meta.dirname, '../../client/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { setHeaders: (res, file) => file.includes('/assets/') && res.set('Cache-Control', 'public,max-age=31536000,immutable') }));
  app.get('/{*page}', (req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.use((err, req, res, next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err.code === '23505') return res.status(409).json({ error: 'That already exists' });
  if (err.code === '23503' || err.code === '23514') return res.status(400).json({ error: 'That value is not allowed' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Upload is too large' });
  if (err.status && err.status < 500) return res.status(err.status).json({ error: 'Bad request' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});
