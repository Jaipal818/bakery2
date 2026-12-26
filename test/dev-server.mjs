// Runs the built site against the local test database with fake Supabase services.
import { fakeSupabase } from './fake-supabase.mjs';
Object.assign(process.env, { SUPABASE_URL: 'http://127.0.0.1:5599', SUPABASE_ANON_KEY: 'a', SUPABASE_SERVICE_ROLE_KEY: 's', AUTH_RATE_LIMIT: '1000',
  DATABASE_URL: 'postgres://postgres@127.0.0.1:5499/postgres', OWNER_INVITE_CODE: 'own', ADMIN_INVITE_CODE: 'adm' });
fakeSupabase(5599);
const { app } = await import('../server/src/app.js');
app.listen(4000);
