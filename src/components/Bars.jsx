import { useState } from 'react';
import { format } from '../lib/money.js';

/** Barres horizontales d'une seule teinte, chaque valeur écrite en clair. */
export function HBars({ rows, currency }) {
  const max = Math.max(...rows.map((r) => r.value), 1);
  const total = rows.reduce((s, r) => s + r.value, 0) || 1;
  return (
    <ul className="hbars">
      {rows.map((r) => (
        <li key={r.label}>
          <div>
            <span>{r.label} <small>{Math.round((r.value / total) * 100)} %</small></span>
            <strong className="num">{format(r.value, currency)}</strong>
          </div>
          <span className="track"><span style={{ width: `${(r.value / max) * 100}%` }} /></span>
        </li>
      ))}
    </ul>
  );
}

/** Entrées et sorties par mois, côte à côte sur la même échelle. */
export function MonthBars({ months, currency }) {
  const [active, setActive] = useState(months.length - 1);
  const max = Math.max(...months.flatMap((m) => [m.income, m.expense]), 1);
  const shown = months[active];
  return (
    <figure className="monthbars">
      <figcaption>
        <span className="key income">Entrées <strong className="num">{format(shown.income, currency)}</strong></span>
        <span className="key expense">Sorties <strong className="num">{format(shown.expense, currency)}</strong></span>
      </figcaption>
      <div className="columns">
        {months.map((m, i) => (
          <button key={m.key} type="button" aria-pressed={i === active} onClick={() => setActive(i)} onPointerEnter={() => setActive(i)} onFocus={() => setActive(i)}
            aria-label={`${m.long} : entrées ${format(m.income, currency)}, sorties ${format(m.expense, currency)}`}>
            <span className="pair">
              <span className="bar income" style={{ height: `${(m.income / max) * 100}%` }} />
              <span className="bar expense" style={{ height: `${(m.expense / max) * 100}%` }} />
            </span>
            <small>{m.short}</small>
          </button>
        ))}
      </div>
    </figure>
  );
}
