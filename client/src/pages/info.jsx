import { useApp } from '../lib.jsx';
import { Loading, Page, QR } from '../ui.jsx';
import { Support } from './account.jsx';

const TEXT = {
  privacy: ['Privacy Policy', [
    ['What we collect', 'Your name, email, phone number, delivery addresses, birthday if you give it, order history, reviews and any images you upload for custom cakes. Delivery staff share their location while on duty.'],
    ['How we use it', 'To take, prepare and deliver your orders, process payments, send order updates, run loyalty rewards and answer support requests.'],
    ['Who receives it', 'Our hosting and database provider (Supabase), the payment gateway (Razorpay), map services (Google Maps), and email or WhatsApp providers for messages. The assigned delivery person sees your name, phone and address. We do not sell your data.'],
    ['Your choices', 'You can edit your profile and addresses, turn off WhatsApp updates, and ask us to delete your account.']]],
  terms: ['Terms and Conditions', [
    ['Orders', 'An order is confirmed when the bakery accepts it. Prices and availability may change before you order.'],
    ['Delivery', 'Delivery times are estimates. Please be available and share the OTP only after receiving your order.'],
    ['Offers', 'Coupons and loyalty points have no cash value, may carry conditions and can be withdrawn.'],
    ['Allergens', 'Our kitchen handles milk, eggs, wheat, nuts and soy. Eggless items are made in the same kitchen.']]],
  refunds: ['Refund and Cancellation Policy', [
    ['Cancellation', 'You can cancel from your order page until preparation starts. Custom cakes follow the same rule.'],
    ['Refunds', 'Payments for cancelled orders are returned to the original payment method, usually within 5 to 7 working days.'],
    ['Problems', 'If an item is wrong or damaged, raise a complaint within 2 hours of delivery with your order ID.']]],
};

export function Info({ page }) {
  const { shop } = useApp();
  if (TEXT[page]) return <Page title={TEXT[page][0]} narrow>{TEXT[page][1].map(([h, t]) => <section key={h} className="card mb-3"><h2 className="font-bold">{h}</h2><p>{t}</p></section>)}</Page>;
  if (page === 'support') return <Page title="Customer Support"><Support /></Page>;
  return (
    <Loading q={shop}>{({ shop: s, categories }) => (
      <>
        {page === 'about' && <Page title="About Us" narrow><p className="card">SHIVAM BAKERY serves hot tiffins in the morning, fast food through the afternoon, and fresh cakes and snacks every evening. We also make custom cakes for birthdays, anniversaries and celebrations.</p></Page>}
        {page === 'contact' && <Page title="Contact Us" narrow><div className="card space-y-1"><p>{s.address}</p><p>Phone: <a href={`tel:${s.phone}`}>{s.phone}</a></p><p>Email: <a href={`mailto:${s.email}`}>{s.email}</a></p><a className="btn !bg-green-700" href={`https://wa.me/${s.whatsapp}`}>WhatsApp us</a></div></Page>}
        {page === 'location' && <Page title="Location" narrow><p className="mb-2">{s.address}</p><iframe title="Bakery location" className="h-80 w-full rounded-2xl border-0" src={`https://maps.google.com/maps?q=${s.lat},${s.lng}&z=15&output=embed`} /><a className="btn mt-3" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${s.lat},${s.lng}`}>Get directions</a></Page>}
        {page === 'hours' && <Page title="Opening Hours" narrow><div className="card"><p className="font-bold">Every day, {s.opens} to {s.closes}</p><ul className="mt-2 space-y-1">{categories.map((c) => <li key={c.id} className="flex justify-between"><span>{c.name}</span><span>{c.slot_start} to {c.slot_end}</span></li>)}</ul></div></Page>}
      </>
    )}</Loading>
  );
}

export function QrMenu() {
  const url = `${location.origin}/menu`;
  return (
    <Page narrow>
      <div className="card text-center">
        <h1 className="text-3xl font-bold">SHIVAM BAKERY</h1>
        <p className="mb-3">Scan to see the menu and order</p>
        <div className="flex justify-center" id="qr"><QR value={url} size={280} /></div>
        <p className="text-sm break-all">{url}</p>
        <div className="mt-3 flex justify-center gap-2 no-print">
          <button className="btn" onClick={() => print()}>Print</button>
          <button className="btn-alt" onClick={() => { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([document.querySelector('#qr svg').outerHTML], { type: 'image/svg+xml' })), download: 'shivam-bakery-qr.svg' }); a.click(); }}>Download</button>
        </div>
      </div>
    </Page>
  );
}
