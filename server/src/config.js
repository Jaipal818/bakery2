const env = process.env;
for (const k of ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'DATABASE_URL'])
  if (!env[k]) throw new Error(`Missing ${k}. Copy server/.env.example to server/.env and fill it in.`);
export const config = {
  port: Number(env.PORT || 4000),
  appUrl: env.APP_URL || 'http://localhost:4000',
  supabaseUrl: env.SUPABASE_URL.replace(/\/$/, ''),
  anonKey: env.SUPABASE_ANON_KEY,
  serviceKey: env.SUPABASE_SERVICE_ROLE_KEY,
  databaseUrl: env.DATABASE_URL,
  invite: { owner: env.OWNER_INVITE_CODE, admin: env.ADMIN_INVITE_CODE },
  razorpay: { id: env.RAZORPAY_KEY_ID, secret: env.RAZORPAY_KEY_SECRET, webhook: env.RAZORPAY_WEBHOOK_SECRET, base: env.RAZORPAY_BASE_URL || 'https://api.razorpay.com' },
  email: { key: env.RESEND_API_KEY, from: env.EMAIL_FROM },
  whatsapp: { token: env.WHATSAPP_TOKEN, phoneId: env.WHATSAPP_PHONE_ID, template: env.WHATSAPP_TEMPLATE || 'order_update', lang: env.WHATSAPP_TEMPLATE_LANG || 'en' },
};
