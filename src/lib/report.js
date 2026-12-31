import { KINDS, addDays, convert, heldBalance, tontineOwed, format, formatDay, today, tontineStatus, unit } from './money.js';

const TYPES = { income: 'Entrée', expense: 'Sortie', transfer: 'Virement', adjustment: 'Écart de pointage' };
const UNITS = { EUR: 'euros', XOF: 'francs CFA', USD: 'dollars américains' };
const round = (n) => Math.round(n * 100) / 100;

/** Tout le contenu du bilan d'une période, commun au PDF et à l'Excel. */
export function buildReport(data, { from, to, title }) {
  const { wallets, operations, debts, installments, settings } = data;
  const currency = settings.display_currency;
  const byId = Object.fromEntries(wallets.map((w) => [w.id, w]));
  const inMain = (amount, cur) => convert(amount, cur, currency, settings);
  const end = to > today() ? today() : to;
  const ops = operations.filter((o) => o.occurred_on >= from && o.occurred_on <= to).sort((a, b) => a.occurred_on.localeCompare(b.occurred_on));

  const accounts = wallets
    .map((w) => ({
      name: w.parent_id && byId[w.parent_id] ? `${byId[w.parent_id].name} › ${w.name}` : w.name,
      kind: KINDS[w.kind],
      currency: w.currency,
      start: heldBalance(w, operations, addDays(from, -1)),
      end: heldBalance(w, operations, end),
      archived: w.archived,
    }))
    .filter((a) => !a.archived || a.start || a.end);

  const total = (kind) => round(ops.filter((o) => o.kind === kind).reduce((s, o) => s + inMain(o.amount, byId[o.wallet_id].currency), 0));
  const categories = (kind) => {
    const sums = {};
    for (const o of ops)
      if (o.kind === kind) sums[o.category || 'Autre'] = (sums[o.category || 'Autre'] || 0) + inMain(o.amount, byId[o.wallet_id].currency);
    return Object.entries(sums).map(([name, value]) => ({ name, value: round(value) })).sort((a, b) => b.value - a.value);
  };

  const income = total('income');
  const expense = total('expense');
  return {
    title,
    currency,
    file: `gesfi-bilan-${title.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    summary: [
      ['Total au début', round(accounts.reduce((s, a) => s + inMain(a.start, a.currency), 0))],
      ['Entrées', income],
      ['Sorties', expense],
      ['Entrées moins sorties', round(income - expense)],
      ['Total à la fin', round(accounts.reduce((s, a) => s + inMain(a.end, a.currency), 0))],
    ],
    accounts,
    expenses: categories('expense'),
    incomes: categories('income'),
    operations: ops.map((o) => ({
      date: o.occurred_on,
      type: TYPES[o.kind],
      account: byId[o.wallet_id].name,
      to: byId[o.to_wallet_id]?.name || '',
      category: o.kind === 'transfer' ? '' : o.category,
      label: o.origin_currency ? [o.label, `(${format(o.origin_amount, o.origin_currency)})`].filter(Boolean).join(' ').replace(/[  ]/g, ' ') : o.label,
      amount: o.kind === 'expense' ? -o.amount : o.amount,
      currency: byId[o.wallet_id].currency,
    })),
    debts: [...wallets.filter((w) => tontineOwed(w, operations) > 0).map((w) => ({
      sens: 'Je dois',
      label: w.name,
      creditor: 'Tontine',
      currency: w.currency,
      total: round(w.tontine.amount * w.tontine.months),
      paid: round(w.tontine.amount * w.tontine.months - tontineOwed(w, operations)),
      left: round(tontineOwed(w, operations)),
      next: tontineStatus(w, operations).nextDue || '',
    })), ...debts.map((d) => {
      const own = installments.filter((i) => i.debt_id === d.id);
      const sum = (list) => round(list.reduce((s, i) => s + i.amount, 0));
      return {
        sens: d.direction === 'owed' ? 'On me doit' : 'Je dois',
        label: d.label,
        creditor: d.creditor,
        currency: d.currency,
        total: sum(own),
        paid: sum(own.filter((i) => i.operation_id)),
        left: sum(own.filter((i) => !i.operation_id)),
        next: own.filter((i) => !i.operation_id).map((i) => i.due_date).sort()[0] || '',
      };
    })],
  };
}

// ───────── Excel ─────────
const HEAD = { fontWeight: 'bold', textColor: '#FFFFFF', backgroundColor: '#404550' };
const head = (...labels) => labels.map((value) => ({ value, ...HEAD }));
const money = (value, currency) => ({ value, type: Number, format: currency === 'XOF' ? '#,##0 "FCFA";-#,##0 "FCFA"' : `#,##0.00 "${unit(currency)}";-#,##0.00 "${unit(currency)}"` });
const text = (value) => ({ value: value || '', type: String });
const date = (value) => (value ? { value: new Date(`${value}T00:00:00Z`), type: Date, format: 'dd/mm/yyyy' } : text(''));
const widths = (...list) => list.map((width) => ({ width }));

export async function downloadExcel(report) {
  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const { currency } = report;
  const section = (label) => [{ value: label, fontWeight: 'bold', fontSize: 13 }];
  const sheets = [
    {
      sheet: 'Résumé',
      columns: widths(34, 22),
      data: [
        [{ value: `GesFi · Bilan ${report.title}`, fontWeight: 'bold', fontSize: 16 }],
        [text(`Totaux en ${UNITS[currency]}`)],
        [],
        ...report.summary.map(([label, value]) => [text(label), money(value, currency)]),
        [],
        section('Dépenses par catégorie'),
        head('Catégorie', 'Montant'),
        ...report.expenses.map((c) => [text(c.name), money(c.value, currency)]),
        [],
        section('Entrées par catégorie'),
        head('Catégorie', 'Montant'),
        ...report.incomes.map((c) => [text(c.name), money(c.value, currency)]),
      ],
    },
    {
      sheet: 'Comptes',
      columns: widths(34, 16, 20, 20),
      stickyRowsCount: 1,
      data: [head('Compte', 'Type', 'Solde au début', 'Solde à la fin'), ...report.accounts.map((a) => [text(a.name), text(a.kind), money(a.start, a.currency), money(a.end, a.currency)])],
    },
    {
      sheet: 'Opérations',
      columns: widths(13, 18, 22, 22, 18, 32, 18),
      stickyRowsCount: 1,
      data: [
        head('Date', 'Type', 'Compte', 'Vers', 'Catégorie', 'Libellé', 'Montant'),
        ...report.operations.map((o) => [date(o.date), text(o.type), text(o.account), text(o.to), text(o.category), text(o.label), money(o.amount, o.currency)]),
      ],
    },
    {
      sheet: 'Dettes',
      columns: widths(14, 28, 22, 16, 16, 16, 18),
      stickyRowsCount: 1,
      data: [
        head('Sens', 'Intitulé', 'Personne', 'Total', 'Payé', 'Reste', 'Prochaine échéance'),
        ...report.debts.map((d) => [text(d.sens), text(d.label), text(d.creditor), money(d.total, d.currency), money(d.paid, d.currency), money(d.left, d.currency), date(d.next)]),
      ],
    },
  ];
  await writeXlsxFile(sheets).toFile(`${report.file}.xlsx`);
}

// ───────── PDF ─────────
// Les polices intégrées au PDF ignorent les espaces insécables fines et les flèches.
const plain = (value) => String(value).replace(/[\u202f\u00a0]/g, ' ').replace(/[\u203a\u2192]/g, '>');

export async function downloadPdf(report) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const width = doc.internal.pageSize.getWidth();
  const cash = (value, cur = report.currency) => plain(format(value, cur));

  doc.setFillColor(64, 69, 80);
  doc.rect(0, 0, width, 30, 'F');
  doc.setFont('helvetica', 'bold').setFontSize(22).setTextColor(255, 255, 255).text('Ges', 14, 19);
  doc.setTextColor(255, 211, 107).text('Fi', 14 + doc.getTextWidth('Ges'), 19);
  doc.setTextColor(255, 255, 255).setFontSize(13).text(plain(`Bilan ${report.title}`), width - 14, 15, { align: 'right' });
  doc.setFont('helvetica', 'normal').setFontSize(9).text(plain(`Édité le ${formatDay(today())}`), width - 14, 21, { align: 'right' });

  let y = 40;
  const table = (title, columns, rows, numeric = []) => {
    if (y > 250) { doc.addPage(); y = 18; }
    doc.setFont('helvetica', 'bold').setFontSize(12).setTextColor(33, 35, 40).text(title, 14, y);
    autoTable(doc, {
      startY: y + 3,
      margin: { left: 14, right: 14, bottom: 16 },
      head: [columns],
      body: rows.length ? rows.map((r) => r.map(plain)) : [[{ content: 'Rien sur cette période.', colSpan: columns.length }]],
      theme: 'striped',
      styles: { font: 'helvetica', fontSize: 9, cellPadding: 2.4 },
      headStyles: { fillColor: [64, 69, 80], textColor: 255 },
      alternateRowStyles: { fillColor: [243, 244, 246] },
      didParseCell: (cell) => { if (numeric.includes(cell.column.index)) cell.cell.styles.halign = 'right'; },
    });
    y = doc.lastAutoTable.finalY + 10;
  };

  table('Résumé', ['', 'Montant'], report.summary.map(([label, value]) => [label, cash(value)]), [1]);
  table('Comptes', ['Compte', 'Type', 'Au début', 'À la fin'], report.accounts.map((a) => [a.name, a.kind, cash(a.start, a.currency), cash(a.end, a.currency)]), [2, 3]);
  table('Dépenses par catégorie', ['Catégorie', 'Montant'], report.expenses.map((c) => [c.name, cash(c.value)]), [1]);
  table('Entrées par catégorie', ['Catégorie', 'Montant'], report.incomes.map((c) => [c.name, cash(c.value)]), [1]);
  table('Opérations', ['Date', 'Type', 'Compte', 'Détail', 'Montant'],
    report.operations.map((o) => [formatDay(o.date, { day: '2-digit', month: '2-digit', year: 'numeric' }), o.type, o.to ? `${o.account} > ${o.to}` : o.account, [o.category, o.label].filter(Boolean).join(' · '), cash(o.amount, o.currency)]), [4]);
  if (report.debts.length)
    table('Dettes et prêts (situation actuelle)', ['Intitulé', 'Total', 'Payé', 'Reste', 'Prochaine échéance'],
      report.debts.map((d) => [`${d.sens} : ${d.creditor ? `${d.label} (${d.creditor})` : d.label}`, cash(d.total, d.currency), cash(d.paid, d.currency), cash(d.left, d.currency), d.next ? formatDay(d.next) : 'Soldée']), [1, 2, 3]);

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i += 1) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(120, 124, 132).text(`Page ${i} sur ${pages}`, width - 14, 290, { align: 'right' });
  }
  doc.save(`${report.file}.pdf`);
}
