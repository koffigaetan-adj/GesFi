import { useState } from 'react';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { monthOption, today } from '../lib/money.js';

const MONTHS = Array.from({ length: 12 }, (_, i) => new Intl.DateTimeFormat('fr-FR', { month: 'short' }).format(new Date(2000, i, 15)));

/** Calendrier de mois : le champ « mois » du navigateur n'existe pas partout. */
export default function MonthPicker({ value, onChange, min = '2000-01', max = '2070-12', label, allLabel }) {
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(0);
  const toggle = () => {
    setYear(Number((value || today()).slice(0, 4)));
    setOpen(!open);
  };
  const choose = (month) => {
    onChange(month);
    setOpen(false);
  };
  return (
    <div className="month-picker">
      <button type="button" className="month-value" onClick={toggle} aria-expanded={open} aria-label={`${label} : ${value ? monthOption(value)[1] : allLabel}`}>
        <span>{value ? monthOption(value)[1] : allLabel}</span>
        <Calendar size={18} />
      </button>
      {open && (
        <div className="month-panel">
          <div className="month-year">
            <button type="button" className="icon-btn" aria-label="Année précédente" disabled={year <= Number(min.slice(0, 4))} onClick={() => setYear(year - 1)}><ChevronLeft size={18} /></button>
            <strong>{year}</strong>
            <button type="button" className="icon-btn" aria-label="Année suivante" disabled={year >= Number(max.slice(0, 4))} onClick={() => setYear(year + 1)}><ChevronRight size={18} /></button>
          </div>
          <div className="month-grid">
            {MONTHS.map((name, i) => {
              const month = `${year}-${String(i + 1).padStart(2, '0')}`;
              return (
                <button key={month} type="button" aria-label={monthOption(month)[1]} aria-pressed={month === value} disabled={month < min || month > max} onClick={() => choose(month)}>
                  {name}
                </button>
              );
            })}
          </div>
          {allLabel && <button type="button" className="link" onClick={() => choose('')}>{allLabel}</button>}
        </div>
      )}
    </div>
  );
}
