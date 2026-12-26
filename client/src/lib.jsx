import { createContext, useCallback, useContext, useEffect, useState } from 'react';

export const rs = (paise) => `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0 })}`;
export const when = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');
export const STATUS = { placed: 'Order Placed', accepted: 'Order Accepted', preparing: 'Preparing', ready: 'Ready for Pickup', out_for_delivery: 'Out for Delivery', delivered: 'Delivered', cancelled: 'Cancelled' };

export const load = (key, fallback, store = 'localStorage') => { try { return JSON.parse(window[store].getItem(key)) ?? fallback; } catch { return fallback; } };
export const save = (key, value, store = 'localStorage') => { try { value == null ? window[store].removeItem(key) : window[store].setItem(key, JSON.stringify(value)); } catch { /* storage blocked */ } };

// ---- session: "remember me" keeps it in localStorage, otherwise it ends with the tab ----
let session = load('sb_session', null) || load('sb_session', null, 'sessionStorage');
let remember = Boolean(load('sb_session', null));
let onSignOut = () => {};
export function setSession(s, keep = remember) {
  session = s; remember = keep;
  save('sb_session', null); save('sb_session', null, 'sessionStorage');
  if (s) save('sb_session', { access_token: s.access_token, refresh_token: s.refresh_token }, keep ? 'localStorage' : 'sessionStorage');
}
let refreshing;
export async function api(path, { body, method = body ? 'POST' : 'GET' } = {}, retry = true) {
  const res = await fetch('/api' + path, { method, headers: { 'Content-Type': 'application/json', ...(session && { Authorization: `Bearer ${session.access_token}` }) }, body: body && JSON.stringify(body) })
    .catch(() => { throw new Error('No connection. Check your internet and try again.'); });
  if (res.status === 401 && retry && session && !path.startsWith('/auth/login')) {
    refreshing ||= api('/auth/refresh', { body: { refresh_token: session.refresh_token } }, false)
      .then((s) => setSession(s)).catch(() => { setSession(null); onSignOut(); }).finally(() => (refreshing = null));
    await refreshing;
    if (session) return api(path, { body, method }, false);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

/** Load data from the API, optionally refreshing every few seconds. */
export function useApi(path, every) {
  const [state, setState] = useState({ path: null, data: null, error: null });
  const reload = useCallback(() => (path ? api(path).then((data) => setState({ path, data, error: null }), (e) => setState((s) => ({ path, data: s.path === path ? s.data : null, error: e.message }))) : null), [path]);
  useEffect(() => {
    reload();
    if (!every) return;
    const t = setInterval(reload, every);
    return () => clearInterval(t);
  }, [reload, every]);
  const current = state.path === path;
  return { data: current ? state.data : null, error: current ? state.error : null, reload };
}

// ---- tiny router ----
export const go = (to) => { history.pushState(null, '', to); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); };
export const Link = ({ to, ...p }) => <a href={to} {...p} onClick={(e) => { if (e.ctrlKey || e.metaKey) return; e.preventDefault(); p.onClick?.(); go(to); }} />;

// ---- app state ----
export const App = createContext(null);
export const useApp = () => useContext(App);

export function useStore() {
  const [user, setUser] = useState(undefined); // undefined = still checking
  const [cart, setCart] = useState(() => load('sb_cart', {}));
  const [toast, setToast] = useState(null);
  const shop = useApi('/home', 60000);
  const say = useCallback((message, bad) => setToast({ message, bad, at: Date.now() }), []);
  const refreshUser = useCallback(() => (session ? api('/auth/me').then(setUser, () => setUser(null)) : setUser(null)), []);
  useEffect(() => { onSignOut = () => setUser(null); refreshUser(); const t = setInterval(() => session && refreshUser(), 30000); return () => clearInterval(t); }, [refreshUser]);
  useEffect(() => save('sb_cart', cart), [cart]);
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 4000); return () => clearTimeout(t); }, [toast]);
  const setQty = (id, qty) => setCart((c) => { const n = { ...c, [id]: Math.min(50, qty) }; if (qty <= 0) delete n[id]; return n; });
  const logout = async () => { await api('/auth/logout', { body: {} }).catch(() => {}); setSession(null); setUser(null); go('/'); };
  /** run an action and show its result or error */
  const act = async (fn, success) => { try { const r = await fn(); if (success) say(success); return r ?? true; } catch (e) { say(e.message, true); return false; } };
  return { user, setUser, refreshUser, logout, cart, setCart, setQty, shop, toast, say, act };
}
