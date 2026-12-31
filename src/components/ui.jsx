import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Eye, EyeOff, TriangleAlert, X } from 'lucide-react';
import { cleanAmount, format } from '../lib/money.js';

/** Panneau modal basé sur <dialog> (focus piégé et touche Échap gérés par le navigateur). */
export function Sheet({ title, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className="sheet"
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onMouseDown={(e) => e.target === ref.current && onClose()}
    >
      <div className="sheet-body">
        <header className="sheet-head">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Fermer"><X size={20} /></button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

/** Formulaire : désactive l'envoi pendant la requête et affiche l'erreur. */
export function Form({ onSubmit, submit, children, secondary, danger }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await onSubmit();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={run} className="form">
      {children}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="form-actions">
        {secondary}
        <button className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} disabled={busy}>
          {busy ? 'Patientez…' : submit}
        </button>
      </div>
    </form>
  );
}

export function Field({ label, hint, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function Input({ value, onChange, ...props }) {
  // Les champs « nombre » acceptent sinon « e », « + », « - » ou une virgule.
  const whole = props.type === 'number'
    ? { inputMode: 'numeric', onKeyDown: (e) => ['e', 'E', '+', '-', '.', ','].includes(e.key) && e.preventDefault() }
    : {};
  return <input value={value} onChange={(e) => onChange(e.target.value)} {...whole} {...props} />;
}

/** Champ mot de passe avec un œil pour afficher ce qu'on tape. */
export function PasswordField({ label, hint, value, onChange, ...props }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  return (
    <div className="field">
      <label htmlFor={id}><span>{label}</span></label>
      <div className="password">
        <input id={id} type={visible ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} autoCapitalize="none" spellCheck={false} {...props} />
        <button type="button" className="icon-btn" onClick={() => setVisible(!visible)} aria-label={visible ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} aria-pressed={visible}>
          {visible ? <EyeOff size={19} /> : <Eye size={19} />}
        </button>
      </div>
      {hint && <small>{hint}</small>}
    </div>
  );
}

/** Montant : chiffres et virgule seulement, avec le clavier numérique sur téléphone. */
export function Amount({ value, onChange, signed, decimals = 2, ...props }) {
  const input = (
    <input
      className="num"
      inputMode="decimal"
      autoComplete="off"
      placeholder="0,00"
      value={value}
      onChange={(e) => onChange(cleanAmount(e.target.value, { signed, decimals }))}
      {...props}
    />
  );
  if (!signed) return input;
  // Le clavier numérique d'un téléphone n'a pas de signe moins : un bouton le pose. Placé après le champ,
  // pour que toucher l'intitulé donne la main au champ et non au bouton.
  const text = String(value);
  return (
    <span className="signed">
      {input}
      <button type="button" aria-label="Montant négatif" aria-pressed={text.startsWith('-')} onClick={() => onChange(text.startsWith('-') ? text.slice(1) : `-${text}`)}>+/−</button>
    </span>
  );
}

export function Select({ value, onChange, options, ...props }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} {...props}>
      {options.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
    </select>
  );
}

export function Segmented({ value, onChange, options, label }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}>{text}</button>
      ))}
    </div>
  );
}

export function Empty({ title, children, action }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      <p>{children}</p>
      {action}
    </div>
  );
}

/** Montant qui défile jusqu'à sa valeur, à l'affichage et à chaque changement. */
export function Count({ value, currency }) {
  const [shown, setShown] = useState(() => (matchMedia('(prefers-reduced-motion: reduce)').matches ? value : 0));
  const from = useRef(shown);
  useEffect(() => {
    const start = from.current;
    if (start === value) return setShown(value);
    let frame;
    let begin;
    const step = (now) => {
      begin ??= now;
      const t = Math.min(1, (now - begin) / 900);
      from.current = t === 1 ? value : Math.round(start + (value - start) * (1 - (1 - t) ** 3));
      setShown(from.current);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return format(shown, currency);
}

/** Alerte au premier plan : rien n'est fait tant qu'on n'a pas cliqué sur l'action. */
export function Alert({ title, children, action, onConfirm, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!ref.current.open) ref.current.showModal();
  }, []);
  // Les événements ne doivent pas atteindre le panneau qui a ouvert l'alerte.
  const stop = (e) => { e.stopPropagation(); if (e.type === 'cancel') { e.preventDefault(); onClose(); } };
  return createPortal(
    <dialog ref={ref} className="alert" role="alertdialog" aria-label={title} onCancel={stop} onMouseDown={stop}>
      <span className="alert-icon"><TriangleAlert size={26} /></span>
      <h2>{title}</h2>
      <div className="alert-text">{children}</div>
      <div className="row">
        <button type="button" className="btn btn-quiet" onClick={onClose} autoFocus>{action ? 'Annuler' : 'Fermer'}</button>
        {action && <button type="button" className="btn btn-danger" onClick={() => { onClose(); onConfirm(); }}>{action}</button>}
      </div>
    </dialog>,
    document.body,
  );
}

/** Bouton de suppression : ouvre toujours l'alerte avant d'agir. */
export function ConfirmButton({ onConfirm, children, className = 'btn btn-quiet-danger', title = 'Supprimer ?', message = 'Cette suppression est définitive.', action = 'Supprimer', ...props }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)} {...props}>{children}</button>
      {open && <Alert title={title} action={action} onConfirm={onConfirm} onClose={() => setOpen(false)}>{message}</Alert>}
    </>
  );
}
