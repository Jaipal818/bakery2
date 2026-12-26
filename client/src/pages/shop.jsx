import { useEffect, useState } from 'react';
import { Link, load, save, rs, useApi, useApp, when } from '../lib.jsx';
import { Empty, Grid, Loading, Page, Qty, SaveButtons, Stars } from '../ui.jsx';

export const SLOTS = [
  { key: 'morning', title: 'Breakfast', sub: 'Idly, dosa, coffee', from: '06:00', to: '11:59' },
  { key: 'afternoon', title: 'Fast Food', sub: 'Pizza, burgers, noodles', from: '12:00', to: '16:59' },
  { key: 'evening', title: 'Snacks', sub: 'Cakes, samosa, rolls', from: '17:00', to: '23:59' },
];
const currentSlot = (now) => SLOTS.find((s) => now >= s.from && now <= s.to)?.key || 'morning';

const Row = ({ title, items }) => (items.length ? <section className="mt-10"><h2 className="mb-3 text-2xl font-bold text-cocoa">{title}</h2><Grid items={items.slice(0, 4)} /></section> : null);

export function Home() {
  const { shop } = useApp();
  return (
    <Loading q={shop}>{({ products, offers, coupons, now }) => {
      const slot = currentSlot(now);
      const recent = load('sb_recent', []).map((id) => products.find((p) => p.id === id)).filter(Boolean);
      return (
        <Page>
          <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-cocoa via-[#7a3a14] to-crust p-6 text-cream md:flex md:items-center md:justify-between md:p-10">
            <div className="max-w-md">
              <p className="font-semibold text-gold">Freshly made, all day</p>
              <h1 className="my-2 text-4xl font-bold md:text-5xl">SHIVAM BAKERY</h1>
              <p>Hot tiffins in the morning, fast food at noon, cakes and snacks in the evening. Delivered or ready to pick up.</p>
              <div className="mt-4 flex gap-2"><Link to="/menu" className="btn !bg-gold !text-cocoa">Order now</Link><Link to="/cake" className="btn-alt">Book a custom cake</Link></div>
            </div>
            <div className="mt-6 grid grid-cols-3 gap-2 md:mt-0 md:w-96">{['dosa', 'pizza', 'cake'].map((n) => <img key={n} src={`/products/${n}.svg`} alt="" className="aspect-square rounded-2xl object-cover" />)}</div>
          </section>

          <section className="mt-6 grid gap-3 sm:grid-cols-3">
            {SLOTS.map((s) => (
              <Link key={s.key} to={`/menu?slot=${s.key}`} className={`card ${slot === s.key ? '!border-crust ring-2 ring-crust' : ''}`}>
                <p className="text-xs font-bold text-crust uppercase">{s.key}{slot === s.key && ' · serving now'}</p>
                <h3 className="text-xl font-bold">{s.title}</h3><p className="text-sm text-cocoa/60">{s.sub}</p>
              </Link>
            ))}
          </section>

          {(offers.length > 0 || coupons.length > 0) && (
            <section className="mt-6 flex gap-3 overflow-x-auto pb-1">
              {offers.map((o) => <div key={o.id} className="shrink-0 rounded-2xl bg-gold px-5 py-3 text-cocoa"><b>{o.percent}% OFF</b><p className="text-sm">{o.title}</p></div>)}
              {coupons.map((c) => <div key={c.code} className="shrink-0 rounded-2xl border-2 border-dashed border-crust bg-white px-5 py-3"><b className="text-crust">{c.code}</b><p className="text-sm">{c.description}</p></div>)}
            </section>
          )}
          <Row title="Today’s specials" items={products.filter((p) => p.is_special)} />
          <Row title="Best sellers" items={products.filter((p) => p.bestseller)} />
          <Row title="Trending this week" items={products.filter((p) => p.trending)} />
          <Row title="Combo offers" items={products.filter((p) => p.is_combo)} />
          <Row title="Discounts for you" items={products.filter((p) => p.sell_paise < p.price_paise || p.bogo)} />
          <Row title="Recently viewed" items={recent} />
          <Row title="Served now" items={products.filter((p) => p.slot === slot)} />
        </Page>
      );
    }}</Loading>
  );
}

export function Menu({ search }) {
  const { shop } = useApp();
  const params = new URLSearchParams(search);
  const [q, setQ] = useState(params.get('q') || '');
  const [slot, setSlot] = useState(params.get('slot') || '');
  const [category, setCategory] = useState(0);
  useEffect(() => { setQ(params.get('q') || ''); setSlot(params.get('slot') || ''); setCategory(0); }, [search]);
  return (
    <Page title="Our menu">
      <Loading q={shop}>{({ products, categories, menu }) => {
        const needle = q.trim().toLowerCase();
        const list = products.filter((p) => (!slot || p.slot === slot || p.slot === 'all') && (!category || p.category_id === category) && (!needle || `${p.name} ${p.category}`.toLowerCase().includes(needle)));
        const chip = (on) => `shrink-0 rounded-full border px-3 py-1 text-sm ${on ? 'border-crust bg-crust text-white' : 'border-cocoa/20 bg-white'}`;
        return (
          <>
            <input className="input mb-3" aria-label="Filter menu" placeholder="Search by name or category" value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="mb-2 flex gap-2 overflow-x-auto">{[{ key: '', title: 'All day' }, ...SLOTS].map((s) => <button key={s.key} className={chip(slot === s.key)} onClick={() => { setSlot(s.key); setCategory(0); }}>{s.title}</button>)}</div>
            <div className="mb-4 flex gap-2 overflow-x-auto">{categories.filter((c) => !slot || c.slot === slot || c.slot === 'all').map((c) => <button key={c.id} className={chip(category === c.id)} onClick={() => setCategory(category === c.id ? 0 : c.id)}>{c.name} <small>{c.slot_start}–{c.slot_end}</small></button>)}</div>
            {menu.enforce_times && <p className="mb-3 text-sm text-crust">Items can be ordered only for delivery or pickup within their serving hours.</p>}
            {list.length ? <Grid items={list} /> : <Empty>Nothing matches. Try another word or time of day.</Empty>}
          </>
        );
      }}</Loading>
    </Page>
  );
}

export function Product({ id }) {
  const q = useApi(`/products/${id}`);
  useEffect(() => { if (q.data) save('sb_recent', [q.data.product.id, ...load('sb_recent', []).filter((x) => x !== q.data.product.id)].slice(0, 8)); }, [q.data]);
  return (
    <Page>
      <Loading q={q}>{({ product: p, reviews }) => (
        <>
          <div className="grid gap-6 md:grid-cols-2">
            <img src={p.image_url || '/logo.svg'} alt={p.name} className="w-full rounded-3xl" />
            <div className="space-y-3">
              <p className="text-sm text-crust">{p.category}</p>
              <h1 className="text-3xl font-bold">{p.name}</h1>
              <p><Stars value={p.rating} /> <span className="text-sm">{p.reviews} reviews</span></p>
              <p>{p.description}</p>
              <p className="text-2xl font-bold">{rs(p.sell_paise)} {p.sell_paise < p.price_paise && <s className="text-base font-normal text-cocoa/50">{rs(p.price_paise)}</s>}</p>
              {p.bogo && <p className="font-semibold text-crust">Buy 1 get 1 free</p>}
              <div className="flex gap-2">{p.available && p.stock > 0 ? <Qty id={p.id} stock={p.stock} /> : <b className="text-red-700">Not available right now</b>}<SaveButtons id={p.id} /></div>
            </div>
          </div>
          <h2 className="mt-8 mb-3 text-2xl font-bold">Customer reviews</h2>
          {reviews.length ? <ul className="space-y-2">{reviews.map((r) => <li key={r.id} className="card"><Stars value={r.rating} /> <b>{r.name}</b> <small className="text-cocoa/50">{when(r.created_at)}</small><p>{r.body}</p></li>)}</ul>
            : <Empty>No reviews yet. Order it and be the first.</Empty>}
        </>
      )}</Loading>
    </Page>
  );
}
