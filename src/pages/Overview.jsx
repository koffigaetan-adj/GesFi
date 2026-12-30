import { addDays, balanceAt, convert, format, formatDay, today, weeklyDates, COUNTRIES } from '../lib/money.js';
import { Empty } from '../components/ui.jsx';
import { Chart } from '../components/Chart.jsx';
import { OperationList } from '../components/lists.jsx';

export default function Overview({ ctx }) {
  const { wallets, operations, installments, debts, checks, settings } = ctx.data;
  const rate = settings.xof_per_eur;
  const main = settings.display_currency;
  const other = main === 'EUR' ? 'XOF' : 'EUR';
  const active = wallets.filter((w) => !w.archived);

  if (!wallets.length)
    return (
      <Empty title={`Bienvenue ${ctx.user.name}`} action={<button className="btn btn-primary" onClick={() => ctx.go('/comptes')}>Créer mon premier compte</button>}>
        Ajoutez vos comptes en France et au Togo, avec leurs sous-comptes. Vous pourrez ensuite saisir vos entrées, sorties et dettes.
      </Empty>
    );

  const sum = (list, date) =>
    list.reduce((s, w) => s + convert(balanceAt(w, operations, date), w.currency, main, rate), 0);
  const total = sum(active);
  const savings = sum(active.filter((w) => w.kind === 'savings'));

  const month = today().slice(0, 7);
  const currencyOf = Object.fromEntries(wallets.map((w) => [w.id, w.currency]));
  const flow = (kind) =>
    operations
      .filter((o) => o.kind === kind && o.occurred_on.startsWith(month))
      .reduce((s, o) => s + convert(o.amount, currencyOf[o.wallet_id], main, rate), 0);
  const income = flow('income');
  const expense = flow('expense');

  const debtOf = Object.fromEntries(debts.map((d) => [d.id, d]));
  const open = installments.filter((i) => !i.operation_id);
  const owed = open.reduce((s, i) => s + convert(i.amount, debtOf[i.debt_id].currency, main, rate), 0);
  const soon = open.filter((i) => i.due_date <= addDays(today(), 30)).slice(0, 5);
  const needsCheck = active.length > 0 && !checks.some((c) => c.checked_on > addDays(today(), -7));

  const history = weeklyDates(wallets, operations).map((date) => ({ date, value: sum(active, date) }));

  return (
    <div className="grid-2">
      <section className="hero wide">
        <p>Vous avez aujourd’hui</p>
        <p className="hero-amount num">{format(total, main)}</p>
        <p className="num">soit {format(convert(total, main, other, rate), other)}</p>
        <dl>
          {Object.entries(COUNTRIES).map(([code, name]) => {
            const list = active.filter((w) => w.country === code);
            return list.length ? <div key={code}><dt>{name}</dt><dd className="num">{format(sum(list), main)}</dd></div> : null;
          })}
          <div><dt>dont épargne</dt><dd className="num">{format(savings, main)}</dd></div>
          <div><dt>Dettes restantes</dt><dd className="num">{format(owed, main)}</dd></div>
        </dl>
      </section>

      {needsCheck && (
        <button className="callout wide" onClick={() => ctx.go('/pointage')}>
          <strong>Pointage de la semaine à faire</strong>
          <span>Vérifiez le solde réel de chaque compte.</span>
        </button>
      )}

      <section className="card">
        <h2>Ce mois-ci</h2>
        <dl className="pairs">
          <div><dt>Entrées</dt><dd className="num pos">{format(income, main)}</dd></div>
          <div><dt>Sorties</dt><dd className="num neg">{format(expense, main)}</dd></div>
          <div className="total"><dt>Reste</dt><dd className="num">{format(income - expense, main, { sign: true })}</dd></div>
        </dl>
      </section>

      <section className="card">
        <h2>Échéances à 30 jours</h2>
        {soon.length === 0 && <p className="hint">Rien à régler pour le moment.</p>}
        <ul className="list">
          {soon.map((i) => (
            <li key={i.id}>
              <button onClick={() => ctx.go('/dettes')}>
                <span className="grow">
                  <strong>{debtOf[i.debt_id].label}</strong>
                  <small className={i.due_date < today() ? 'late' : ''}>{i.due_date < today() ? 'En retard · ' : ''}{formatDay(i.due_date)}</small>
                </span>
                <span className="num">{format(i.amount, debtOf[i.debt_id].currency)}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section className="card wide">
        <h2>Évolution, semaine après semaine</h2>
        <Chart points={history} currency={main} label="Évolution du total de vos comptes" />
      </section>

      <section className="card wide">
        <div className="card-head">
          <h2>Dernières opérations</h2>
          <button className="link" onClick={() => ctx.go('/operations')}>Tout voir</button>
        </div>
        {operations.length ? (
          <OperationList operations={operations.slice(0, 6)} wallets={wallets} onSelect={() => ctx.go('/operations')} />
        ) : (
          <p className="hint">Aucune opération. Utilisez le bouton + pour en ajouter une.</p>
        )}
      </section>
    </div>
  );
}
