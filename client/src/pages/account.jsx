import { useEffect, useState } from 'react';
import { api, go, Link, rs, setSession, STATUS, useApi, useApp, when } from '../lib.jsx';
import { Empty, Field, Form, Grid, Input, Loading, Page, QR, Spinner, Stars } from '../ui.jsx';
import { AddressForm } from './checkout.jsx';

const HOME = { customer: '/', owner: '/owner', admin: '/admin', delivery: '/delivery' };
const hashParams = () => new URLSearchParams(location.hash.slice(1));

export function Login({ role, search }) {
  const { act, setUser, say } = useApp();
  const [unverified, setUnverified] = useState('');
  useEffect(() => {
    const h = hashParams();
    if (h.get('error_description')) say(h.get('error_description'), true);
    else if (h.get('type') === 'signup') say('Email verified. You can sign in now.');
    if (location.hash) history.replaceState(null, '', location.pathname);
  }, []);
  return (
    <Page title={<span className="capitalize">{role} login</span>} narrow>
      <div className="card">
        <Form submit="Sign in" onSubmit={async (v) => {
          try {
            const s = await api('/auth/login', { body: { email: v.email, password: v.password, role } });
            setSession(s, v.remember === 'on');
            setUser({ ...s.user, points: 0 });
            api('/auth/me').then(setUser);
            new URLSearchParams(search).get('next') === 'back' ? history.back() : go(HOME[role]);
          } catch (e) { say(e.message, true); if (/confirm|verif/i.test(e.message)) setUnverified(v.email); }
        }}>
          <Input label="Email" name="email" type="email" autoComplete="email" />
          <Input label="Password" name="password" type="password" autoComplete="current-password" />
          <label className="flex gap-2 text-sm"><input type="checkbox" name="remember" />Remember me</label>
        </Form>
        {unverified && <button className="btn-alt mt-2" onClick={() => act(() => api('/auth/verify/resend', { body: { email: unverified } }), 'Verification email sent')}>Resend verification email</button>}
        <p className="mt-4 flex justify-between text-sm"><Link to="/forgot" className="text-crust">Forgot password?</Link><Link to={`/register/${role}`} className="text-crust">Create {role} account</Link></p>
      </div>
      <p className="mt-4 text-center text-sm">{Object.keys(HOME).filter((r) => r !== role).map((r) => <Link key={r} to={`/login/${r}`} className="mx-2 capitalize underline">{r}</Link>)}</p>
    </Page>
  );
}

export function Register({ role }) {
  const { say } = useApp();
  const [done, setDone] = useState(null);
  if (done) return <Page narrow><div className="card text-center"><h1 className="text-2xl font-bold">{done.verify_email ? 'Check your email' : 'Account created'}</h1><p className="my-2">{done.verify_email ? 'Click the link we sent you to verify your address, then sign in.' : 'You can sign in now.'}{role === 'delivery' && ' The bakery must approve your account before you receive deliveries.'}</p><Link className="btn" to={`/login/${role}`}>Go to login</Link></div></Page>;
  return (
    <Page title={<span className="capitalize">{role} registration</span>} narrow>
      <div className="card">
        <Form submit="Register" onSubmit={async (v) => {
          try { setDone(await api('/auth/register', { body: { ...v, role, birthday: v.birthday || null, referral: v.referral || undefined, whatsapp_opt_in: v.whatsapp_opt_in === 'on' } })); }
          catch (e) { say(e.message, true); }
        }}>
          <Input label="Full name" name="name" autoComplete="name" />
          <Input label="Email" name="email" type="email" autoComplete="email" />
          <Input label="Mobile number" name="phone" type="tel" autoComplete="tel" pattern="\+?[0-9 ]{10,15}" />
          <Input label="Password (8 characters or more)" name="password" type="password" minLength="8" autoComplete="new-password" />
          {role === 'customer' && <><Input label="Birthday (for birthday rewards)" name="birthday" type="date" required={false} /><Input label="Referral code (optional)" name="referral" required={false} /></>}
          {role === 'delivery' && <Input label="Vehicle type and number" name="vehicle" />}
          {(role === 'owner' || role === 'admin') && <Input label="Invite code" name="invite_code" type="password" />}
          <label className="flex gap-2 text-sm"><input type="checkbox" name="whatsapp_opt_in" />Send me order updates on WhatsApp</label>
        </Form>
      </div>
    </Page>
  );
}

export function Forgot() {
  const { act } = useApp();
  return <Page title="Forgot password" narrow><div className="card"><Form submit="Send reset link" onSubmit={(v) => act(() => api('/auth/forgot', { body: v }), 'If that account exists, a reset link is on its way')}><Input label="Email" name="email" type="email" /></Form></div></Page>;
}

export function Reset() {
  const { act } = useApp();
  const [token] = useState(() => hashParams().get('access_token'));
  useEffect(() => history.replaceState(null, '', location.pathname), []);
  if (!token) return <Page narrow><Empty>This reset link is invalid or has expired. <Link to="/forgot" className="text-crust">Request a new one</Link></Empty></Page>;
  return <Page title="Set a new password" narrow><div className="card"><Form submit="Change password" onSubmit={(v) => act(async () => { await api('/auth/reset', { body: { access_token: token, password: v.password } }); go('/login/customer'); }, 'Password changed. Sign in again.')}><Input label="New password" name="password" type="password" minLength="8" /></Form></div></Page>;
}

const TABS = ['current orders', 'previous orders', 'profile', 'addresses', 'payments', 'favourites', 'wishlist', 'loyalty', 'notifications', 'support'];

export function Account({ tab = 'current-orders' }) {
  const { user, logout } = useApp();
  return (
    <Page title="My account">
      <nav className="mb-4 flex gap-2 overflow-x-auto">
        {TABS.map((t) => { const slug = t.replace(' ', '-'); return <Link key={t} to={`/account/${slug}`} className={`shrink-0 rounded-full px-3 py-1 text-sm capitalize ${tab === slug ? 'bg-cocoa text-white' : 'bg-white'}`}>{t}</Link>; })}
        <button className="shrink-0 rounded-full bg-white px-3 py-1 text-sm text-red-700" onClick={logout}>Logout</button>
      </nav>
      {tab.endsWith('orders') && <Orders current={tab === 'current-orders'} />}
      {tab === 'profile' && <Profile user={user} />}
      {tab === 'addresses' && <Addresses />}
      {tab === 'payments' && <Payments />}
      {(tab === 'favourites' || tab === 'wishlist') && <Saved kind={tab === 'favourites' ? 'favourite' : 'wishlist'} />}
      {tab === 'loyalty' && <Loyalty user={user} />}
      {tab === 'notifications' && <Notifications />}
      {tab === 'support' && <Support />}
    </Page>
  );
}

export async function reorder(orderId, app) {
  const o = await api(`/orders/${orderId}`);
  const items = o.items.filter((i) => app.shop.data?.products.some((p) => p.id === i.product_id && p.available && p.stock > 0));
  if (!items.length) throw new Error('Those items are not available right now');
  app.setCart((c) => ({ ...c, ...Object.fromEntries(items.map((i) => [i.product_id, i.qty])) }));
  go('/cart');
}

function Orders({ current }) {
  const app = useApp();
  const q = useApi('/orders', 15000);
  return (
    <Loading q={q}>{(all) => {
      const list = all.filter((o) => current !== ['delivered', 'cancelled'].includes(o.status));
      if (!list.length) return <Empty>No {current ? 'current' : 'previous'} orders.</Empty>;
      return <ul className="space-y-3">{list.map((o) => (
        <li key={o.id} className="card flex flex-wrap items-center gap-3">
          <div className="flex-1"><p className="font-bold">{o.code} <span className="text-crust">· {STATUS[o.status]}</span></p><p className="text-sm">{o.summary}</p><p className="text-xs text-cocoa/60">{when(o.created_at)} · {rs(o.total_paise)}</p></div>
          <Link to={`/order/${o.id}`} className="btn-alt">{current ? 'Track' : 'Details'}</Link>
          {!current && <button className="btn" onClick={() => app.act(() => reorder(o.id, app))}>Reorder</button>}
        </li>))}</ul>;
    }}</Loading>
  );
}

function Profile({ user }) {
  const { act, refreshUser } = useApp();
  return (
    <div className="card max-w-lg">
      <p className="mb-3 text-sm">{user.email} · Referral code <b className="text-crust">{user.referral_code}</b></p>
      <Form onSubmit={(v) => act(async () => { await api('/auth/me', { method: 'PUT', body: { ...v, birthday: v.birthday || null, whatsapp_opt_in: v.whatsapp_opt_in === 'on' } }); await refreshUser(); }, 'Profile updated')}>
        <Input label="Name" name="name" defaultValue={user.name} />
        <Input label="Mobile" name="phone" defaultValue={user.phone} />
        <Input label="Birthday (can be set once)" name="birthday" type="date" required={false} defaultValue={user.birthday || ''} disabled={Boolean(user.birthday)} />
        <label className="flex gap-2 text-sm"><input type="checkbox" name="whatsapp_opt_in" defaultChecked={user.whatsapp_opt_in} />WhatsApp order updates</label>
      </Form>
    </div>
  );
}

function Addresses() {
  const { act } = useApp();
  const q = useApi('/addresses');
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Loading q={q}>{(list) => <ul className="space-y-2">{list.map((a) => <li key={a.id} className="card flex justify-between"><span><b>{a.label}</b><br />{a.line}, {a.city} {a.pincode}</span><button className="text-red-700" onClick={() => act(async () => { await api(`/addresses/${a.id}`, { method: 'DELETE' }); await q.reload(); }, 'Removed')}>Remove</button></li>)}{!list.length && <Empty>No saved addresses.</Empty>}</ul>}</Loading>
      <div className="card"><AddressForm onSaved={q.reload} /></div>
    </div>
  );
}

function Payments() {
  const q = useApi('/payments');
  return <Loading q={q}>{(list) => (list.length ? <ul className="space-y-2">{list.map((p) => <li key={p.id} className="card flex justify-between text-sm"><Link to={`/order/${p.order_id}`}><b>{p.code}</b> · {p.method.toUpperCase()}<br />{when(p.created_at)} {p.gateway_payment_id || p.reference}</Link><span className="text-right"><b>{rs(p.amount_paise)}</b><br />{p.status.replace('_', ' ')}</span></li>)}</ul> : <Empty>No payments yet.</Empty>)}</Loading>;
}

function Saved({ kind }) {
  const { saved, shop } = useApp();
  const ids = new Set(saved.data?.filter((s) => s.kind === kind).map((s) => s.product_id));
  const items = shop.data?.products.filter((p) => ids.has(p.id)) || [];
  return items.length ? <Grid items={items} /> : <Empty>Nothing saved yet. Tap the icons on a product to add it.</Empty>;
}

function Loyalty({ user }) {
  const q = useApi('/loyalty');
  return (
    <>
      <div className="card mb-3"><p className="text-3xl font-bold text-crust">{user.points} points</p><p className="text-sm">1 point = ₹1 off at checkout. Share your code <b>{user.referral_code}</b>: you both earn points on your friend’s first delivered order.</p></div>
      <Loading q={q}>{(list) => <ul className="space-y-1">{list.map((l) => <li key={l.id} className="card flex justify-between !p-3 text-sm"><span>{l.reason} · {when(l.created_at)}</span><b className={l.points > 0 ? 'text-green-700' : 'text-red-700'}>{l.points > 0 && '+'}{l.points}</b></li>)}</ul>}</Loading>
    </>
  );
}

export function Notifications() {
  const { refreshUser } = useApp();
  const q = useApi('/notifications', 15000);
  useEffect(() => { if (q.data?.some((n) => !n.read)) api('/notifications/read', { body: {} }).then(refreshUser); }, [q.data]);
  return <Loading q={q}>{(list) => (list.length ? <ul className="space-y-2">{list.map((n) => <li key={n.id} className={`card !p-3 ${n.read ? '' : '!border-crust'}`}><b>{n.title}</b> <small className="text-cocoa/50">{when(n.created_at)}</small><p className="text-sm">{n.body}</p></li>)}</ul> : <Empty>No notifications.</Empty>)}</Loading>;
}

export function Support() {
  const { user, act, shop } = useApp();
  const q = useApi(user?.role === 'customer' ? '/feedback' : null);
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="card">
        {shop.data && <a className="btn !bg-green-700" target="_blank" rel="noreferrer" href={`https://wa.me/${shop.data.shop.whatsapp}?text=${encodeURIComponent('Hello SHIVAM BAKERY, I need help with ')}`}>Chat on WhatsApp</a>}
        <p className="my-2 text-sm">Phone {shop.data?.shop.phone} · {shop.data?.shop.email}</p>
        {user?.role === 'customer' ? (
          <Form submit="Send" onSubmit={(v, f) => act(async () => { await api('/feedback', { body: v }); f.reset(); await q.reload(); }, 'Sent. We will reply in your notifications.')}>
            <Field label="Type"><select name="kind" className="input"><option value="support">Question</option><option value="complaint">Complaint</option></select></Field>
            <Field label="Message"><textarea name="body" className="input" required maxLength="1000" /></Field>
          </Form>
        ) : <p className="text-sm"><Link to="/login/customer" className="text-crust">Sign in</Link> to send us a message.</p>}
      </div>
      <ul className="space-y-2">{q.data?.map((f) => <li key={f.id} className="card text-sm"><b className="capitalize">{f.kind}</b> · {f.status}<p>{f.body}</p>{f.reply && <p className="mt-1 text-crust">Bakery: {f.reply}</p>}</li>)}</ul>
    </div>
  );
}

const STEPS = ['placed', 'accepted', 'preparing', 'ready', 'out_for_delivery', 'delivered'];
const loadScript = (src) => new Promise((ok, no) => { if (window.Razorpay) return ok(); const s = Object.assign(document.createElement('script'), { src, onload: ok, onerror: () => no(new Error('Could not load the payment window')) }); document.head.append(s); });
export const mapsLink = (lat, lng, text) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(lat != null ? `${lat},${lng}` : text)}`;

export function Order({ id }) {
  const app = useApp();
  const { act } = app;
  const q = useApi(`/orders/${id}`, 10000);
  const [rating, setRating] = useState(5);

  const payOnline = (o) => act(async () => {
    const d = await api(`/orders/${o.id}/razorpay`, { body: {} });
    await loadScript('https://checkout.razorpay.com/v1/checkout.js');
    new window.Razorpay({ key: d.key, order_id: d.order_id, amount: d.amount, name: 'SHIVAM BAKERY', description: o.code, prefill: { name: d.name, email: d.email, contact: d.phone }, theme: { color: '#d9641e' },
      handler: (r) => act(async () => { await api(`/orders/${o.id}/razorpay/verify`, { body: r }); await q.reload(); }, 'Payment successful') }).open();
  });

  return (
    <Page narrow>
      <Loading q={q}>{(o) => {
        const steps = STEPS.filter((s) => o.fulfilment === 'delivery' || s !== 'out_for_delivery');
        const at = steps.indexOf(o.status);
        const open = !['delivered', 'cancelled'].includes(o.status);
        return (
          <div className="space-y-4">
            <div><h1 className="text-2xl font-bold">{o.code}</h1><p className="text-sm">{when(o.created_at)} · {o.fulfilment}{o.scheduled_for && ` · scheduled ${when(o.scheduled_for)}`}</p></div>
            {o.status === 'cancelled' ? <p className="card font-bold text-red-700">Cancelled{o.payment_status === 'refund_pending' && ' · your refund is being processed'}</p> : (
              <ol className="card space-y-1 no-print">{steps.map((s, i) => <li key={s} className={`flex gap-2 ${i <= at ? 'font-semibold text-crust' : 'text-cocoa/40'}`}><span>{i <= at ? '●' : '○'}</span>{STATUS[s]}</li>)}{open && o.eta && <li className="pt-2 text-sm">Estimated {o.fulfilment === 'delivery' ? 'delivery' : 'pickup'}: <b>{when(o.eta)}</b></li>}</ol>
            )}
            {open && o.otp && <p className="card text-center">Your {o.fulfilment === 'delivery' ? 'delivery' : 'pickup'} OTP<br /><b className="text-3xl tracking-widest">{o.otp}</b><br /><small>Share it only when you receive the order.</small></p>}
            {o.driver && open && (
              <div className="card">
                <p><b>{o.driver.name}</b> is your delivery partner · <a className="text-crust" href={`tel:${o.driver.phone}`}>Call</a></p>
                {o.driver.lat != null && <><iframe title="Live location of delivery partner" className="mt-2 h-60 w-full rounded-xl border-0" src={`https://maps.google.com/maps?q=${o.driver.lat},${o.driver.lng}&z=15&output=embed`} /><small>Location updated {when(o.driver.located_at)}</small></>}
              </div>
            )}
            {open && o.payment_method === 'razorpay' && o.payment_status === 'pending' && <div className="card no-print"><p>Complete payment within 30 minutes to keep this order.</p><button className="btn mt-2" onClick={() => payOnline(o)}>Pay {rs(o.total_paise)}</button></div>}
            {o.upi && o.payment_status === 'pending' && (
              <div className="card text-center no-print">
                <p>Scan with any UPI app to pay <b>{rs(o.total_paise)}</b></p>
                <div className="flex justify-center"><QR value={o.upi} /></div>
                <a className="btn-alt" href={o.upi}>Open UPI app</a>
                <Form className="mt-3 space-y-2 text-left" submit="I have paid" onSubmit={(v) => act(async () => { await api(`/orders/${o.id}/utr`, { body: v }); await q.reload(); }, 'Thanks. The bakery will verify your payment.')}><Input label="UPI reference number (UTR)" name="utr" /></Form>
              </div>
            )}
            <div className="card">
              <h2 className="font-bold">Receipt</h2>
              <p className="text-sm">{o.shop.name} · {o.shop.address}</p>
              <table className="my-2 w-full text-sm"><tbody>
                {o.items.map((i) => <tr key={i.id}><td>{i.qty} × {i.name}{i.free_qty > 0 && ` (+${i.free_qty} free)`}</td><td className="text-right">{rs(i.qty * i.unit_paise)}</td></tr>)}
                {o.discount_paise > 0 && <tr><td>Coupon {o.coupon_code}</td><td className="text-right">−{rs(o.discount_paise)}</td></tr>}
                {o.points_used > 0 && <tr><td>Loyalty points</td><td className="text-right">−{rs(o.points_used * 100)}</td></tr>}
                <tr><td>Delivery charge</td><td className="text-right">{rs(o.delivery_paise)}</td></tr>
                <tr className="border-t font-bold"><td>Total</td><td className="text-right">{rs(o.total_paise)}</td></tr>
              </tbody></table>
              <p className="text-sm">Payment: {o.payment_method.toUpperCase()} · {o.payment_status.replace('_', ' ')}</p>
              {o.address_text && <p className="text-sm">To: {o.address_text}</p>}
              {o.instructions && <p className="text-sm">Note: {o.instructions}</p>}
              {o.cake && <p className="text-sm">Cake message: {o.cake.message || 'none'}{o.cake.reference_url && <> · <a className="text-crust" href={o.cake.reference_url} target="_blank" rel="noreferrer">reference image</a></>}</p>}
            </div>
            <div className="flex flex-wrap gap-2 no-print">
              <button className="btn-alt" onClick={() => print()}>Print receipt</button>
              <button className="btn-alt" onClick={() => act(() => reorder(o.id, app))}>Reorder</button>
              <a className="btn-alt" target="_blank" rel="noreferrer" href={`https://wa.me/${o.shop.whatsapp}?text=${encodeURIComponent(`Help with order ${o.code}`)}`}>WhatsApp support</a>
              {['placed', 'accepted'].includes(o.status) && <button className="btn !bg-red-700" onClick={() => confirm('Cancel this order?') && act(async () => { await api(`/orders/${o.id}/cancel`, { body: {} }); await q.reload(); }, 'Order cancelled')}>Cancel order</button>}
            </div>
            {o.status === 'delivered' && (
              <div className="space-y-3 no-print">
                {o.items.filter((i) => i.product_id).map((i) => <ReviewForm key={i.id} item={i} />)}
                {o.fulfilment === 'delivery' && !o.feedback && (
                  <div className="card"><h2 className="font-bold">How was the delivery?</h2><Stars value={rating} onPick={setRating} />
                    <Form submit="Send feedback" onSubmit={(v) => act(async () => { await api('/feedback', { body: { kind: 'delivery', order_id: o.id, rating, body: v.body } }); await q.reload(); }, 'Thank you')}><textarea name="body" className="input" required aria-label="Delivery feedback" /></Form>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      }}</Loading>
    </Page>
  );
}

function ReviewForm({ item }) {
  const { act } = useApp();
  const [rating, setRating] = useState(5);
  return (
    <div className="card"><h2 className="font-bold">Rate {item.name}</h2><Stars value={rating} onPick={setRating} />
      <Form submit="Post review" onSubmit={(v) => act(() => api('/reviews', { body: { product_id: item.product_id, rating, body: v.body } }), 'Review posted')}><textarea name="body" className="input" aria-label={`Review of ${item.name}`} placeholder="What did you think?" /></Form>
    </div>
  );
}
