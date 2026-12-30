import { useCallback, useEffect, useState } from 'react';
import { ArrowLeftRight, CalendarCheck, HandCoins, LayoutDashboard, Plus, Settings as Gear, Wallet } from 'lucide-react';
import { authClient } from './lib/auth.js';
import { api } from './lib/api.js';
import Auth from './pages/Auth.jsx';
import Overview from './pages/Overview.jsx';
import Accounts from './pages/Accounts.jsx';
import Operations from './pages/Operations.jsx';
import Debts from './pages/Debts.jsx';
import Review from './pages/Review.jsx';
import Settings from './pages/Settings.jsx';
import { OperationForm } from './components/forms.jsx';
import Logo from './components/Logo.jsx';

const PAGES = [
  ['/', 'Aperçu', LayoutDashboard, Overview],
  ['/comptes', 'Comptes', Wallet, Accounts],
  ['/operations', 'Opérations', ArrowLeftRight, Operations],
  ['/dettes', 'Dettes', HandCoins, Debts],
  ['/pointage', 'Pointage', CalendarCheck, Review],
  ['/reglages', 'Réglages', Gear, Settings],
];

export default function App() {
  const [path, setPath] = useState(location.pathname);
  const session = authClient.useSession();

  const go = useCallback((to) => {
    history.pushState(null, '', to);
    setPath(to);
    scrollTo(0, 0);
  }, []);
  useEffect(() => {
    const back = () => setPath(location.pathname);
    addEventListener('popstate', back);
    return () => removeEventListener('popstate', back);
  }, []);

  if (session.isPending) return <div className="splash"><Logo /></div>;
  if (!session.data || path === '/reinitialiser') return <Auth path={path} go={go} />;
  return <Shell key={session.data.user.id} user={session.data.user} path={path} go={go} />;
}

function Shell({ user, path, go }) {
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [toast, setToast] = useState('');
  const [adding, setAdding] = useState(null);

  const load = useCallback(async () => {
    try {
      setData(await api('GET', '/data'));
      setLoadError('');
    } catch (err) {
      if (err.status === 401) await authClient.signOut();
      else setLoadError(err.message);
    }
  }, []);

  // Recharge au retour sur l'application : téléphone et ordinateur restent alignés.
  useEffect(() => {
    load();
    const refresh = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [load]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  if (!data)
    return (
      <div className="splash">
        <div>
          {loadError || 'Chargement…'}
          {loadError && <p><button className="btn btn-primary" onClick={load}>Réessayer</button></p>}
        </div>
      </div>
    );

  const ctx = {
    data,
    user,
    go,
    reload: load,
    notify: setToast,
    fail: (err) => setToast(err.message),
    /** Écrit, recharge puis ferme. L'erreur remonte au formulaire appelant. */
    act: async (write, done) => {
      await write();
      await load();
      done?.();
      setToast('Enregistré');
    },
    addOperation: (preset = {}) => setAdding(preset),
  };
  const [, title, , Page] = PAGES.find(([p]) => p === path) || PAGES[0];

  return (
    <div className="shell">
      <nav className="side" aria-label="Navigation">
        <Logo />
        {PAGES.map(([p, label, Icon]) => (
          <button key={p} aria-current={path === p ? 'page' : undefined} onClick={() => go(p)}><Icon size={19} />{label}</button>
        ))}
        <button className="btn btn-primary" onClick={() => ctx.addOperation()}><Plus size={18} />Nouvelle opération</button>
      </nav>

      <main className="page">
        <header className="page-head">
          <h1>{title}</h1>
          <div className="page-head-links">
            <button className="icon-btn" onClick={() => go('/operations')} aria-label="Opérations"><ArrowLeftRight size={20} /></button>
            <button className="icon-btn" onClick={() => go('/reglages')} aria-label="Réglages"><Gear size={20} /></button>
          </div>
        </header>
        <Page ctx={ctx} />
      </main>

      <nav className="tabs" aria-label="Navigation">
        {[PAGES[0], PAGES[1], null, PAGES[3], PAGES[4]].map((item) => {
          if (!item)
            return <button key="add" className="fab" onClick={() => ctx.addOperation()} aria-label="Nouvelle opération"><Plus size={26} /></button>;
          const [p, label, Icon] = item;
          return <button key={p} aria-current={path === p ? 'page' : undefined} onClick={() => go(p)}><Icon size={21} />{label}</button>;
        })}
      </nav>

      {adding && <OperationForm preset={adding} ctx={ctx} onClose={() => setAdding(null)} />}
      <div className="toast" role="status" data-show={!!toast}>{toast}</div>
    </div>
  );
}
