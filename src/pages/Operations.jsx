import { useState } from 'react';
import { Download } from 'lucide-react';
import { convert, download, format, formatDay, today } from '../lib/money.js';
import { Empty, Input, Segmented, Select } from '../components/ui.jsx';
import { OperationList } from '../components/lists.jsx';
import { OperationForm, walletOptions } from '../components/forms.jsx';

export default function Operations({ ctx }) {
  const { wallets, operations, settings } = ctx.data;
  const [kind, setKind] = useState('all');
  const [walletId, setWallet] = useState('');
  const [month, setMonth] = useState(today().slice(0, 7));
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null);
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

  const exportCsv = () => {
    // Une cellule commençant par = + - @ serait exécutée comme formule par le tableur.
    const cell = (v) => `"${String(v ?? '').replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`;
    const rows = list.map((o) =>
      [
        o.occurred_on, o.kind, byId[o.wallet_id]?.name, byId[o.to_wallet_id]?.name,
      ].map(cell).concat([String(o.amount).replace('.', ',')], [byId[o.wallet_id]?.currency, o.category, o.label].map(cell)).join(';'),
    );
    download(`gesfi-${month || 'tout'}.csv`, `﻿date;type;compte;vers;montant;devise;categorie;libelle\n${rows.join('\n')}`, 'text/csv');
  };

  return (
    <>
      <div className="filters">
        <Segmented label="Type" value={kind} onChange={setKind} options={[['all', 'Tout'], ['income', 'Entrées'], ['expense', 'Sorties'], ['transfer', 'Virements']]} />
        <Input type="month" value={month} onChange={setMonth} aria-label="Mois" />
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
      {list.length > 0 && <button className="btn btn-quiet" onClick={exportCsv}><Download size={17} />Exporter en CSV</button>}
      {editing && <OperationForm operation={editing} ctx={ctx} onClose={() => setEditing(null)} />}
    </>
  );
}
