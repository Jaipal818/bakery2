// Owner, admin and delivery dashboards
import { useEffect, useState } from 'react';
import { api, Link, rs, STATUS, useApi, useApp, when } from '../lib.jsx';
import { Empty, Field, Form, Input, Loading, Page, readImage } from '../ui.jsx';
import { mapsLink, Notifications } from './account.jsx';

const Table = ({ head, rows }) => (
  <div className="card overflow-x-auto !p-0"><table className="w-full text-left text-sm">
    <thead className="bg-amber-100"><tr>{head.map((h) => <th key={h} className="px-3 py-2 whitespace-nowrap">{h}</th>)}</tr></thead>
    <tbody>{rows.map((r, i) => <tr key={i} className="border-t align-top">{r.map((c, j) => <td key={j} className="px-3 py-2">{c}</td>)}</tr>)}{!rows.length && <tr><td colSpan={head.length} className="p-6 text-center text-cocoa/50">Nothing here yet</td></tr>}</tbody>
  </table></div>
);
const Btn = (p) => <button type="button" className="btn-alt !px-3 !py-1 !text-xs" {...p} />;

/** Run a management request, then refresh the list. */
function useAction(reload) {
  const { act, shop } = useApp();
  return (path, body, method, message = 'Saved') => act(async () => { await api('/manage' + path, { method: method || 'POST', body }); await reload?.(); shop.reload(); }, message);
}

const DEFAULTS = { low_stock_at: 5, sort: 0, value: 0, min_order_paise: 0, per_user_limit: 100, slot_start: '00:00', slot_end: '23:59' };
// field: [name, label, type, options]; money fields are typed in rupees and sent as paise
function Editor({ fields, row, onSave, onClose }) {
  const { act } = useApp();
  return (
    <div className="card mb-4">
      <Form key={row?.id || 'new'} className="grid gap-3 sm:grid-cols-2" submit={row ? 'Save changes' : 'Add'} onSubmit={(v, form) => act(async () => {
        const body = {};
        for (const [name, , type] of fields) {
          const raw = v[name];
          if (type === 'check') body[name] = raw === 'on';
          else if (type === 'image') body[name] = await readImage(raw);
          else if (type === 'money') body[name] = raw === '' ? null : Math.round(Number(raw) * 100);
          else if (type === 'number' || type === 'ref') body[name] = raw === '' ? null : Number(raw);
          else body[name] = type === 'date' && raw === '' ? null : raw;
        }
        if (await onSave(body)) { form.reset(); onClose?.(); }
      })}>
        {fields.map(([name, label, type = 'text', options]) => {
          const value = row ? row[name] : DEFAULTS[name];
          if (type === 'check') return <label key={name} className="flex items-center gap-2 text-sm"><input type="checkbox" name={name} defaultChecked={row ? value : ['available', 'active'].includes(name)} />{label}</label>;
          if (type === 'select' || type === 'ref') return <Field key={name} label={label}><select name={name} className="input" defaultValue={value ?? ''}>{options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>;
          if (type === 'image') return <Field key={name} label={label}><input type="file" accept="image/*" name={name} className="input" /></Field>;
          const optional = ['discount_price_paise', 'max_discount_paise', 'expires_on', 'description', 'upi_id'].includes(name);
          return <Input key={name} label={label} name={name} required={!optional} type={type === 'money' || type === 'number' ? 'number' : type} step={type === 'money' || type === 'number' ? 'any' : undefined}
            defaultValue={value == null ? '' : type === 'money' ? value / 100 : type === 'time' ? value.slice(0, 5) : value} />;
        })}
      </Form>
      {onClose && <button className="mt-2 text-sm underline" onClick={onClose}>Close</button>}
    </div>
  );
}

/** List + add/edit for categories, coupons and offers. */
function Crud({ name, fields, columns }) {
  const q = useApi(`/manage/${name}`);
  const run = useAction(q.reload);
  const [edit, setEdit] = useState(undefined);
  return (
    <>
      {edit === undefined ? <button className="btn mb-3" onClick={() => setEdit(null)}>+ Add new</button>
        : <Editor fields={fields} row={edit} onClose={() => setEdit(undefined)} onSave={(body) => run(edit ? `/${name}/${edit.id}` : `/${name}`, body, edit ? 'PUT' : 'POST')} />}
      <Loading q={q}>{(rows) => <Table head={[...columns.map((c) => c[0]), '']} rows={rows.map((r) => [...columns.map((c) => c[1](r)), <Btn onClick={() => { setEdit(r); scrollTo(0, 0); }}>Edit</Btn>])} />}</Loading>
    </>
  );
}

const Stat = ({ label, value }) => <div className="card"><p className="text-xs text-cocoa/60">{label}</p><p className="text-2xl font-bold text-cocoa">{value}</p></div>;

function Overview() {
  const q = useApi('/manage/overview', 20000);
  return (
    <Loading q={q}>{({ stats: s, low_stock, expiring, best }) => (
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Total orders" value={s.total} /><Stat label="Today’s orders" value={s.today} /><Stat label="Today’s revenue" value={rs(s.revenue_today)} /><Stat label="Monthly revenue" value={rs(s.revenue_month)} />
          <Stat label="Pending orders" value={s.pending} /><Stat label="Completed" value={s.completed} /><Stat label="Cancelled" value={s.cancelled} /><Stat label="Low stock items" value={low_stock.length} />
        </div>
        <div><h2 className="mb-2 font-bold">Low-stock alerts</h2><Table head={['Product', 'In stock', 'Alert at']} rows={low_stock.map((p) => [p.name, <b className="text-red-700">{p.stock}</b>, p.low_stock_at])} /></div>
        {expiring.length > 0 && <div><h2 className="mb-2 font-bold">Batches near or past expiry</h2><Table head={['Product', 'Batch qty', 'Expires']} rows={expiring.map((e) => [e.name, e.qty, e.expires_on])} /></div>}
        <div><h2 className="mb-2 font-bold">Best-selling products</h2><Table head={['Product', 'Sold']} rows={best.map((b) => [b.name, b.sold])} /></div>
      </div>
    )}</Loading>
  );
}

function Orders() {
  const q = useApi('/manage/orders', 10000);
  const run = useAction(q.reload);
  const [filter, setFilter] = useState('open');
  const NEXT = { placed: ['accepted', 'Accept'], accepted: ['preparing', 'Start preparing'], preparing: ['ready', 'Mark ready'] };
  return (
    <>
      <select className="input mb-3 !w-auto" aria-label="Filter orders" value={filter} onChange={(e) => setFilter(e.target.value)}><option value="open">Open orders</option><option value="all">All orders</option>{Object.entries(STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      <Loading q={q}>{(all) => {
        const list = all.filter((o) => filter === 'all' || (filter === 'open' ? !['delivered', 'cancelled'].includes(o.status) : o.status === filter));
        if (!list.length) return <Empty>No orders in this view.</Empty>;
        return <div className="grid gap-3 md:grid-cols-2">{list.map((o) => (
          <article key={o.id} className="card space-y-1 text-sm">
            <p className="flex justify-between font-bold"><span>{o.code}</span><span className="text-crust">{STATUS[o.status]}</span></p>
            <p>{o.customer} · <a href={`tel:${o.phone}`}>{o.phone}</a> · {when(o.created_at)}</p>
            <p className="font-medium">{o.items}</p>
            <p>{rs(o.total_paise)} · {o.payment_method.toUpperCase()} ({o.payment_status.replace('_', ' ')}{o.reference && `, UTR ${o.reference}`})</p>
            <p>{o.fulfilment === 'delivery' ? o.address_text : 'Takeaway'}{o.scheduled_for && <b> · for {when(o.scheduled_for)}</b>}</p>
            {o.instructions && <p className="text-crust">Note: {o.instructions}</p>}
            {o.cake_message != null && <p>Cake message: {o.cake_message || 'none'} {o.reference_url && <a className="text-crust underline" href={o.reference_url} target="_blank" rel="noreferrer">reference image</a>}</p>}
            {o.driver && <p>Driver: {o.driver}</p>}
            <div className="flex flex-wrap gap-2 pt-1">
              {o.payment_status === 'submitted' && o.status !== 'cancelled' && <Btn onClick={() => confirm(`Check your UPI app: did ${rs(o.total_paise)} arrive with reference ${o.reference}?`) && run(`/orders/${o.id}/verify-payment`, {})}>Verify UPI payment</Btn>}
              {NEXT[o.status] && <button className="btn !py-1" onClick={() => run(`/orders/${o.id}/status`, { status: NEXT[o.status][0] })}>{NEXT[o.status][1]}</button>}
              {o.status === 'ready' && o.fulfilment === 'takeaway' && <button className="btn !py-1" onClick={() => { const otp = prompt('Customer’s pickup OTP'); if (otp) run(`/orders/${o.id}/status`, { status: 'delivered', otp }); }}>Hand over (OTP)</button>}
              {o.fulfilment === 'delivery' && ['preparing', 'ready', 'out_for_delivery'].includes(o.status) && <Btn onClick={() => run(`/orders/${o.id}/assign`, {}, 'POST', 'Looking for a driver; OTP tries reset')}>{o.status === 'out_for_delivery' ? 'Reset OTP tries' : 'Find driver'}</Btn>}
              {!['delivered', 'cancelled'].includes(o.status) && <Btn onClick={() => confirm('Cancel this order?') && run(`/orders/${o.id}/status`, { status: 'cancelled' })}>Cancel</Btn>}
            </div>
          </article>
        ))}</div>;
      }}</Loading>
    </>
  );
}

function Products() {
  const q = useApi('/manage/products');
  const cats = useApi('/manage/categories');
  const run = useAction(q.reload);
  const [edit, setEdit] = useState(undefined);
  if (!cats.data) return <Loading q={cats}>{() => null}</Loading>;
  const fields = [['name', 'Name'], ['category_id', 'Category', 'ref', cats.data.map((c) => [c.id, c.name])], ['price_paise', 'Price ₹', 'money'], ['discount_price_paise', 'Discount price ₹', 'money'],
    ['description', 'Description'], ['low_stock_at', 'Low-stock alert at', 'number'], ['image', 'Photo', 'image'], ['available', 'Available', 'check'], ['is_special', 'Today’s special', 'check'], ['is_combo', 'Combo offer', 'check'], ['bogo', 'Buy 1 get 1', 'check']];
  return (
    <>
      {edit === undefined ? <button className="btn mb-3" onClick={() => setEdit(null)}>+ Add product</button>
        : <Editor fields={fields} row={edit} onClose={() => setEdit(undefined)} onSave={(b) => run(edit ? `/products/${edit.id}` : '/products', { ...b, description: b.description || '' }, edit ? 'PUT' : 'POST')} />}
      <Loading q={q}>{(rows) => <Table head={['', 'Name', 'Price', 'Discount', 'Stock', 'Status', 'Actions']} rows={rows.map((p) => [
        <img src={p.image_url || '/logo.svg'} alt="" className="size-10 rounded object-cover" />, p.name, rs(p.price_paise), p.discount_price_paise ? rs(p.discount_price_paise) : '-', p.stock, p.available ? 'Available' : 'Unavailable',
        <span className="flex gap-1"><Btn onClick={() => { setEdit(p); scrollTo(0, 0); }}>Edit</Btn><Btn onClick={() => confirm(`Delete ${p.name}?`) && run(`/products/${p.id}`, undefined, 'DELETE', 'Deleted')}>Delete</Btn></span>])} />}</Loading>
    </>
  );
}

function Inventory() {
  const q = useApi('/manage/products');
  const [date, setDate] = useState('');
  const report = useApi(`/manage/stock-report${date ? `?date=${date}` : ''}`);
  const run = useAction(async () => { await q.reload(); await report.reload(); });
  const csv = (rows) => { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob(['Product,Added,Used,Closing\n' + rows.map((r) => `"${r.name.replaceAll('"', '""').replace(/^[=+\-@]/, "'$&")}",${r.added},${r.used},${r.closing}`).join('\n')], { type: 'text/csv' })), download: `stock-${date || 'today'}.csv` }); a.click(); };
  return (
    <div className="space-y-5">
      <Loading q={q}>{(rows) => (
        <div className="card">
          <h2 className="mb-2 font-bold">Update stock</h2>
          <Form className="grid gap-3 sm:grid-cols-4" submit="Update" onSubmit={async (v, f) => { if (await run(`/products/${v.id}/stock`, { change: Number(v.change), reason: v.reason, expires_on: v.expires_on || null })) f.reset(); }}>
            <Field label="Product"><select name="id" className="input">{rows.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.stock})</option>)}</select></Field>
            <Input label="Add (+) or remove (−)" name="change" type="number" />
            <Input label="Reason" name="reason" defaultValue="Fresh batch" />
            <Input label="Expires on" name="expires_on" type="date" required={false} />
          </Form>
        </div>
      )}</Loading>
      <div>
        <div className="mb-2 flex items-center gap-2"><h2 className="font-bold">Daily stock report</h2><input type="date" aria-label="Report date" className="input !w-auto" value={date} onChange={(e) => setDate(e.target.value)} />{report.data && <Btn onClick={() => csv(report.data)}>Download CSV</Btn>}</div>
        <Loading q={report}>{(rows) => <Table head={['Product', 'Added', 'Sold / removed', 'Closing stock']} rows={rows.map((r) => [r.name, r.added, r.used, r.closing])} />}</Loading>
      </div>
    </div>
  );
}

const Categories = () => <Crud name="categories" fields={[['name', 'Name'], ['slot', 'Time of day', 'select', ['morning', 'afternoon', 'evening', 'all'].map((x) => [x, x])], ['slot_start', 'Serves from', 'time'], ['slot_end', 'Serves until', 'time'], ['sort', 'Display order', 'number'], ['active', 'Active', 'check']]}
  columns={[['Name', (r) => r.name], ['Slot', (r) => r.slot], ['Hours', (r) => `${r.slot_start.slice(0, 5)}–${r.slot_end.slice(0, 5)}`], ['Active', (r) => (r.active ? 'Yes' : 'No')]]} />;

function Offers() {
  const cats = useApi('/manage/categories');
  const run = useAction();
  return (
    <div className="space-y-6">
      <section><h2 className="mb-2 font-bold">Coupons</h2>
        <Crud name="coupons" fields={[['code', 'Code (capitals)'], ['description', 'Description'], ['kind', 'Type', 'select', [['percent', 'Percent off'], ['flat', 'Flat amount off (enter paise)'], ['free_delivery', 'Free delivery']]], ['value', 'Percent, or paise for flat', 'number'], ['min_order_paise', 'Minimum order ₹', 'money'], ['max_discount_paise', 'Maximum discount ₹', 'money'], ['per_user_limit', 'Uses per customer', 'number'], ['expires_on', 'Expires on', 'date'], ['first_order_only', 'First order only', 'check'], ['birthday_only', 'Birthday only', 'check'], ['active', 'Active', 'check']]}
          columns={[['Code', (r) => r.code], ['Description', (r) => r.description], ['Active', (r) => (r.active ? 'Yes' : 'No')]]} />
      </section>
      <section><h2 className="mb-2 font-bold">Daily and festival discounts</h2>
        {cats.data && <Crud name="offers" fields={[['title', 'Title'], ['percent', 'Percent off', 'number'], ['category_id', 'Applies to', 'ref', [['', 'Everything'], ...cats.data.map((c) => [c.id, c.name])]], ['starts_on', 'Starts', 'date'], ['ends_on', 'Ends', 'date'], ['active', 'Active', 'check']]}
          columns={[['Title', (r) => r.title], ['Off', (r) => `${r.percent}%`], ['Dates', (r) => `${r.starts_on} to ${r.ends_on}`], ['Active', (r) => (r.active ? 'Yes' : 'No')]]} />}
      </section>
      <section className="card"><h2 className="font-bold">Send an offer to all customers</h2>
        <Form submit="Send" onSubmit={async (v, f) => { if (confirm('Send to every customer?') && await run('/broadcast', v, 'POST', 'Offer sent')) f.reset(); }}><Input label="Title" name="title" /><Input label="Message" name="body" /></Form>
      </section>
    </div>
  );
}

function Drivers() {
  const q = useApi('/manage/drivers', 20000);
  const run = useAction(q.reload);
  return <Loading q={q}>{(rows) => <Table head={['Name', 'Phone', 'Vehicle', 'Delivered', 'Online', 'Approval']} rows={rows.map((d) => [d.name, d.phone, d.vehicle, d.delivered, d.available ? 'Yes' : 'No', <Btn onClick={() => run(`/drivers/${d.id}/approve`, { approved: !d.approved })}>{d.approved ? 'Suspend' : 'Approve'}</Btn>])} />}</Loading>;
}

function Customers() {
  const q = useApi('/manage/customers');
  return <Loading q={q}>{(rows) => <Table head={['Name', 'Email', 'Phone', 'Orders', 'Spent', 'Joined']} rows={rows.map((c) => [c.name, c.email, c.phone, c.orders, rs(c.spent_paise), when(c.created_at)])} />}</Loading>;
}

function Chart({ title, data, value, format = String }) {
  const max = Math.max(1, ...data.map((d) => d[value]));
  return (
    <figure className="card"><figcaption className="mb-2 font-bold">{title}</figcaption>
      {!data.length ? <p className="text-sm text-cocoa/50">No data yet</p> : (
        <div className="flex h-44 items-end gap-1 overflow-x-auto">{data.map((d) => (
          <div key={d.label} className="flex h-full max-w-16 min-w-8 flex-1 flex-col justify-end text-center" title={`${d.label}: ${format(d[value])}`}>
            <span className="text-[10px]">{format(d[value])}</span>
            <div className="rounded-t bg-gradient-to-t from-crust to-gold" style={{ height: `${(d[value] / max) * 75}%` }} />
            <span className="truncate text-[10px]">{d.label.length === 10 ? d.label.slice(5) : d.label}</span>
          </div>))}
        </div>
      )}
    </figure>
  );
}

function Reports() {
  const q = useApi('/manage/reports');
  return (
    <Loading q={q}>{(r) => (
      <div className="space-y-4">
        <button className="btn-alt no-print" onClick={() => print()}>Print or save as PDF</button>
        <div className="grid gap-4 md:grid-cols-2 [&>*]:min-w-0">
          <Chart title="Daily sales (30 days)" data={r.daily} value="revenue" format={rs} />
          <Chart title="Weekly sales" data={r.weekly} value="revenue" format={rs} />
          <Chart title="Monthly sales" data={r.monthly} value="revenue" format={rs} />
          <Chart title="Yearly revenue" data={r.yearly} value="revenue" format={rs} />
          <Chart title="Most popular products (units)" data={r.popular.slice(0, 10)} value="units" />
          <Chart title="Peak ordering hours" data={r.hours} value="orders" />
        </div>
        <h2 className="font-bold">Product-wise revenue</h2><Table head={['Product', 'Units', 'Revenue before coupons']} rows={r.popular.map((p) => [p.label, p.units, rs(p.revenue)])} />
        <h2 className="font-bold">Customer purchase patterns</h2><Table head={['Measure', 'Value']} rows={r.patterns.map((p) => [p.label, p.value])} />
        <h2 className="font-bold">Delivery performance</h2><Table head={['Driver', 'Deliveries', 'Average minutes', 'On time']} rows={r.delivery.map((d) => [d.label, d.deliveries, d.avg_minutes, d.on_time])} />
      </div>
    )}</Loading>
  );
}

const SETTING_FIELDS = {
  shop: [['name', 'Bakery name'], ['phone', 'Phone'], ['whatsapp', 'WhatsApp number with country code'], ['email', 'Email', 'email'], ['address', 'Address'], ['lat', 'Latitude', 'number'], ['lng', 'Longitude', 'number'], ['opens', 'Opens', 'time'], ['closes', 'Closes', 'time'], ['upi_id', 'UPI ID for QR payments']],
  delivery: [['base_paise', 'Base charge ₹', 'money'], ['base_km', 'Km covered by base charge', 'number'], ['per_km_paise', 'Extra per km ₹', 'money'], ['free_above_paise', 'Free delivery above ₹', 'money'], ['max_km', 'Maximum distance km', 'number']],
  loyalty: [['rupees_per_point', 'Rupees spent per point', 'number'], ['max_redeem_percent', 'Max % of bill payable by points', 'number'], ['referral_points', 'Referral reward points', 'number']],
  menu: [['enforce_times', 'Only allow orders within category serving hours', 'check']],
};
const lines = (o) => Object.entries(o).map(([k, v]) => `${k}: ${v}`).join('\n');
const parseLines = (s) => Object.fromEntries(s.split('\n').filter((l) => l.includes(':')).map((l) => [l.slice(0, l.lastIndexOf(':')).trim(), Number(l.slice(l.lastIndexOf(':') + 1))]));

function Settings() {
  const q = useApi('/manage/settings');
  const run = useAction(q.reload);
  return (
    <Loading q={q}>{(rows) => rows.map(({ key, value }) => (
      <section key={key}><h2 className="mb-1 font-bold capitalize">{key}</h2>
        {key === 'cake' ? (
          <div className="card mb-4"><Form onSubmit={(v) => run('/settings/cake', { flavours: parseLines(v.flavours), designs: parseLines(v.designs), weights: v.weights.split(',').map(Number).filter((n) => n > 0), eggless_per_kg: Number(v.eggless_per_kg), notice_hours: Number(v.notice_hours) }, 'PUT')}>
            {[['flavours', 'Flavours (Name: ₹ per kg)'], ['designs', 'Designs (Name: extra ₹)']].map(([k, l]) => <Field key={k} label={l}><textarea name={k} rows="6" className="input" defaultValue={lines(value[k])} /></Field>)}
            <Input label="Weights in kg, comma separated" name="weights" defaultValue={value.weights.join(', ')} />
            <Input label="Eggless extra ₹ per kg" name="eggless_per_kg" type="number" defaultValue={value.eggless_per_kg} />
            <Input label="Notice hours" name="notice_hours" type="number" defaultValue={value.notice_hours} />
          </Form></div>
        ) : <Editor fields={SETTING_FIELDS[key]} row={value} onSave={(b) => run(`/settings/${key}`, key === 'shop' ? { ...b, upi_id: b.upi_id || '' } : b, 'PUT')} />}
      </section>
    ))}</Loading>
  );
}

// ---- admin only ----
function Users() {
  const { user } = useApp();
  const q = useApi('/manage/users');
  const run = useAction(q.reload);
  const [role, setRole] = useState('');
  return (
    <>
      <select aria-label="Role" className="input mb-3 !w-auto" value={role} onChange={(e) => setRole(e.target.value)}><option value="">All accounts</option>{['customer', 'owner', 'admin', 'delivery'].map((r) => <option key={r}>{r}</option>)}</select>
      <Loading q={q}>{(rows) => <Table head={['Name', 'Email', 'Phone', 'Role', 'Status', '']} rows={rows.filter((u) => !role || u.role === role).map((u) => [u.name, u.email, u.phone, u.role, u.active ? 'Active' : 'Deactivated', u.id !== user.id && <Btn onClick={() => run(`/users/${u.id}/active`, { active: !u.active })}>{u.active ? 'Deactivate' : 'Activate'}</Btn>])} />}</Loading>
    </>
  );
}
function Payments() {
  const q = useApi('/manage/payments');
  const run = useAction(q.reload);
  return <Loading q={q}>{(rows) => <Table head={['Order', 'Customer', 'Method', 'Amount', 'Status', 'Reference', '']} rows={rows.map((p) => [p.code, p.customer, p.method, rs(p.amount_paise), p.status.replace('_', ' '), p.gateway_payment_id || p.reference || '-',
    p.status === 'refund_pending' && <Btn onClick={() => confirm('Confirm you have already refunded this in Razorpay or your UPI app.') && run(`/payments/${p.id}/refunded`, {})}>Mark refunded</Btn>])} />}</Loading>;
}
function Reviews() {
  const q = useApi('/manage/reviews');
  const run = useAction(q.reload);
  return <Loading q={q}>{(rows) => <Table head={['Product', 'Customer', 'Rating', 'Review', '']} rows={rows.map((r) => [r.product, r.customer, `${r.rating}★`, r.body, <Btn onClick={() => run(`/reviews/${r.id}/hidden`, { hidden: !r.hidden })}>{r.hidden ? 'Restore' : 'Hide'}</Btn>])} />}</Loading>;
}
function Complaints() {
  const q = useApi('/manage/feedback');
  const run = useAction(q.reload);
  return <Loading q={q}>{(rows) => <Table head={['Type', 'From', 'Order', 'Message', 'Reply']} rows={rows.map((f) => [`${f.kind}${f.rating ? ` ${f.rating}★` : ''}`, `${f.customer} ${f.phone}`, f.code || '-', f.body,
    f.status === 'resolved' ? f.reply : <Btn onClick={() => { const reply = prompt('Reply to customer'); if (reply) run(`/feedback/${f.id}`, { reply }); }}>Reply and resolve</Btn>])} />}</Loading>;
}
function Activity() {
  const q = useApi('/manage/activity', 20000);
  return <Loading q={q}>{(rows) => <Table head={['When', 'Who', 'Role', 'Action']} rows={rows.map((l) => [when(l.created_at), l.who, l.role, l.action])} />}</Loading>;
}

const OWNER_TABS = { overview: Overview, orders: Orders, products: Products, categories: Categories, inventory: Inventory, offers: Offers, delivery: Drivers, customers: Customers, reports: Reports, settings: Settings, notifications: Notifications };
const ADMIN_TABS = { ...OWNER_TABS, accounts: Users, payments: Payments, reviews: Reviews, complaints: Complaints, activity: Activity };

export function Manage({ role, tab = 'overview' }) {
  const tabs = role === 'admin' ? ADMIN_TABS : OWNER_TABS;
  const Tab = tabs[tab] || Overview;
  return (
    <Page title={role === 'admin' ? 'Admin dashboard' : 'Owner dashboard'}>
      <nav className="mb-4 flex gap-2 overflow-x-auto">{Object.keys(tabs).map((t) => <Link key={t} to={`/${role}/${t}`} className={`shrink-0 rounded-full px-3 py-1 text-sm capitalize ${tab === t ? 'bg-cocoa text-white' : 'bg-white'}`}>{t}</Link>)}</nav>
      <Tab key={tab} />
    </Page>
  );
}

export function Delivery() {
  const { act } = useApp();
  const q = useApi('/delivery', 8000);
  const online = q.data?.profile.available;
  const post = (path, body, message) => act(async () => { await api('/delivery' + path, { body }); await q.reload(); }, message);
  const status = (available, pos) => api('/delivery/status', { method: 'PUT', body: { available, ...pos } });
  const [geoError, setGeoError] = useState(false);
  // while online, share location at most every 15 seconds
  useEffect(() => {
    if (!online || !navigator.geolocation) return;
    let last = 0;
    const id = navigator.geolocation.watchPosition((p) => { setGeoError(false); if (Date.now() - last < 15000) return; last = Date.now(); status(true, { lat: p.coords.latitude, lng: p.coords.longitude }).catch(() => {}); }, () => setGeoError(true), { enableHighAccuracy: true });
    return () => navigator.geolocation.clearWatch(id);
  }, [online]);
  return (
    <Page title="Delivery dashboard" narrow>
      <Loading q={q}>{({ profile, jobs, shop }) => (
        <div className="space-y-4">
          {!profile.approved ? <p className="card">Your account is waiting for approval from the bakery.</p> : (
            <div className="card flex items-center justify-between"><b>{profile.available ? '🟢 You are online' : '⚪ You are offline'}</b><button className="btn" onClick={() => act(async () => { await status(!profile.available); await q.reload(); })}>{profile.available ? 'Go offline' : 'Go online'}</button></div>
          )}
          {online && geoError && <p className="card text-sm text-red-700">Location is blocked. Allow it so customers can track you and nearby orders reach you.</p>}
          {jobs.filter((j) => j.status !== 'completed').map((j) => (
            <article key={j.id} className="card space-y-1 text-sm">
              <p className="flex justify-between font-bold"><span>{j.code}</span><span className="text-crust">{STATUS[j.order_status]}</span></p>
              <p>{j.items}</p><p className="font-medium">📍 {j.address_text}</p>
              <p>{j.customer}{j.phone && <> · <a className="text-crust" href={`tel:${j.phone}`}>{j.phone}</a></>} · ETA {when(j.eta)}</p>
              <p className="font-bold">{j.payment_method === 'cod' ? `Collect ${rs(j.total_paise)} in cash` : 'Already paid online'}</p>
              {j.instructions && <p>Note: {j.instructions}</p>}
              {j.status === 'offered' ? (
                <div className="flex gap-2 pt-2"><button className="btn" onClick={() => post(`/${j.id}/respond`, { accept: true }, 'Accepted')}>Accept</button><button className="btn-alt" onClick={() => post(`/${j.id}/respond`, { accept: false }, 'Rejected')}>Reject</button></div>
              ) : (
                <div className="space-y-2 pt-2">
                  <div className="flex flex-wrap gap-2"><a className="btn-alt" target="_blank" rel="noreferrer" href={mapsLink(shop.lat, shop.lng)}>Navigate to bakery</a><a className="btn-alt" target="_blank" rel="noreferrer" href={mapsLink(j.lat, j.lng, j.address_text)}>Navigate to customer</a></div>
                  {j.order_status === 'ready' && <button className="btn" onClick={() => post(`/${j.id}/pickup`, {}, 'Out for delivery')}>Picked up, start delivery</button>}
                  {j.order_status === 'out_for_delivery' && <Form className="flex items-end gap-2" submit="Complete" onSubmit={(v) => post(`/${j.id}/deliver`, v, 'Delivered')}><Input label="Customer’s OTP" name="otp" inputMode="numeric" pattern="\d{4}" /></Form>}
                </div>
              )}
            </article>
          ))}
          {!jobs.some((j) => j.status !== 'completed') && <Empty>No deliveries waiting.</Empty>}
          <h2 className="font-bold">Completed</h2>
          <Table head={['Order', 'Address', 'Amount']} rows={jobs.filter((j) => j.status === 'completed').map((j) => [j.code, j.address_text, rs(j.total_paise)])} />
          <Notifications />
        </div>
      )}</Loading>
    </Page>
  );
}
