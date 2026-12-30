import { useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { convert, format, formatDay, today, monthOption } from '../lib/money.js';
import ReportSheet from '../components/ReportSheet.jsx';
import ImportSheet from '../components/ImportSheet.jsx';
import { Empty, Input, Segmented, Select } from '../components/ui.jsx';
import { OperationList } from '../components/lists.jsx';
import { OperationForm, walletOptions } from '../components/forms.jsx';

export default function Operations({ ctx }) {
  const { wallets, operations, settings } = ctx.data;
  const [kind, setKind] = useState('all');
  const [walletId, setWallet] = useState('');
  const [month, setMonth] = useState(today().slice(0, 7));
  const [search, setSearch] = useState('');
  const [report, setReport] = useState(false);
  const [editing, setEditing] = useState(null);
  const [importing, setImporting] = useState(false);
  const byId = Object.fromEntries(wallets.map((w) => [w.id, w]));

  const needle = search.trim().toLowerCase();
  const list = operations.filter(
    (o) =>
      (kind === 'all' || o.kind === kind) &&
      (!walletId || o.wallet_id === walletId || o.to_wallet_id === walletId) &&
      (!month || o.occurred_on.startsWith(month)) &&
      (!needle || `${o.label} ${o.category}`.toLowerCase().includes(needle)),
  );
  const total = (k) =>
    list
      .filter((o) => o.kind === k)
      .reduce((s, o) => s + convert(o.amount, byId[o.wallet_id].currency, settings.display_currency, settings.xof_per_eur), 0);


  return (
    <>
      <div className="filters">
        <Segmented label="Type" value={kind} onChange={setKind} options={[['all', 'Tout'], ['income', 'Entrées'], ['expense', 'Sorties'], ['transfer', 'Virements']]} />
        <Select
          value={month}
          onChange={setMonth}
          aria-label="Mois"
          options={[['', 'Tous les mois'], ...[...new Set([today(), ...operations.map((o) => o.occurred_on)].map((d) => d.slice(0, 7)))].sort().reverse().map(monthOption)]}
        />
        <Select value={walletId} onChange={setWallet} aria-label="Compte" options={[['', 'Tous les comptes'], ...walletOptions(wallets, wallets.map((w) => w.id))]} />
        <Input type="search" value={search} onChange={setSearch} placeholder="Rechercher" aria-label="Rechercher" />
      </div>
      <p className="hint">
        {month ? formatDay(`${month}-01`, { month: 'long', year: 'numeric' }) : 'Tout l’historique'} · entrées{' '}
        <span className="num pos">{format(total('income'), settings.display_currency)}</span> · sorties{' '}
        <span className="num neg">{format(total('expense'), settings.display_currency)}</span>
      </p>
      {list.length ? (
        <section className="card">
          <OperationList operations={list} wallets={wallets} walletId={walletId || undefined} onSelect={setEditing} />
        </section>
      ) : (
        <Empty title="Aucune opération ici">Changez les filtres ou ajoutez une opération avec le bouton +.</Empty>
      )}
      <button className="btn btn-quiet" onClick={() => setReport(true)}><Download size={17} />Bilan PDF ou Excel</button>
      <button className="btn btn-quiet" onClick={() => setImporting(true)}><Upload size={17} />Importer un relevé (CSV)</button>
      {report && <ReportSheet ctx={ctx} onClose={() => setReport(false)} />}
      {importing && <ImportSheet ctx={ctx} onClose={() => setImporting(false)} />}
      {editing && <OperationForm operation={editing} ctx={ctx} onClose={() => setEditing(null)} />}
    </>
  );
}
