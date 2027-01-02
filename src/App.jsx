import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeftRight, CalendarCheck, HandCoins, LayoutDashboard, LogOut, Menu, NotebookPen, Plus, Repeat, Settings as Gear, Wallet } from 'lucide-react';
import { authClient } from './lib/auth.js';
import { api } from './lib/api.js';
import { addDays, budgetStatus, checkDue, checkSchedule, format, formatDay, today, tontineStatus, urgentInstallments } from './lib/money.js';
import Planned from './pages/Planned.jsx';
import Auth from './pages/Auth.jsx';
import Overview from './pages/Overview.jsx';
import Accounts from './pages/Accounts.jsx';
import Operations from './pages/Operations.jsx';
import Debts from './pages/Debts.jsx';
import Review from './pages/Review.jsx';
import Notes from './pages/Notes.jsx';
import Settings from './pages/Settings.jsx';
import { OperationForm } from './components/forms.jsx';
import Logo from './components/Logo.jsx';
import { TontineMoney } from './components/Tontine.jsx';
import { UserBadge } from './components/Avatar.jsx';
import { flush, queued } from './lib/offline.js';
import { flushNotes } from './lib/noteDrafts.js';
import Art from './components/Art.jsx';
import { Segmented } from './components/ui.jsx';
import BurgerMenu from './components/BurgerMenu.jsx';

const TAGLINES = {
  '/comptes': 'Banques, mobile money, espèces et épargne.',
  '/operations': 'Tout ce qui entre, sort ou se déplace.',
  '/prevu': 'Ce qui revient chaque mois et vos budgets.',
  '/dettes': 'Chaque échéance, jusqu’à la dernière.',
  '/pointage': 'Comparez avec vos soldes réels.',
  '/notes': 'Ce que vous voulez garder sous la main.',
  '/reglages': 'Votre application, à votre goût.',
};

const PAGES = [
  ['/', 'Aperçu', LayoutDashboard, Overview],
  ['/comptes', 'Comptes', Wallet, Accounts],
  ['/operations', 'Opérations', ArrowLeftRight, Operations],
  ['/prevu', 'Prévu', Repeat, Planned],
  ['/dettes', 'Dettes', HandCoins, Debts],
  ['/pointage', 'Pointage', CalendarCheck, Review],
  ['/notes', 'Notes', NotebookPen, Notes],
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

  // L'écran d'attente ne sert qu'au premier chargement : ensuite la session est revérifiée
  // après chaque inscription ou connexion, et démonter le formulaire effacerait ses messages.
  const ready = useRef(false);
  if (!session.isPending) ready.current = true;
  if (!ready.current) return <div className="splash"><Logo /></div>;
  if (!session.data || path === '/reinitialiser') return <Auth path={path} go={go} />;
  return <Shell key={session.data.user.id} user={session.data.user} path={path} go={go} />;
}

function Shell({ user, path, go }) {
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [toast, setToast] = useState('');
  const [adding, setAdding] = useState(null);
  const [menu, setMenu] = useState(false);
  const [receiving, setReceiving] = useState(null); // tontine dont on ramasse la part
  const [waiting, setWaiting] = useState(() => queued(user.id).length);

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

  // Envoie les opérations saisies sans réseau, dès l'ouverture et au retour de la connexion.
  useEffect(() => {
    const count = () => setWaiting(queued(user.id).length);
    const send = () => {
      flushNotes(user.id).then((sent) => sent && load());
      return flush(user.id).then(({ sent, refused }) => {
        count();
        if (sent || refused) setToast(refused ? `${refused} opération(s) refusée(s), ${sent} envoyée(s)` : `${sent} opération(s) envoyée(s)`);
        if (sent) load();
      });
    };
    send();
    addEventListener('online', send);
    addEventListener('gesfi-queue', count);
    return () => {
      removeEventListener('online', send);
      removeEventListener('gesfi-queue', count);
    };
  }, [user.id, load]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!data || !('Notification' in window) || Notification.permission !== 'granted') return;
    const urgent = urgentInstallments(data);
    if (!urgent.length || localStorage.getItem('gesfi-notified') === today()) return;
    try {
      new Notification('GesFi : échéance à régler', { body: `${urgent.length} échéance(s) à suivre.`, icon: '/icon-192.png' });
      localStorage.setItem('gesfi-notified', today());
    } catch {
      // Certains mobiles refusent ce type de notification : le bandeau reste affiché.
    }
  }, [data]);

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
      const message = await write();
      await load();
      done?.();
      setToast(typeof message === 'string' ? message : 'Enregistré');
    },
    addOperation: (preset = {}) => setAdding(preset),
  };
  const [route, title, , Page] = PAGES.find(([p]) => p === path) || PAGES[0];
  const due = checkDue(data.settings, data.wallets, data.checks);
  const debtOf = Object.fromEntries(data.debts.map((d) => [d.id, d]));
  const urgent = urgentInstallments(data);
  const toConfirm = data.recurring.filter((r) => r.next_due <= today());
  const alerts = budgetStatus(data).filter((b) => b.level !== 'ok');
  const tontines = data.wallets
    .filter((w) => w.tontine && !w.archived)
    .map((w) => ({ wallet: w, ...tontineStatus(w, data.operations) }));
  const toPay = tontines.filter((t) => t.nextDue && t.nextDue <= addDays(today(), data.settings.remind_days));
  const toReceive = tontines.filter((t) => t.toReceive);
  const showIn = (display_currency) =>
    api('PUT', '/settings', { ...data.settings, display_currency }).then(load).catch(ctx.fail);

  return (
    <div className="shell">
      <nav className="side" aria-label="Navigation">
        <Logo />
        <button className="side-add" onClick={() => ctx.addOperation()}><Plus size={18} />Nouvelle opération</button>
        {[['Mon argent', PAGES.slice(0, 3)], ['À suivre', PAGES.slice(3, 7)], ['Préférences', PAGES.slice(7)]].map(([group, pages]) => (
          <div className="side-group" key={group}>
            <p>{group}</p>
            {pages.map(([p, label, Icon]) => (
              <button key={p} className="side-link" aria-current={route === p ? 'page' : undefined} onClick={() => go(p)} data-due={p === '/pointage' && due}><Icon size={19} />{label}</button>
            ))}
          </div>
        ))}
        <div className="side-user">
          <UserBadge user={user} />
          <div>
            <strong>{user.name}</strong>
            <small>{user.email}</small>
          </div>
          <button className="icon-btn logout" aria-label="Se déconnecter" title="Se déconnecter" onClick={() => authClient.signOut().then(() => go('/'))}><LogOut size={18} /></button>
        </div>
      </nav>

      <main className="page">
        <div className="page-head-links">
          <Logo />
          <button className="icon-btn" onClick={() => setMenu(true)} aria-label="Menu" aria-haspopup="dialog"><Menu size={24} /></button>
        </div>
        <header key={`head-${route}`} className={`page-head ${TAGLINES[route] ? 'banner' : ''}`}>
          <div>
            <h1>{title}</h1>
            {TAGLINES[route] && <p>{TAGLINES[route]}</p>}
          </div>
          {TAGLINES[route] && <Art page={route} />}
        </header>
        {waiting > 0 && <p className="notice" role="status">{waiting} opération(s) en attente d’envoi : elles partiront au retour du réseau.</p>}
        {due && route !== '/pointage' && (
          <button className="callout" onClick={() => go('/pointage')}>
            <strong>Pointage à faire</strong>
            <span>Prévu le {formatDay(checkSchedule(data.settings).last, { weekday: 'long', day: 'numeric', month: 'long' })}. Vérifiez le solde réel de vos comptes.</span>
          </button>
        )}
        {urgent.length > 0 && route !== '/dettes' && (
          <button className="callout" onClick={() => go('/dettes')}>
            <strong>{urgent.length > 1 ? `${urgent.length} échéances à suivre` : 'Échéance à suivre'}</strong>
            {urgent.slice(0, 3).map((i) => (
              <span key={i.id}>{debtOf[i.debt_id].direction === 'owed' ? 'On vous doit, ' : ''}{debtOf[i.debt_id].label} : {format(i.amount, debtOf[i.debt_id].currency)}, {i.due_date < today() ? 'en retard depuis le' : 'le'} {formatDay(i.due_date, { day: 'numeric', month: 'long' })}</span>
            ))}
          </button>
        )}
        {(toPay.length > 0 || toReceive.length > 0) && route !== '/comptes' && (
          <button className="callout" onClick={() => go('/comptes')}>
            <strong>Tontine</strong>
            {toPay.map((t) => (
              <span key={t.wallet.id}>{t.wallet.name} : {format(t.nextAmount, t.wallet.currency)} à payer {t.nextDue < today() ? 'depuis le' : 'le'} {formatDay(t.nextDue, { day: 'numeric', month: 'long' })}</span>
            ))}
            {toReceive.map((t) => (
              <span key={`r${t.wallet.id}`}>{t.wallet.name} : c’est à votre tour, {format(t.total, t.wallet.currency)} à recevoir</span>
            ))}
          </button>
        )}
        {toReceive.map((t) => (
          <button key={t.wallet.id} type="button" className="btn btn-primary wide-action" onClick={() => setReceiving(t.wallet)}>
            J’ai reçu ma part : {t.wallet.name}
          </button>
        ))}
        {toConfirm.length > 0 && route === '/' && (
          <button className="callout" onClick={() => go('/prevu')}>
            <strong>À valider : {toConfirm.length} opération{toConfirm.length > 1 ? 's' : ''} prévue{toConfirm.length > 1 ? 's' : ''}</strong>
            <span>{toConfirm.slice(0, 3).map((r) => r.label || r.category || 'Virement').join(', ')}</span>
          </button>
        )}
        {alerts.length > 0 && route === '/' && (
          <button className="callout" onClick={() => go('/prevu')}>
            <strong>Budgets à surveiller</strong>
            {alerts.slice(0, 3).map((b) => (
              <span key={b.category}>{b.category} : {format(b.spent, b.currency)} sur {format(b.amount, b.currency)}{b.level === 'over' ? ' (dépassé)' : ''}</span>
            ))}
          </button>
        )}
        {['/', '/comptes', '/dettes', '/operations', '/prevu'].includes(route) && (
          <div className="currency">
            <span>Voir en</span>
            <Segmented label="Devise d’affichage" value={data.settings.display_currency} onChange={showIn} options={[['EUR', 'Euro'], ['XOF', 'FCFA'], ['USD', 'Dollar']]} />
          </div>
        )}
        <Page key={route === '/reglages' ? data.settings.display_currency : route} ctx={ctx} />
      </main>

      <nav className="tabs" aria-label="Navigation">
        {[PAGES[0], PAGES[1], null, PAGES[4], PAGES[5]].map((item) => {
          if (!item)
            return <button key="add" className="fab" onClick={() => ctx.addOperation()} aria-label="Nouvelle opération"><Plus size={26} /></button>;
          const [p, label, Icon] = item;
          return <button key={p} aria-current={path === p ? 'page' : undefined} onClick={() => go(p)} data-due={p === '/pointage' && due}><Icon size={21} />{label}</button>;
        })}
      </nav>

      {menu && (
        <BurgerMenu onClose={() => setMenu(false)}>
          {(close) => (
            <>
              <div className="side-user menu-user">
                <UserBadge user={user} />
                <div><strong>{user.name}</strong><small>{user.email}</small></div>
              </div>
              {PAGES.map(([p, label, Icon]) => (
                <button key={p} className="side-link" aria-current={route === p ? 'page' : undefined} onClick={() => { close(); go(p); }} data-due={p === '/pointage' && due}><Icon size={19} />{label}</button>
              ))}
              <button className="side-link logout" onClick={() => authClient.signOut().then(() => go('/'))}><LogOut size={19} />Se déconnecter</button>
            </>
          )}
        </BurgerMenu>
      )}

      {receiving && <TontineMoney wallet={receiving} mode="receive" ctx={ctx} onClose={() => setReceiving(null)} />}
      {adding && <OperationForm preset={adding} ctx={ctx} onClose={() => setAdding(null)} />}
      <div className="toast" role="status" data-show={!!toast}>{toast}</div>
    </div>
  );
}
