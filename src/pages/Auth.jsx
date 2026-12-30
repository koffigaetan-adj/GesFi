import { useState } from 'react';
import { authClient, must } from '../lib/auth.js';
import { Field, Form, Input } from '../components/ui.jsx';
import Logo from '../components/Logo.jsx';

export default function Auth({ path, go }) {
  const token = new URLSearchParams(location.search).get('token');
  const [mode, setMode] = useState(path === '/reinitialiser' ? 'reset' : path === '/2fa' ? 'code' : 'login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [code, setCode] = useState('');
  const [backup, setBackup] = useState(false);
  const [trust, setTrust] = useState(false);
  const [sent, setSent] = useState('');

  const switchTo = (next) => { setMode(next); setSent(''); setPassword(''); setConfirm(''); setCode(''); };
  const link = (next, text) => <button type="button" className="link" onClick={() => switchTo(next)}>{text}</button>;
  const same = () => { if (password !== confirm) throw new Error('Les deux mots de passe sont différents.'); };

  const screens = {
    login: {
      title: 'Connexion',
      submit: 'Se connecter',
      run: async () => {
        const data = await must(authClient.signIn.email({ email, password, callbackURL: '/' }));
        if (data?.twoFactorRedirect) return switchTo('code');
        go('/');
      },
    },
    register: {
      title: 'Créer un compte',
      submit: 'Créer mon compte',
      run: async () => {
        same();
        await must(authClient.signUp.email({ name: name.trim(), email, password, callbackURL: '/' }));
        setSent(`Ouvrez le lien envoyé à ${email} pour activer votre compte. Pensez au dossier des indésirables.`);
      },
    },
    forgot: {
      title: 'Mot de passe oublié',
      submit: 'Envoyer le lien',
      run: async () => {
        await must(authClient.requestPasswordReset({ email, redirectTo: '/reinitialiser' }));
        setSent('Si un compte existe pour cette adresse, un lien de réinitialisation vient d’être envoyé.');
      },
    },
    reset: {
      title: 'Nouveau mot de passe',
      submit: 'Enregistrer',
      run: async () => {
        same();
        if (!token) throw new Error('Ce lien a expiré. Refaites une demande.');
        await must(authClient.resetPassword({ newPassword: password, token }));
        go('/');
        switchTo('login');
        setSent('Mot de passe modifié. Vous pouvez vous connecter.');
      },
    },
    code: {
      title: 'Double authentification',
      submit: 'Vérifier',
      run: async () => {
        const value = code.trim();
        await must(
          backup
            ? authClient.twoFactor.verifyBackupCode({ code: value, trustDevice: trust })
            : authClient.twoFactor.verifyTotp({ code: value.replace(/\s/g, ''), trustDevice: trust }),
        );
        go('/');
      },
    },
  };
  const screen = screens[mode];

  return (
    <main className="auth">
      <section className="auth-brand">
        <Logo />
        <h1>Tout votre argent, en France comme au Togo, au même endroit.</h1>
        <p>Comptes, sous-comptes, épargne, dettes et pointage de la semaine.</p>
      </section>
      <section className="auth-card">
        <h2>{screen.title}</h2>
        {sent && <p className="notice" role="status">{sent}</p>}
        <Form key={mode} onSubmit={screen.run} submit={screen.submit}>
          {mode === 'register' && (
            <Field label="Prénom"><Input value={name} onChange={setName} autoComplete="given-name" required maxLength={60} /></Field>
          )}
          {['login', 'register', 'forgot'].includes(mode) && (
            <Field label="Adresse e-mail"><Input type="email" value={email} onChange={setEmail} autoComplete="email" required /></Field>
          )}
          {['login', 'register', 'reset'].includes(mode) && (
            <Field label="Mot de passe" hint={mode !== 'login' ? '10 caractères minimum' : null}>
              <Input type="password" value={password} onChange={setPassword} required minLength={mode === 'login' ? undefined : 10} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
            </Field>
          )}
          {['register', 'reset'].includes(mode) && (
            <Field label="Confirmer le mot de passe"><Input type="password" value={confirm} onChange={setConfirm} required autoComplete="new-password" /></Field>
          )}
          {mode === 'code' && (
            <>
              <Field label={backup ? 'Code de secours' : 'Code à 6 chiffres de votre application'}>
                <Input className="num" value={code} onChange={setCode} required autoFocus autoComplete="one-time-code" inputMode={backup ? 'text' : 'numeric'} />
              </Field>
              <label className="check"><input type="checkbox" checked={trust} onChange={(e) => setTrust(e.target.checked)} />Faire confiance à cet appareil pendant 30 jours</label>
            </>
          )}
        </Form>
        <nav className="auth-links">
          {mode === 'login' && <>{link('forgot', 'Mot de passe oublié ?')}{link('register', 'Créer un compte')}</>}
          {(mode === 'register' || mode === 'forgot' || mode === 'reset') && link('login', 'Retour à la connexion')}
          {mode === 'code' && (
            <>
              <button type="button" className="link" onClick={() => { setBackup(!backup); setCode(''); }}>{backup ? 'Utiliser l’application' : 'Utiliser un code de secours'}</button>
              {link('login', 'Retour')}
            </>
          )}
        </nav>
      </section>
    </main>
  );
}
