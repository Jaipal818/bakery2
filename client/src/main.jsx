import { Component, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { App, Link, useApi, useStore } from './lib.jsx';
import { Empty, Footer, Header, Page, Spinner } from './ui.jsx';
import { Home, Menu, Product } from './pages/shop.jsx';
import { Cake, Cart } from './pages/checkout.jsx';
import { Account, Forgot, Login, Order, Register, Reset } from './pages/account.jsx';
import { Delivery, Manage } from './pages/staff.jsx';
import { Info, QrMenu } from './pages/info.jsx';

const ROLES = ['customer', 'owner', 'admin', 'delivery'];

function Guard({ user, role, children }) {
  if (user === undefined) return <Spinner />;
  if (user?.role !== role) return <Page narrow><Empty>{user ? 'Your account does not have access to this page. ' : 'Please sign in to continue. '}<Link to={`/login/${role}`} className="font-bold text-crust">Sign in as {role}</Link></Empty></Page>;
  return children;
}

function route(path, search, user) {
  const [, a = '', b] = path.split('/');
  if (!a) return <Home />;
  if (a === 'menu') return <Menu search={search} />;
  if (a === 'product') return <Product key={b} id={b} />;
  if (a === 'cart') return <Cart />;
  if (a === 'cake') return <Cake />;
  if (a === 'login' && ROLES.includes(b)) return <Login key={b} role={b} search={search} />;
  if (a === 'register' && ROLES.includes(b)) return <Register key={b} role={b} />;
  if (a === 'forgot') return <Forgot />;
  if (a === 'reset') return <Reset />;
  if (a === 'account') return <Guard user={user} role="customer"><Account tab={b} /></Guard>;
  if (a === 'order') return <Guard user={user} role="customer"><Order key={b} id={b} /></Guard>;
  if (a === 'owner' || a === 'admin') return <Guard user={user} role={a}><Manage role={a} tab={b} /></Guard>;
  if (a === 'delivery') return <Guard user={user} role="delivery"><Delivery /></Guard>;
  if (a === 'qr') return <QrMenu />;
  if (['about', 'contact', 'location', 'hours', 'support', 'privacy', 'terms', 'refunds'].includes(a)) return <Info page={a} />;
  return <Page><Empty>Page not found. <Link to="/" className="text-crust">Go home</Link></Empty></Page>;
}

class Boundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <Page narrow><Empty>Something went wrong on this page. <button className="btn mt-2" onClick={() => location.reload()}>Reload</button></Empty></Page> : this.props.children; }
}

function Root() {
  const store = useStore();
  const saved = useApi(store.user?.role === 'customer' ? '/saved' : null);
  const [url, setUrl] = useState(location.pathname + location.search);
  useEffect(() => { const on = () => setUrl(location.pathname + location.search); addEventListener('popstate', on); return () => removeEventListener('popstate', on); }, []);
  const [path, search = ''] = url.split('?');
  const t = store.toast;
  return (
    <App.Provider value={{ ...store, saved }}>
      <Header />
      <Boundary key={path}><div className="min-h-[60vh]">{route(path, search, store.user)}</div></Boundary>
      <Footer />
      {t && <div role="status" className={`fixed inset-x-4 bottom-4 z-30 mx-auto max-w-md rounded-xl px-4 py-3 text-center text-sm font-semibold text-white shadow-lg ${t.bad ? 'bg-red-700' : 'bg-green-800'}`}>{t.message}</div>}
    </App.Provider>
  );
}

createRoot(document.getElementById('root')).render(<Root />);
