import pg from 'pg';
import { config } from './config.js';

pg.types.setTypeParser(20, Number);        // bigint
pg.types.setTypeParser(1700, Number);      // numeric
pg.types.setTypeParser(1082, (v) => v);    // date stays 'YYYY-MM-DD'

const local = /@(localhost|127\.0\.0\.1)/.test(config.databaseUrl);
// DB_CA_CERT: paste the certificate from Supabase > Database settings to verify the server.
const ssl = local ? false : process.env.DB_CA_CERT ? { ca: process.env.DB_CA_CERT } : { rejectUnauthorized: false };
const pool = new pg.Pool({ connectionString: config.databaseUrl, ssl, max: 10 });
pool.on('error', (e) => console.error('database', e.message)); // an idle connection dropping must not stop the server

export const query = async (sql, params = []) => (await pool.query(sql, params)).rows;
export const one = async (sql, params) => (await query(sql, params))[0];

/** Run fn inside a transaction. fn receives { query, one }. */
export async function tx(fn) {
  const client = await pool.connect();
  const q = async (sql, params = []) => (await client.query(sql, params)).rows;
  try {
    await client.query('begin');
    const result = await fn({ query: q, one: async (s, p) => (await q(s, p))[0] });
    await client.query('commit');
    return result;
  } catch (e) {
    await client.query('rollback');
    throw e;
  } finally {
    client.release();
  }
}
