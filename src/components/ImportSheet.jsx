import { useState } from 'react';
import { api } from '../lib/api.js';
import { guessColumns, parseCsv, parseDate, parseNumber, readText } from '../lib/csv.js';
import { balanceAt, effect, format, formatDay, today } from '../lib/money.js';
import { walletOptions } from './forms.jsx';
import { Field, Form, Select, Sheet } from './ui.jsx';

/** Lignes lisibles du fichier, avec un repère sur celles déjà présentes sur le compte. */
function readRows(rows, columns, existing, walletId) {
  // Chaque opération existante ne peut correspondre qu'à une ligne du fichier.
  const seen = new Map();
  for (const o of existing) {
    const k = `${o.occurred_on}|${effect(o, walletId).toFixed(2)}`;
    seen.set(k, (seen.get(k) || 0) + 1);
  }
  const list = [];
  let skipped = 0;
  for (const row of rows.slice(columns.start)) {
    const occurred_on = parseDate(row[columns.date]);
    let amount = columns.amount >= 0 ? parseNumber(row[columns.amount]) : NaN;
    if (Number.isNaN(amount)) {
      const debit = parseNumber(row[columns.debit]);
      const credit = parseNumber(row[columns.credit]);
      amount = !Number.isNaN(debit) && debit ? -Math.abs(debit) : credit;
    }
    if (!occurred_on || occurred_on > today() || Number.isNaN(amount) || !amount) {
      skipped += 1;
      continue;
    }
    const k = `${occurred_on}|${amount.toFixed(2)}`;
    const duplicate = seen.get(k) > 0;
    if (duplicate) seen.set(k, seen.get(k) - 1);
    list.push({ occurred_on, amount, label: (row[columns.label] || '').slice(0, 200), duplicate });
  }
  return { list, skipped };
}

export default function ImportSheet({ onClose, ctx }) {
  const { wallets, operations } = ctx.data;
  const options = walletOptions(wallets);
  const [walletId, setWallet] = useState(options[0]?.[0] || '');
  const [rows, setRows] = useState(null);
  const [columns, setColumns] = useState(null);
  const [withDuplicates, setWithDuplicates] = useState(false);
  const [error, setError] = useState('');
  const wallet = wallets.find((w) => w.id === walletId);

  const choose = async (e) => {
    const file = e.target.files[0];
    setError('');
    setRows(null);
    if (!file) return;
    if (file.size > 2_000_000) return setError('Fichier trop lourd : exportez une période plus courte.');
    const parsed = parseCsv(await readText(file));
    if (parsed.length < 2) return setError('Ce fichier ne contient pas de relevé lisible.');
    setColumns(guessColumns(parsed));
    setRows(parsed);
  };

  const read = rows && wallet && readRows(rows, columns, operations.filter((o) => o.wallet_id === walletId || o.to_wallet_id === walletId), walletId);
  const chosen = read ? read.list.filter((r) => withDuplicates || !r.duplicate) : [];
  const duplicates = read ? read.list.filter((r) => r.duplicate).length : 0;
  const after = wallet && balanceAt(wallet, operations, today()) + chosen.reduce((s, r) => s + r.amount, 0);
  const header = rows ? (rows[columns.start - 1] || rows[0]).map((h, i) => [String(i), h || `Colonne ${i + 1}`]) : [];
  const column = (name, label) => (
    <Field label={label}>
      <Select value={String(columns[name])} onChange={(v) => setColumns({ ...columns, [name]: Number(v) })} options={[['-1', 'Aucune'], ...header]} />
    </Field>
  );

  const send = () => {
    if (!chosen.length) throw new Error('Aucune ligne à importer. Vérifiez les colonnes.');
    if (chosen.length > 500) throw new Error('500 lignes au plus : exportez une période plus courte.');
    return ctx.act(async () => {
      await api('POST', '/operations/import', { wallet_id: walletId, rows: chosen.map(({ duplicate, ...r }) => r) });
      return `${chosen.length} opération(s) importée(s)`;
    }, onClose);
  };

  return (
    <Sheet title="Importer un relevé" onClose={onClose}>
      {!options.length ? (
        <p>Créez d’abord le compte concerné.</p>
      ) : (
        <Form onSubmit={send} submit={chosen.length ? `Importer ${chosen.length} ligne(s)` : 'Importer'}>
          <Field label="Sur quel compte ?"><Select value={walletId} onChange={setWallet} options={options} /></Field>
          <Field label="Fichier CSV de la banque" hint="Depuis le site de votre banque : « Exporter » ou « Télécharger », au format CSV.">
            <input type="file" accept=".csv,.txt,text/csv" onChange={choose} />
          </Field>
          {error && <p className="error" role="alert">{error}</p>}
          {rows && (
            <>
              <div className="row">{column('date', 'Colonne date')}{column('label', 'Colonne libellé')}</div>
              {column('amount', 'Colonne montant (avec le signe)')}
              <div className="row">{column('debit', 'Ou colonne débit')}{column('credit', 'et colonne crédit')}</div>
              <ul className="preview">
                {chosen.slice(0, 5).map((r, i) => (
                  <li key={i}><span>{formatDay(r.occurred_on)} · {r.label}</span><span className="num">{format(r.amount, wallet.currency)}</span></li>
                ))}
              </ul>
              <p className="hint">
                {read.list.length} ligne(s) lue(s){read.skipped ? `, ${read.skipped} ignorée(s)` : ''}. Solde après import : {format(after, wallet.currency)}.
                S’il ne correspond pas à votre banque, corrigez le solde de départ du compte dans les Réglages.
              </p>
              {duplicates > 0 && (
                <label className="check">
                  <input type="checkbox" checked={withDuplicates} onChange={(e) => setWithDuplicates(e.target.checked)} />
                  Importer aussi les {duplicates} ligne(s) qui semblent déjà saisies
                </label>
              )}
            </>
          )}
        </Form>
      )}
    </Sheet>
  );
}
