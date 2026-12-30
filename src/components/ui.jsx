import { useEffect, useId, useRef, useState } from 'react';
import { Eye, EyeOff, X } from 'lucide-react';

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
  return <input value={value} onChange={(e) => onChange(e.target.value)} {...props} />;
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

export function Amount({ value, onChange, signed, ...props }) {
  return (
    <input
      className="num"
      // Le clavier « decimal » d'iPhone n'a pas de signe moins.
      inputMode={signed ? 'text' : 'decimal'}
      pattern={signed ? '-?[0-9 ]+([.,][0-9]{1,2})?' : '[0-9 ]+([.,][0-9]{1,2})?'}
      placeholder="0,00"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      {...props}
    />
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

/** Bouton à deux temps pour les suppressions. */
export function ConfirmButton({ onConfirm, children, className = 'btn btn-quiet-danger' }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <button type="button" className={className} onClick={() => (armed ? onConfirm() : setArmed(true))}>
      {armed ? 'Confirmer ?' : children}
    </button>
  );
}
