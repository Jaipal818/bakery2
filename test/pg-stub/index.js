// Test-only stand-in for the `pg` package: Postgres wire protocol, trust auth, text format.
import net from 'node:net';
const parsers = { 16: (v) => v === 't', 20: Number, 21: Number, 23: Number, 700: Number, 701: Number, 3802: JSON.parse, 114: JSON.parse };
const cstr = (s) => Buffer.from(s + '\0');
const i16 = (n) => { const b = Buffer.alloc(2); b.writeInt16BE(n); return b; };
const i32 = (n) => { const b = Buffer.alloc(4); b.writeInt32BE(n); return b; };
const msg = (type, ...parts) => { const body = Buffer.concat(parts); return Buffer.concat([Buffer.from(type), i32(body.length + 4), body]); };

class Client {
  constructor(url) {
    const u = new URL(url);
    this.tail = Promise.resolve();
    this.buf = Buffer.alloc(0);
    this.sock = net.connect(Number(u.port), u.hostname);
    this.sock.on('data', (d) => { this.buf = Buffer.concat([this.buf, d]); this.drain(); });
    const body = Buffer.concat([i32(196608), cstr('user'), cstr(u.username), cstr('database'), cstr(u.pathname.slice(1)), cstr('')]);
    this.ready = new Promise((ok, no) => { this.job = { ok, no, rows: [], cols: [] }; });
    this.sock.write(Buffer.concat([i32(body.length + 4), body]));
  }
  drain() {
    while (this.buf.length >= 5) {
      const len = this.buf.readInt32BE(1);
      if (this.buf.length < len + 1) return;
      const type = String.fromCharCode(this.buf[0]), d = this.buf.subarray(5, len + 1);
      this.buf = this.buf.subarray(len + 1);
      const j = this.job;
      if (type === 'T') {
        let o = 2; j.cols = [];
        for (let n = d.readInt16BE(0); n > 0; n--) { const e = d.indexOf(0, o); j.cols.push([d.toString('utf8', o, e), d.readInt32BE(e + 7)]); o = e + 19; }
      } else if (type === 'D') {
        let o = 2; const row = {};
        for (const [name, oid] of j.cols) { const n = d.readInt32BE(o); o += 4; if (n < 0) { row[name] = null; continue; } const v = d.toString('utf8', o, o + n); o += n; row[name] = parsers[oid] ? parsers[oid](v) : v; }
        j.rows.push(row);
      } else if (type === 'E') {
        const f = Object.fromEntries(d.toString().split('\0').filter(Boolean).map((s) => [s[0], s.slice(1)]));
        j.err = Object.assign(new Error(f.M), { code: f.C });
      } else if (type === 'Z') { j.err ? j.no(j.err) : j.ok({ rows: j.rows }); }
    }
  }
  query(sql, params = []) {
    const run = () => new Promise((ok, no) => {
      this.job = { ok, no, rows: [], cols: [] };
      const values = params.map((p) => {
        if (p === null || p === undefined) return i32(-1);
        const b = Buffer.from(p instanceof Date ? p.toISOString() : typeof p === 'object' ? JSON.stringify(p) : String(p));
        return Buffer.concat([i32(b.length), b]);
      });
      this.sock.write(Buffer.concat([msg('P', cstr(''), cstr(sql), i16(0)), msg('B', cstr(''), cstr(''), i16(0), i16(params.length), ...values, i16(0)),
        msg('D', Buffer.from('P'), cstr('')), msg('E', cstr(''), i32(0)), msg('S')]));
    });
    const p = this.tail.then(() => this.ready.catch(() => {})).then(run);
    this.tail = p.catch(() => {});
    return p;
  }
}
class Pool {
  constructor({ connectionString }) { this.url = connectionString; this.idle = []; }
  on() {}
  async connect() { const c = this.idle.pop() || new Client(this.url); await c.ready; c.release = () => this.idle.push(c); return c; }
  async query(s, p) { const c = await this.connect(); try { return await c.query(s, p); } finally { c.release(); } }
  end() { this.idle.forEach((c) => c.sock.destroy()); }
}
export default { Pool, types: { setTypeParser: (oid, fn) => { parsers[oid] = fn; } } };
