import { useState } from 'react';
import { api } from '../lib/api.js';
import { balanceAt, checkSchedule, format, formatDay, parseAmount, today } from '../lib/money.js';
import { Amount, Empty, Field, Form, Input } from '../components/ui.jsx';
import { walletOptions } from '../components/forms.jsx';
import Blur from '../components/Blur.jsx';
import { useHidden } from '../lib/hidden.js';

export default function Review({ ctx }) {
  const { wallets, operations, checks, settings } = ctx.data;
  const schedule = checkSchedule(settings);
  const [date, setDate] = useState(today());
  const [values, setValues] = useState({});
  const { isHidden } = useHidden(ctx.user.id);
  // Une tontine n’a pas de solde à relever chez une banque.
  const ordered = walletOptions(wallets).map(([id]) => wallets.find((w) => w.id === id)).filter((w) => w.kind !== 'tontine');
  const byId = Object.fromEntries(wallets.map((w) => [w.id, w]));

  if (!ordered.length)
    return <Empty title="Rien à pointer">Créez d’abord vos comptes.</Empty>;

  const submit = () =>
    ctx.act(async () => {
      const entries = Object.entries(values)
        .filter(([, v]) => v.trim() !== '')
        .map(([wallet_id, v]) => {
          const balance = parseAmount(v);
          if (Number.isNaN(balance)) throw new Error(`Montant invalide pour ${byId[wallet_id].name}.`);
          return { wallet_id, balance };
        });
      if (!entries.length) throw new Error('Saisissez au moins un solde.');
      await api('POST', '/checks', { checked_on: date, entries });
    }, () => setValues({}));

  return (
    <>
      <p className="lead">
        {schedule ? `Prochain rappel le ${formatDay(schedule.next, { weekday: 'long', day: 'numeric', month: 'long' })}. ` : ''}Recopiez le solde affiché par votre banque. S’il diffère du solde calculé, un ajustement est ajouté
        pour que tout reste juste. Laissez vide un compte que vous ne vérifiez pas.
      </p>
      <section className="card">
        <Form onSubmit={submit} submit="Enregistrer le pointage">
          <Field label="Date du pointage"><Input type="date" value={date} onChange={setDate} max={today()} required /></Field>
          {ordered.map((w) => {
            const computed = balanceAt(w, operations, date);
            const typed = parseAmount(values[w.id] ?? '');
            const gap = Number.isNaN(typed) ? null : Math.round((typed - computed) * 100) / 100;
            const last = checks.find((c) => c.wallet_id === w.id);
            return (
              <div className={`review ${w.parent_id ? 'child' : ''}`} key={w.id}>
                <div className="grow">
                  <strong>{w.name}</strong>
                  <small>Calculé : <Blur on={isHidden(w.id)}><span className="num">{format(computed, w.currency)}</span></Blur></small>
                  <small>{last ? `Dernier pointage : ${formatDay(last.checked_on)}` : 'Jamais pointé'}</small>
                </div>
                <div>
                  <Amount aria-label={`Solde réel de ${w.name}`} signed value={values[w.id] ?? ''} onChange={(v) => setValues((s) => ({ ...s, [w.id]: v }))} placeholder="Solde réel" />
                  {gap !== null && (
                    <small className={gap === 0 ? 'pos' : 'neg'}>{gap === 0 ? 'Juste' : <>Écart <Blur on={isHidden(w.id)}>{format(gap, w.currency, { sign: true })}</Blur></>}</small>
                  )}
                </div>
              </div>
            );
          })}
        </Form>
      </section>

      {checks.length > 0 && (
        <section className="card">
          <h2>Historique</h2>
          <table className="history">
            <thead><tr><th>Date</th><th>Compte</th><th>Solde</th><th>Écart</th></tr></thead>
            <tbody>
              {checks.slice(0, 60).map((c) => (
                <tr key={c.id}>
                  <td>{formatDay(c.checked_on, { day: 'numeric', month: 'short' })}</td>
                  <td>{byId[c.wallet_id]?.name}</td>
                  <td className="num"><Blur on={isHidden(c.wallet_id)}>{format(c.balance, byId[c.wallet_id]?.currency)}</Blur></td>
                  <td className="num"><Blur on={isHidden(c.wallet_id)}>{format(c.gap, byId[c.wallet_id]?.currency, { sign: true })}</Blur></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}
