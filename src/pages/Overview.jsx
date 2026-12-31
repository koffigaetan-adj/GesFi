import { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Download, HandCoins, PiggyBank } from 'lucide-react';
import ReportSheet from '../components/ReportSheet.jsx';
import { addDays, addMonths, balanceAt, convert, format, formatDay, today, weeklyDates, monthForecast, heldBalance, tontineOwed, KINDS } from '../lib/money.js';
import { HBars, MonthBars } from '../components/Bars.jsx';
import WalletLogo from '../components/WalletLogo.jsx';
import Blur from '../components/Blur.jsx';
import { useHidden } from '../lib/hidden.js';
import { Count, Empty } from '../components/ui.jsx';
import Art from '../components/Art.jsx';
import { Chart } from '../components/Chart.jsx';
import { OperationList } from '../components/lists.jsx';

export default function Overview({ ctx }) {
  const [report, setReport] = useState(false);
  const { wallets, operations, installments, debts, settings } = ctx.data;
  const { isHidden } = useHidden(ctx.user.id);
  const main = settings.display_currency;
  const other = main === 'EUR' ? 'XOF' : 'EUR';
  const active = wallets.filter((w) => !w.archived);

  if (!wallets.length)
    return (
      <Empty title={`Bienvenue ${ctx.user.name}`} action={<button className="btn btn-primary" onClick={() => ctx.go('/comptes')}>Créer mon premier compte</button>}>
        Ajoutez vos comptes et leurs sous-comptes. Vous pourrez ensuite saisir vos entrées, sorties et dettes.
      </Empty>
    );

  const sum = (list, date) =>
    list.reduce((s, w) => s + convert(heldBalance(w, operations, date), w.currency, main, settings), 0);
  const total = sum(active);
  const savings = sum(active.filter((w) => w.kind === 'savings' || w.kind === 'tontine'));

  const month = today().slice(0, 7);
  const currencyOf = Object.fromEntries(wallets.map((w) => [w.id, w.currency]));
  const inMain = (o) => convert(o.amount, currencyOf[o.wallet_id], main, settings);
  const flow = (kind, key) =>
    operations.filter((o) => o.kind === kind && o.occurred_on.startsWith(key)).reduce((s, o) => s + inMain(o), 0);
  const income = flow('income', month);
  const expense = flow('expense', month);
  const months = Array.from({ length: 6 }, (_, i) => {
    const date = addMonths(`${month}-01`, i - 5);
    const key = date.slice(0, 7);
    return {
      key,
      short: formatDay(date, { month: 'short' }),
      long: formatDay(date, { month: 'long', year: 'numeric' }),
      income: flow('income', key),
      expense: flow('expense', key),
    };
  });
  const byCategory = {};
  for (const o of operations)
    if (o.kind === 'expense' && o.occurred_on.startsWith(month)) byCategory[o.category || 'Autre'] = (byCategory[o.category || 'Autre'] || 0) + inMain(o);
  const categories = Object.entries(byCategory).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value).slice(0, 6);
  const byKind = Object.entries(KINDS)
    .map(([kind, label]) => ({ label, value: sum(active.filter((w) => w.kind === kind)) }))
    .filter((r) => r.value > 0);

  const debtOf = Object.fromEntries(debts.map((d) => [d.id, d]));
  const open = installments.filter((i) => !i.operation_id);
  const forecast = monthForecast(ctx.data);
  const owed = active.reduce((s, w) => s + convert(tontineOwed(w, operations), w.currency, main, settings), 0) + open.filter((i) => debtOf[i.debt_id].direction !== 'owed').reduce((s, i) => s + convert(i.amount, debtOf[i.debt_id].currency, main, settings), 0);
  const soon = open.filter((i) => i.due_date <= addDays(today(), 30)).slice(0, 5);

  const history = weeklyDates(wallets, operations).map((date) => ({ date, value: sum(active, date) }));

  return (
    <div className="grid-2">
      <section className="hero wide">
        <Art page="/" />
        <p>Vous avez aujourd’hui</p>
        <p className="hero-amount num"><Count value={total} currency={main} /></p>
        <p className="num">soit {format(convert(total, main, other, settings), other)}</p>
      </section>

      <div className="tiles wide">
        {[
          [ArrowDownLeft, 'Entrées du mois', income, 'pos'],
          [ArrowUpRight, 'Sorties du mois', expense, 'neg'],
          [PiggyBank, 'Épargne', savings, ''],
          [HandCoins, 'Dettes restantes', owed, ''],
        ].map(([Icon, label, value, tone]) => (
          <div className="tile" key={label}>
            <span className={`badge ${tone}`}><Icon size={18} /></span>
            <small>{label}</small>
            <strong className="num"><Count value={value} currency={main} /></strong>
          </div>
        ))}
      </div>

      <section className="card wide forecast">
        <h2>Prévision de fin de mois</h2>
        <p className={`big num ${forecast.end < 0 ? 'neg' : ''}`}>{format(forecast.end, main)}</p>
        <dl className="pairs">
          {[
            ['Disponible aujourd’hui (hors épargne et tontines)', forecast.available],
            ['Entrées prévues', forecast.income],
            ['Sorties et mises de côté prévues', -forecast.expenses],
            ['Dettes à régler', -forecast.debts],
            ['Ce qu’on doit vous rendre', forecast.owed],
            [forecast.tontines < 0 ? 'Tontine à recevoir' : 'Cotisations de tontine', -forecast.tontines],
          ].filter(([, value], i) => i === 0 || Math.abs(value) > 0.001).map(([label, value]) => (
            <div key={label}><dt>{label}</dt><dd className="num">{format(value, main)}</dd></div>
          ))}
        </dl>
      </section>

      <button className="btn btn-quiet wide" onClick={() => setReport(true)}><Download size={17} />Télécharger un bilan (PDF ou Excel)</button>
      {report && <ReportSheet ctx={ctx} onClose={() => setReport(false)} />}

      <section className="wide">
        <div className="card-head">
          <h2>Mes comptes</h2>
          <button className="link" onClick={() => ctx.go('/comptes')}>Gérer</button>
        </div>
        <div className="strip">
          {active.map((w) => (
            <button key={w.id} className="mini" onClick={() => ctx.go('/comptes')}>
              <WalletLogo wallet={w.bank ? w : { ...w, bank: wallets.find((p) => p.id === w.parent_id)?.bank }} />
              <small>{w.name}</small>
              <strong className="num"><Blur on={isHidden(w.id)}>{format(balanceAt(w, operations), w.currency)}</Blur></strong>
            </button>
          ))}
        </div>
      </section>

      <section className="card">
        <h2>Entrées et sorties, 6 mois</h2>
        <MonthBars months={months} currency={main} />
        <p className="hint">Ce mois-ci, il reste <strong className="num">{format(income - expense, main, { sign: true })}</strong></p>
      </section>

      <section className="card">
        <h2>Dépenses du mois par catégorie</h2>
        {categories.length ? <HBars rows={categories} currency={main} /> : <p className="hint">Aucune sortie ce mois-ci.</p>}
      </section>

      {byKind.length > 0 && (
        <section className="card">
          <h2>Où se trouve votre argent</h2>
          <HBars rows={byKind} currency={main} />
        </section>
      )}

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
