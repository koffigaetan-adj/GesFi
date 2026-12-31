import { useState } from 'react';
import QRCode from 'qrcode';
import { api } from '../lib/api.js';
import { authClient, must } from '../lib/auth.js';
import { applyTheme, getTheme } from '../lib/theme.js';
import { checkSchedule, download, formatDay, CURRENCIES } from '../lib/money.js';
import ReportSheet from '../components/ReportSheet.jsx';
import ManageWallets from '../components/ManageWallets.jsx';
import ProfileSettings from '../components/ProfileSettings.jsx';
import DayPicker from '../components/DayPicker.jsx';
import AppSettings from '../components/AppSettings.jsx';
import RestoreSheet, { saveBackup } from '../components/RestoreSheet.jsx';
import { Alert, Amount, Field, Form, Input, Segmented, Select, Sheet, PasswordField } from '../components/ui.jsx';

export default function Settings({ ctx }) {
  const { settings } = ctx.data;
  const [rate, setRate] = useState(String(settings.xof_per_eur).replace('.', ','));
  const [usd, setUsd] = useState(String(settings.usd_per_eur).replace('.', ','));
  const [currency, setCurrency] = useState(settings.display_currency);
  const [theme, setTheme] = useState(getTheme);
  const [frequency, setFrequency] = useState(settings.check_frequency);
  const [day, setDay] = useState(String(settings.check_day));
  const [remind, setRemind] = useState(String(settings.remind_days));
  const [byEmail, setByEmail] = useState(!!settings.email_reminders);
  const canNotify = 'Notification' in window;
  const [permission, setPermission] = useState(() => (canNotify ? Notification.permission : 'denied'));
  const next = checkSchedule({ check_frequency: frequency, check_day: Number(day) })?.next;
  // Passer d'un rythme à l'autre propose un jour valable.
  const changeFrequency = (value) => { setFrequency(value); setDay(value === 'weekly' ? '7' : '1'); };
  const saveReminder = () =>
    ctx.act(() => api('PUT', '/settings', { ...settings, check_frequency: frequency, check_day: Number(day), remind_days: Number(remind), email_reminders: byEmail }));
  const [dialog, setDialog] = useState(null);
  const twoFactor = !!ctx.user.twoFactorEnabled;

  const save = () =>
    ctx.act(async () => {
      const xof_per_eur = Math.round(Number(rate.replace(',', '.')) * 1000) / 1000;
      const usd_per_eur = Math.round(Number(usd.replace(',', '.')) * 10000) / 10000;
      if (!(xof_per_eur > 0) || !(usd_per_eur > 0)) throw new Error('Taux invalide.');
      await api('PUT', '/settings', { ...settings, xof_per_eur, usd_per_eur, display_currency: currency });
    });

  return (
    <>
      <ProfileSettings ctx={ctx} />

      <section className="card">
        <h2>Affichage</h2>
        <div className="field"><span>Thème</span>
          <Segmented label="Thème" value={theme} onChange={(t) => { setTheme(t); applyTheme(t); }} options={[['auto', 'Auto'], ['light', 'Clair'], ['dark', 'Sombre']]} />
        </div>
        <Form onSubmit={save} submit="Enregistrer">
          <Field label="Devise des totaux"><Select value={currency} onChange={setCurrency} options={CURRENCIES} /></Field>
          <Field label="1 € en francs CFA" hint="Parité fixe : 655,957. À modifier seulement pour appliquer un autre taux."><Amount value={rate} onChange={setRate} decimals={3} /></Field>
          <Field label="1 € en dollars américains" hint="Ce cours change souvent : mettez-le à jour de temps en temps."><Amount value={usd} onChange={setUsd} decimals={4} /></Field>
        </Form>
        <a className="link" href="https://www.google.com/search?q=1+euro+en+franc+CFA" target="_blank" rel="noreferrer">Vérifier le taux sur Google</a>
      </section>

      <section className="card">
        <h2>Rappels</h2>
        <Form onSubmit={saveReminder} submit="Enregistrer les rappels">
          <Field label="Avant une échéance de dette">
            <Select value={remind} onChange={setRemind} options={[['0', 'Le jour même'], ['1', 'La veille'], ['3', '3 jours avant'], ['7', 'Une semaine avant']]} />
          </Field>
          <span className="subtitle">Pointage</span>
          <Segmented label="Rythme" value={frequency} onChange={changeFrequency} options={[['weekly', 'Chaque semaine'], ['monthly', 'Chaque mois'], ['off', 'Aucun']]} />
          {frequency !== 'off' && (
            <div className="field">
              <span>{frequency === 'weekly' ? 'Quel jour ?' : 'Quel jour du mois ?'}</span>
              <DayPicker key={frequency} frequency={frequency} value={Number(day)} onChange={(d) => setDay(String(d))} />
              {frequency === 'monthly' && <small>Dans un mois plus court, ce sera le dernier jour.</small>}
            </div>
          )}
          <label className="check">
            <input type="checkbox" checked={byEmail} onChange={(e) => setByEmail(e.target.checked)} />
            Recevoir aussi les rappels par e-mail (un message par jour au plus)
          </label>
          {canNotify && permission === 'default' && (
            <button type="button" className="btn btn-quiet" onClick={() => Notification.requestPermission().then(setPermission)}>Activer les notifications sur cet appareil</button>
          )}
          {permission === 'granted' && <p className="hint">Notifications activées : elles arrivent quand l’application est ouverte.</p>}
          <p className="hint">{next ? `Prochain rappel : ${formatDay(next, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}. Il s’affiche dans l’application.` : 'Aucun rappel ne sera affiché.'}</p>
        </Form>
      </section>

      <section className="card">
        <h2>Sécurité</h2>
        <p className="hint">{ctx.user.email}</p>
        <div className="stack">
          <button className="btn btn-quiet" onClick={() => setDialog('2fa')}>Double authentification : {twoFactor ? 'activée' : 'désactivée'}</button>
          <button className="btn btn-quiet" onClick={() => setDialog('password')}>Changer le mot de passe</button>
          <button className="btn btn-quiet" onClick={() => must(authClient.revokeOtherSessions()).then(() => ctx.notify('Autres appareils déconnectés')).catch(ctx.fail)}>Déconnecter mes autres appareils</button>
          <button className="btn btn-quiet-danger" onClick={() => authClient.signOut().then(() => ctx.go('/'))}>Se déconnecter</button>
        </div>
      </section>

      <ManageWallets ctx={ctx} />

      <AppSettings />

      <section className="card">
        <h2>Mes données</h2>
        <div className="stack">
          <button className="btn btn-quiet" onClick={() => setDialog('report')}>Télécharger un bilan (PDF ou Excel)</button>
          <button className="btn btn-quiet" onClick={() => saveBackup(ctx.data)}>Sauvegarder mes données</button>
          <button className="btn btn-quiet" onClick={() => setDialog('restore')}>Restaurer une sauvegarde</button>
          <button className="btn btn-quiet-danger" onClick={() => setDialog('wipe-alert')}>Effacer toutes mes données</button>
          <button className="btn btn-quiet-danger" onClick={() => setDialog('delete-alert')}>Supprimer mon compte</button>
        </div>
      </section>

      {dialog === 'restore' && <RestoreSheet ctx={ctx} onClose={() => setDialog(null)} />}
      {dialog === '2fa' && <TwoFactor enabled={twoFactor} ctx={ctx} onClose={() => setDialog(null)} />}
      {dialog === 'password' && <Password ctx={ctx} onClose={() => setDialog(null)} />}
      {dialog === 'report' && <ReportSheet ctx={ctx} onClose={() => setDialog(null)} />}
      {(dialog === 'wipe-alert' || dialog === 'delete-alert') && (
        <Alert
          title={dialog === 'wipe-alert' ? 'Effacer toutes vos données ?' : 'Supprimer votre compte ?'}
          action="Continuer"
          onClose={() => setDialog((d) => (d?.endsWith('-alert') ? null : d))}
          onConfirm={() => setDialog(dialog === 'wipe-alert' ? 'wipe' : 'delete')}
        >
          <p>{dialog === 'wipe-alert' ? 'Comptes, opérations, dettes, budgets, pointages et notes seront supprimés.' : 'Votre compte et toutes vos données seront supprimés.'}</p>
          <p>C’est définitif. Faites d’abord une sauvegarde si vous voulez pouvoir revenir en arrière.</p>
        </Alert>
      )}
      {dialog === 'wipe' && <Wipe ctx={ctx} onClose={() => setDialog(null)} />}
      {dialog === 'delete' && <DeleteAccount ctx={ctx} onClose={() => setDialog(null)} />}
    </>
  );
}

function TwoFactor({ enabled, ctx, onClose }) {
  const [password, setPassword] = useState('');
  const [setup, setSetup] = useState(null);
  const [code, setCode] = useState('');
  // Figé à l'ouverture : la session change pendant la configuration.
  const [wasEnabled] = useState(enabled);
  const passwordField = (
    <PasswordField label="Votre mot de passe" value={password} onChange={setPassword} autoComplete="current-password" required />
  );

  const start = async () => {
    const data = await must(authClient.twoFactor.enable({ password }));
    setSetup({ ...data, qr: await QRCode.toDataURL(data.totpURI, { margin: 1, width: 220 }) });
  };
  const verify = async () => {
    await must(authClient.twoFactor.verifyTotp({ code: code.replace(/\s/g, '') }));
    ctx.notify('Double authentification activée');
    onClose();
  };
  const disable = async () => {
    await must(authClient.twoFactor.disable({ password }));
    ctx.notify('Double authentification désactivée');
    onClose();
  };

  return (
    <Sheet title="Double authentification" onClose={onClose}>
      {wasEnabled ? (
        <Form onSubmit={disable} submit="Désactiver" danger>{passwordField}</Form>
      ) : !setup ? (
        <Form onSubmit={start} submit="Continuer">
          <p>En plus du mot de passe, un code à 6 chiffres sera demandé. Il faut une application comme Google Authenticator, Microsoft Authenticator ou 2FAS.</p>
          {passwordField}
        </Form>
      ) : (
        <Form onSubmit={verify} submit="Activer">
          <p>1. Scannez ce code avec votre application.</p>
          <img className="qr" src={setup.qr} alt="QR code de configuration" />
          <p className="hint">Sur ce téléphone ? <a href={setup.totpURI}>Ouvrir dans l’application</a></p>
          <p>2. Notez ces codes de secours en lieu sûr : ils ne seront plus affichés. Chacun sert une fois.</p>
          <pre className="codes">{setup.backupCodes.join('\n')}</pre>
          <button type="button" className="btn btn-quiet" onClick={() => download('gesfi-codes-de-secours.txt', setup.backupCodes.join('\n'), 'text/plain')}>Télécharger les codes</button>
          <Field label="3. Saisissez le code affiché par l’application">
            <Input className="num" value={code} onChange={setCode} inputMode="numeric" autoComplete="one-time-code" required />
          </Field>
        </Form>
      )}
    </Sheet>
  );
}

function Password({ ctx, onClose }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const change = async () => {
    await must(authClient.changePassword({ currentPassword: current, newPassword: next, revokeOtherSessions: true }));
    ctx.notify('Mot de passe modifié');
    onClose();
  };
  return (
    <Sheet title="Changer le mot de passe" onClose={onClose}>
      <Form onSubmit={change} submit="Modifier">
        <PasswordField label="Mot de passe actuel" value={current} onChange={setCurrent} autoComplete="current-password" required />
        <PasswordField label="Nouveau mot de passe" hint="10 caractères minimum" value={next} onChange={setNext} autoComplete="new-password" minLength={10} required />
      </Form>
    </Sheet>
  );
}

function Wipe({ ctx, onClose }) {
  const [word, setWord] = useState('');
  const wipe = () => ctx.act(() => api('POST', '/wipe', { confirm: word.trim().toUpperCase() }), onClose);
  return (
    <Sheet title="Effacer toutes mes données" onClose={onClose}>
      <Form onSubmit={wipe} submit="Tout effacer" danger>
        <p>Comptes, opérations, dettes et pointages seront supprimés définitivement. Votre connexion reste.</p>
        <Field label="Tapez EFFACER pour confirmer"><Input value={word} onChange={setWord} required pattern="[Ee][Ff][Ff][Aa][Cc][Ee][Rr]" autoComplete="off" /></Field>
      </Form>
    </Sheet>
  );
}

function DeleteAccount({ ctx, onClose }) {
  const [password, setPassword] = useState('');
  const remove = async () => {
    await must(authClient.deleteUser({ password }));
    location.assign('/');
  };
  return (
    <Sheet title="Supprimer mon compte" onClose={onClose}>
      <Form onSubmit={remove} submit="Supprimer définitivement" danger>
        <p>Votre compte et toutes vos données seront supprimés. C’est irréversible.</p>
        <PasswordField label="Votre mot de passe" value={password} onChange={setPassword} autoComplete="current-password" required />
      </Form>
    </Sheet>
  );
}
