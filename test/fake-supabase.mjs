// Minimal in-memory imitation of the Supabase Auth and Storage REST endpoints (tests only).
import http from 'node:http';
import crypto from 'node:crypto';

export function fakeSupabase(port) {
  const users = new Map(), tokens = new Map();
  const issue = (u) => { const a = crypto.randomUUID(), r = crypto.randomUUID(); tokens.set(a, u); tokens.set(r, u); return { access_token: a, refresh_token: r, user: u }; };
  return http.createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    const url = new URL(req.url, 'http://x');
    const send = (s, b) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(b)); };
    if (url.pathname.startsWith('/storage/')) return send(200, { ok: true });
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks)) : {};
    const token = req.headers.authorization?.slice(7), route = url.pathname.replace('/auth/v1/', '');
    if (route === 'signup') { const u = { id: crypto.randomUUID(), email: body.email, password: body.password, identities: [1] }; users.set(u.email, u); return send(200, issue(u)); }
    if (route === 'token') {
      const u = url.searchParams.get('grant_type') === 'password' ? users.get(body.email) : tokens.get(body.refresh_token);
      return u && (!body.password || u.password === body.password) ? send(200, issue(u)) : send(400, { msg: 'Invalid login credentials' });
    }
    if (route === 'user') { const u = tokens.get(token); if (!u) return send(401, { msg: 'bad token' }); if (req.method === 'PUT') u.password = body.password; return send(200, u); }
    if (route === 'logout') { tokens.delete(token); return send(200, {}); }
    send(200, {});
  }).listen(port);
}
