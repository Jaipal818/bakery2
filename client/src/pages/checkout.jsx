import { useEffect, useState } from 'react';
import { api, go, Link, rs, useApi, useApp } from '../lib.jsx';
import { Empty, Field, Form, Input, Loading, Page, Qty, readImage, Spinner } from '../ui.jsx';

export function AddressForm({ onSaved }) {
  const { act } = useApp();
  const [pos, setPos] = useState(null);
  return (
    <Form submit="Save address" onSubmit={(v, form) => act(async () => { const a = await api('/addresses', { body: { ...v, ...pos } }); form.reset(); setPos(null); await onSaved(a); }, 'Address saved')}>
      <div className="grid grid-cols-2 gap-2"><Input label="Label" name="label" defaultValue="Home" /><Input label="Pincode" name="pincode" inputMode="numeric" pattern="\d{6}" /></div>
      <Input label="House, street, landmark" name="line" />
      <Input label="City" name="city" />
      <button type="button" className="btn-alt" onClick={() => navigator.geolocation?.getCurrentPosition((p) => setPos({ lat: p.coords.latitude, lng: p.coords.longitude }), () => act(() => { throw new Error('Location permission was denied'); }))}>
        {pos ? '📍 Location pinned' : '📍 Pin my current location (for accurate delivery)'}
      </button><br />
    </Form>
  );
}

function SignInPrompt() {
  return <div className="card text-center"><p>Sign in as a customer to place your order.</p><Link to="/login/customer?next=back" className="btn mt-3">Sign in or register</Link></div>;
}

/** Delivery or takeaway, address, time and payment. Shared by the cart and cake booking. */
function CheckoutFields({ value, set, needTime, minTime }) {
  const { shop } = useApp();
  const addresses = useApi('/addresses');
  const [adding, setAdding] = useState(false);
  useEffect(() => { if (!value.address_id && addresses.data?.[0]) set({ address_id: addresses.data[0].id }); }, [addresses.data]);
  const pay = shop.data?.payments || {};
  const chip = (on) => `rounded-xl border px-4 py-2 text-sm font-semibold ${on ? 'border-crust bg-orange-50 text-crust' : 'border-cocoa/20 bg-white'}`;
  return (
    <div className="space-y-4">
      <div className="flex gap-2">{[['delivery', '🛵 Home delivery'], ['takeaway', '🛍️ Takeaway']].map(([k, l]) => <button type="button" key={k} className={chip(value.fulfilment === k)} onClick={() => set({ fulfilment: k })}>{l}</button>)}</div>
      {value.fulfilment === 'delivery' && (
        <div>
          <p className="text-sm font-medium">Delivery address</p>
          {addresses.data?.map((a) => <label key={a.id} className="card mt-2 flex gap-2 !p-3 text-sm"><input type="radio" name="address" checked={value.address_id === a.id} onChange={() => set({ address_id: a.id })} /><span><b>{a.label}</b> · {a.line}, {a.city} {a.pincode}</span></label>)}
          {adding || addresses.data?.length === 0 ? <div className="card mt-2"><AddressForm onSaved={async (a) => { await addresses.reload(); set({ address_id: a.id }); setAdding(false); }} /></div>
            : <button type="button" className="btn-alt mt-2" onClick={() => setAdding(true)}>+ New address</button>}
        </div>
      )}
      <Field label={needTime ? 'Delivery date and time' : 'Delivery time (leave empty for as soon as possible)'}>
        <input type="datetime-local" className="input" required={needTime} min={minTime} value={value.time} onChange={(e) => set({ time: e.target.value })} />
      </Field>
      <Field label="Special instructions"><textarea className="input" maxLength="500" value={value.instructions} onChange={(e) => set({ instructions: e.target.value })} /></Field>
      <div>
        <p className="mb-1 text-sm font-medium">Payment</p>
        <div className="flex flex-wrap gap-2">
          {[['razorpay', 'UPI / Card / QR (Razorpay)', pay.razorpay], ['upi_qr', 'Scan UPI QR', pay.upi_qr], ['cod', 'Cash on Delivery', true]].filter((x) => x[2])
            .map(([k, l]) => <button type="button" key={k} className={chip(value.payment_method === k)} onClick={() => set({ payment_method: k })}>{l}</button>)}
        </div>
      </div>
    </div>
  );
}

function useCheckout() {
  const [value, setValue] = useState({ fulfilment: 'delivery', address_id: null, time: '', instructions: '', payment_method: 'cod' });
  const set = (patch) => setValue((v) => ({ ...v, ...patch }));
  const { time, ...rest } = value;
  return { value, set, body: { ...rest, scheduled_for: time ? new Date(time).toISOString() : null } };
}

export function Cart() {
  const { cart, setQty, setCart, shop, user, say, act } = useApp();
  const c = useCheckout();
  const [coupon, setCoupon] = useState('');
  const [typed, setTyped] = useState('');
  const [points, setPoints] = useState(false);
  const [bill, setBill] = useState(null);
  const [error, setError] = useState('');
  const [couponError, setCouponError] = useState('');
  const [busy, setBusy] = useState(false);
  const lines = Object.entries(cart).map(([id, qty]) => ({ product_id: Number(id), qty }));
  const body = { ...c.body, lines, coupon: coupon || null, use_points: points };
  const key = JSON.stringify(body);
  useEffect(() => {
    if (user?.role !== 'customer' || !lines.length) return;
    let live = true;
    setBill(null);
    api('/quote', { body }).then((b) => live && (setBill(b), setError('')), (e) => {
      if (!live) return;
      // a coupon that does not apply is dropped, so the bill stays visible and the order can go ahead
      if (coupon) { setCouponError(e.message); setCoupon(''); } else setError(e.message);
    });
    return () => { live = false; };
  }, [key, user?.id]);

  if (!lines.length) return <Page title="Your cart" narrow><Empty>Your cart is empty. <Link to="/menu" className="font-bold text-crust">Browse the menu</Link></Empty></Page>;
  if (!shop.data) return <Spinner />;
  const place = async () => {
    setBusy(true);
    await act(async () => { const o = await api('/orders', { body }); setCart({}); say(`Order ${o.code} placed`); go(`/order/${o.id}`); });
    setBusy(false);
  };
  return (
    <Page title="Your cart">
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-3">
          {lines.map(({ product_id: id, qty }) => {
            const p = shop.data.products.find((x) => x.id === id);
            return (
              <div key={id} className="card flex items-center gap-3 !p-3">
                {p && <img src={p.image_url || '/logo.svg'} alt="" className="size-16 rounded-xl object-cover" />}
                <div className="flex-1"><p className="font-semibold">{p?.name || 'No longer available'}</p>{p && <p className="text-sm">{rs(p.sell_paise)} × {qty}{p.bogo && ` + ${qty} free`}</p>}</div>
                {p && <Qty id={id} stock={p.stock} />}
                <button aria-label="Remove" className="text-red-700" onClick={() => setQty(id, 0)}>✕</button>
              </div>
            );
          })}
        </div>
        <div className="space-y-4">
          {user?.role !== 'customer' ? <SignInPrompt /> : (
            <>
              <CheckoutFields value={c.value} set={c.set} />
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setCouponError(''); setCoupon(typed.trim().toUpperCase()); }}>
                <input className="input" aria-label="Coupon code" placeholder="Coupon code" value={typed} onChange={(e) => setTyped(e.target.value)} />
                <button className="btn-alt">Apply</button>
                {coupon && <button type="button" className="btn-alt" onClick={() => { setCoupon(''); setTyped(''); }}>Remove</button>}
              </form>
              {couponError && <p role="alert" className="text-sm text-red-700">{couponError}</p>}
              {user.points > 0 && <label className="flex gap-2 text-sm"><input type="checkbox" checked={points} onChange={(e) => setPoints(e.target.checked)} />Redeem loyalty points (you have {user.points})</label>}
              <div className="card">
                <h2 className="mb-2 text-lg font-bold">Bill details</h2>
                {error && <p role="alert" className="text-red-700">{error}</p>}
                {!error && !bill && <Spinner />}
                {!error && bill && (
                  <>
                    <dl className="space-y-1 text-sm [&>div]:flex [&>div]:justify-between">
                      <div><dt>Items</dt><dd>{rs(bill.subtotal_paise)}</dd></div>
                      {bill.discount_paise > 0 && <div className="text-green-700"><dt>Coupon {bill.coupon_code}</dt><dd>−{rs(bill.discount_paise)}</dd></div>}
                      {bill.points_used > 0 && <div className="text-green-700"><dt>Loyalty points</dt><dd>−{rs(bill.points_used * 100)}</dd></div>}
                      <div><dt>Delivery charge</dt><dd>{bill.delivery_paise ? rs(bill.delivery_paise) : 'Free'}</dd></div>
                      <div className="border-t pt-2 text-base font-bold"><dt>To pay</dt><dd>{rs(bill.total_paise)}</dd></div>
                    </dl>
                    <button className="btn mt-4 w-full" disabled={busy || (c.value.fulfilment === 'delivery' && !c.value.address_id)} onClick={place}>{busy ? 'Placing order…' : 'Confirm order'}</button>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </Page>
  );
}

export function Cake() {
  const { user, act, say } = useApp();
  const q = useApi('/cakes/options');
  const c = useCheckout();
  const [o, setO] = useState({ occasion: 'Birthday', flavour: '', design: '', weight_kg: 1, eggless: false, message: '' });
  const [file, setFile] = useState(null);
  return (
    <Page title="Book a custom cake" narrow>
      <Loading q={q}>{(opt) => {
        const flavour = o.flavour || Object.keys(opt.flavours)[0], design = o.design || Object.keys(opt.designs)[0];
        const weight = opt.weights.includes(Number(o.weight_kg)) ? Number(o.weight_kg) : opt.weights[0];
        const estimate = Math.round((opt.flavours[flavour] * weight + opt.designs[design] + (o.eggless ? opt.eggless_per_kg * weight : 0)) * 100);
        const select = (name, label, val, entries) => <Field label={label}><select className="input" value={val} onChange={(e) => setO({ ...o, [name]: e.target.value })}>{entries.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>;
        const earliest = new Date(Date.now() + (opt.notice_hours + 1) * 36e5);
        const minTime = new Date(earliest - earliest.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
        const book = () => act(async () => {
          const r = await api('/cakes', { body: { ...c.body, occasion: o.occasion, flavour, design, weight_kg: weight, eggless: o.eggless, message: o.message, image: await readImage(file) } });
          say(`Cake booked: ${r.code}`); go(`/order/${r.id}`);
        });
        return (
          <Form className="space-y-4" submit="Book this cake" onSubmit={() => (user?.role === 'customer' ? book() : go('/login/customer?next=back'))}>
            <div className="grid grid-cols-2 gap-3">
              {select('occasion', 'Occasion', o.occasion, ['Birthday', 'Anniversary', 'Celebration'].map((x) => [x, x]))}
              {select('flavour', 'Flavour', flavour, Object.entries(opt.flavours).map(([k, v]) => [k, `${k} (₹${v}/kg)`]))}
              {select('weight_kg', 'Weight', weight, opt.weights.map((w) => [w, `${w} kg`]))}
              {select('design', 'Design', design, Object.entries(opt.designs).map(([k, v]) => [k, v ? `${k} (+₹${v})` : k]))}
            </div>
            <label className="flex gap-2 text-sm"><input type="checkbox" checked={o.eggless} onChange={(e) => setO({ ...o, eggless: e.target.checked })} />Eggless (+₹{opt.eggless_per_kg}/kg)</label>
            <Field label="Message on the cake"><input className="input" maxLength="80" value={o.message} onChange={(e) => setO({ ...o, message: e.target.value })} placeholder="Happy Birthday!" /></Field>
            <Field label="Reference image (optional)"><input type="file" accept="image/*" className="input" onChange={(e) => setFile(e.target.files[0])} /></Field>
            {user?.role === 'customer' ? <CheckoutFields value={c.value} set={c.set} needTime minTime={minTime} /> : <p className="card text-sm">You will be asked to sign in before booking.</p>}
            <p className="card text-lg font-bold">Estimated price: {rs(estimate)} <small className="block font-normal text-cocoa/60">Delivery charge extra. Needs {opt.notice_hours} hours’ notice.</small></p>
          </Form>
        );
      }}</Loading>
    </Page>
  );
}
