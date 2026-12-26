import { useState } from 'react';
import { Link, rs, useApp, api, go } from './lib.jsx';
import { qrMatrix } from './qr.js';

export const Spinner = () => <div role="status" aria-label="Loading" className="flex justify-center p-10"><div className="size-8 animate-spin rounded-full border-4 border-gold/30 border-t-crust" /></div>;
export function Loading({ q, children }) {
  if (q.data) return children(q.data);
  if (q.error) return <div className="card m-4 text-center"><p>{q.error}</p><button className="btn mt-3" onClick={q.reload}>Try again</button></div>;
  return <Spinner />;
}
export const Empty = ({ children }) => <p className="card py-10 text-center text-cocoa/60">{children}</p>;
export const Page = ({ title, children, narrow }) => <main className={`mx-auto px-4 py-6 ${narrow ? 'max-w-2xl' : 'max-w-6xl'}`}>{title && <h1 className="mb-4 text-3xl font-bold text-cocoa">{title}</h1>}{children}</main>;
export const Field = ({ label, children }) => <label className="block text-sm font-medium">{label}<div className="mt-1">{children}</div></label>;

/** Form that collects named fields and shows a busy state while submitting. */
export function Form({ onSubmit, children, submit = 'Save', className = 'space-y-3' }) {
  const [busy, setBusy] = useState(false);
  return (
    <form className={className} onSubmit={async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      setBusy(true);
      try { await onSubmit(Object.fromEntries(new FormData(form)), form); } finally { setBusy(false); }
    }}>
      {children}
      <button className="btn" disabled={busy}>{busy ? 'Please wait…' : submit}</button>
    </form>
  );
}
export const Input = ({ label, ...p }) => <Field label={label}><input className="input" required {...p} /></Field>;

/** Resize a chosen photo in the browser so product images stay small. */
export async function readImage(file) {
  if (!file?.size) return null;
  const img = await createImageBitmap(file).catch(() => { throw new Error('That file is not a readable image'); });
  const scale = Math.min(1, 1000 / Math.max(img.width, img.height));
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * scale), height: Math.round(img.height * scale) });
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.82);
}

export function QR({ value, size = 220 }) {
  const m = qrMatrix(value), n = m.length + 8;
  const d = m.flatMap((row, y) => row.map((v, x) => (v ? `M${x + 4} ${y + 4}h1v1h-1z` : ''))).join('');
  return <svg xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${n} ${n}`} width={size} height={size} role="img" aria-label="QR code" shapeRendering="crispEdges"><rect width={n} height={n} fill="#fff" /><path d={d} fill="#4a2511" /></svg>;
}

export const Stars = ({ value, onPick }) => (
  <span className="text-gold" aria-label={`${value} out of 5`}>
    {[1, 2, 3, 4, 5].map((i) => onPick ? <button type="button" key={i} aria-label={`${i} stars`} className="text-2xl" onClick={() => onPick(i)}>{i <= value ? '★' : '☆'}</button> : <span key={i}>{i <= Math.round(value) ? '★' : '☆'}</span>)}
  </span>
);

export function Qty({ id, stock }) {
  const { cart, setQty } = useApp();
  const n = cart[id] || 0;
  if (!n) return <button className="btn !px-4 !py-1.5" onClick={() => setQty(id, 1)}>Add</button>;
  return (
    <span className="inline-flex items-center gap-3 rounded-full border border-crust px-2 py-1 text-sm font-bold text-crust">
      <button aria-label="Decrease quantity" className="px-2" onClick={() => setQty(id, n - 1)}>−</button>{n}
      <button aria-label="Increase quantity" className="px-2" disabled={n >= stock} onClick={() => setQty(id, n + 1)}>+</button>
    </span>
  );
}

export function SaveButtons({ id }) {
  const { user, act, saved } = useApp();
  if (user?.role !== 'customer') return null;
  return ['favourite', 'wishlist'].map((kind) => {
    const on = saved.data?.some((s) => s.product_id === id && s.kind === kind);
    return (
      <button key={kind} title={on ? `Remove from ${kind}s` : `Add to ${kind}s`} aria-label={kind} aria-pressed={Boolean(on)} className="rounded-full bg-white/90 px-2 py-1 text-sm shadow"
        onClick={() => act(async () => { await api('/saved', { body: { product_id: id, kind, on: !on } }); await saved.reload(); })}>
        {kind === 'favourite' ? (on ? '❤️' : '🤍') : (on ? '🔖' : '📑')}
      </button>
    );
  });
}

export function ProductCard({ p }) {
  const soldOut = !p.available || p.stock <= 0;
  const off = Math.round((1 - p.sell_paise / p.price_paise) * 100);
  return (
    <article className="card flex flex-col overflow-hidden !p-0 transition hover:-translate-y-0.5 hover:shadow-lg">
      <div className="relative">
        <Link to={`/product/${p.id}`}><img src={p.image_url || '/logo.svg'} alt={p.name} loading="lazy" className={`aspect-[4/3] w-full object-cover ${soldOut ? 'grayscale' : ''}`} /></Link>
        <div className="absolute top-2 left-2 flex gap-1 text-xs font-bold">
          {p.bogo && <span className="rounded-full bg-cocoa px-2 py-0.5 text-white">BUY 1 GET 1</span>}
          {off > 0 && <span className="rounded-full bg-gold px-2 py-0.5 text-cocoa">{off}% OFF</span>}
          {p.bestseller && <span className="rounded-full bg-white px-2 py-0.5 text-crust">Bestseller</span>}
        </div>
        <div className="absolute right-2 bottom-2 flex gap-1"><SaveButtons id={p.id} /></div>
      </div>
      <div className="flex flex-1 flex-col gap-1 p-3">
        <Link to={`/product/${p.id}`} className="leading-tight font-semibold">{p.name}</Link>
        <p className="text-xs text-cocoa/60">{p.reviews ? <><span className="text-gold">★</span> {p.rating.toFixed(1)} ({p.reviews}) · </> : null}{p.category}</p>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2">
          <span className="font-bold">{rs(p.sell_paise)} {off > 0 && <s className="text-xs font-normal text-cocoa/50">{rs(p.price_paise)}</s>}</span>
          {soldOut ? <span className="text-sm font-semibold text-red-700">{p.available ? 'Out of stock' : 'Unavailable'}</span> : <Qty id={p.id} stock={p.stock} />}
        </div>
      </div>
    </article>
  );
}
export const Grid = ({ items }) => <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">{items.map((p) => <ProductCard key={p.id} p={p} />)}</div>;

export function Header() {
  const { user, cart, logout, shop } = useApp();
  const count = Object.values(cart).reduce((a, b) => a + b, 0);
  const home = { owner: '/owner', admin: '/admin', delivery: '/delivery' }[user?.role] || '/account';
  return (
    <header className="sticky top-0 z-20 bg-cocoa text-cream shadow">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2">
        <Link to="/" className="flex items-center gap-2"><img src="/logo.svg" alt="" className="size-10" /><span className="font-display text-lg leading-none font-bold tracking-wide">SHIVAM<br /><span className="text-xs text-gold">BAKERY</span></span></Link>
        <form className="order-last w-full sm:order-none sm:w-auto sm:flex-1" onSubmit={(e) => { e.preventDefault(); go(`/menu?q=${encodeURIComponent(new FormData(e.currentTarget).get('q'))}`); }}>
          <input name="q" type="search" aria-label="Search products" placeholder="Search dosa, cake, snacks…" className="input !rounded-full text-cocoa" />
        </form>
        <nav className="ml-auto flex items-center gap-3 text-sm font-semibold">
          <Link to="/menu">Menu</Link>
          <Link to="/cake">Cakes</Link>
          {user ? <><Link to={home}>{user.name.split(' ')[0]}{user.unread > 0 && <span className="ml-1 rounded-full bg-crust px-1.5 text-xs">{user.unread}</span>}</Link><button onClick={logout}>Logout</button></>
            : <Link to="/login/customer">Sign in</Link>}
          <Link to="/cart" className="rounded-full bg-crust px-3 py-1.5">Cart {count > 0 && <b>({count})</b>}</Link>
        </nav>
      </div>
      {shop.data && <p className="bg-gold px-4 py-0.5 text-center text-xs font-semibold text-cocoa">Open {shop.data.shop.opens} to {shop.data.shop.closes} · Free delivery above {rs(shop.data.delivery.free_above_paise)}</p>}
    </header>
  );
}

export function Footer() {
  const { shop } = useApp();
  const s = shop.data?.shop;
  const links = [['About Us', 'about'], ['Contact Us', 'contact'], ['Location', 'location'], ['Opening Hours', 'hours'], ['Customer Support', 'support'], ['Privacy Policy', 'privacy'], ['Terms and Conditions', 'terms'], ['Refund and Cancellation', 'refunds'], ['QR Menu', 'qr']];
  return (
    <footer className="mt-12 bg-cocoa px-4 py-8 text-sm text-cream/80">
      <div className="mx-auto grid max-w-6xl gap-6 md:grid-cols-3">
        <div><h2 className="text-lg text-gold">SHIVAM BAKERY</h2><p>{s?.address}</p><p>{s?.phone}</p></div>
        <ul className="grid grid-cols-2 gap-1">{links.map(([l, to]) => <li key={to}><Link to={`/${to}`}>{l}</Link></li>)}</ul>
        <ul className="space-y-1">{['owner', 'admin', 'delivery'].map((r) => <li key={r}><Link to={`/login/${r}`} className="capitalize">{r} login</Link></li>)}</ul>
      </div>
    </footer>
  );
}
