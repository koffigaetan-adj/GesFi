import { useState } from 'react';
import { FileSpreadsheet, FileText } from 'lucide-react';
import { addDays, addMonths, formatDay, today } from '../lib/money.js';
import { buildReport, downloadExcel, downloadPdf } from '../lib/report.js';
import { Field, Segmented, Select, Sheet } from './ui.jsx';

/** Choix de la période, puis téléchargement du bilan en PDF ou en Excel. */
export default function ReportSheet({ ctx, onClose }) {
  const { operations } = ctx.data;
  const [period, setPeriod] = useState('month');
  const [month, setMonth] = useState(today().slice(0, 7));
  const [year, setYear] = useState(today().slice(0, 4));
  const [busy, setBusy] = useState('');

  const first = operations.reduce((min, o) => (o.occurred_on < min ? o.occurred_on : min), today());
  const months = [...new Set([today(), ...operations.map((o) => o.occurred_on)].map((d) => d.slice(0, 7)))].sort().reverse();
  const years = [...new Set(months.map((m) => m.slice(0, 4)))];

  const range = () => {
    if (period === 'month')
      return { from: `${month}-01`, to: addDays(addMonths(`${month}-01`, 1), -1), title: formatDay(`${month}-01`, { month: 'long', year: 'numeric' }) };
    if (period === 'year') return { from: `${year}-01-01`, to: `${year}-12-31`, title: `année ${year}` };
    return { from: first, to: today(), title: 'complet' };
  };
  const run = async (kind, make) => {
    setBusy(kind);
    try {
      await make(buildReport(ctx.data, range()));
      ctx.notify('Bilan téléchargé');
    } catch (err) {
      ctx.fail(err);
    } finally {
      setBusy('');
    }
  };

  return (
    <Sheet title="Télécharger un bilan" onClose={onClose}>
      <div className="form">
        <Segmented label="Période" value={period} onChange={setPeriod} options={[['month', 'Un mois'], ['year', 'Une année'], ['all', 'Tout']]} />
        {period === 'month' && (
          <Field label="Mois"><Select value={month} onChange={setMonth} options={months.map((m) => [m, formatDay(`${m}-01`, { month: 'long', year: 'numeric' })])} /></Field>
        )}
        {period === 'year' && <Field label="Année"><Select value={year} onChange={setYear} options={years.map((y) => [y, y])} /></Field>}
        <p className="hint">Résumé, comptes, catégories, opérations et dettes. Les totaux sont dans la devise affichée.</p>
        <div className="row">
          <button type="button" className="btn btn-primary" disabled={!!busy} onClick={() => run('pdf', downloadPdf)}><FileText size={18} />{busy === 'pdf' ? 'Patientez…' : 'PDF'}</button>
          <button type="button" className="btn btn-quiet" disabled={!!busy} onClick={() => run('xlsx', downloadExcel)}><FileSpreadsheet size={18} />{busy === 'xlsx' ? 'Patientez…' : 'Excel'}</button>
        </div>
      </div>
    </Sheet>
  );
}
