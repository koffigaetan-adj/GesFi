import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addMonths, formatDay, today } from '../lib/money.js';

const HEAD = ['lu', 'ma', 'me', 'je', 've', 'sa', 'di'];

/**
 * Calendrier pour choisir le jour d'un rappel : on touche une date, et tous les jours de rappel s'allument.
 * Chaque semaine : value = jour de la semaine (1 = lundi). Chaque mois : value = jour du mois.
 */
export default function DayPicker({ frequency, value, onChange }) {
  const [month, setMonth] = useState(() => `${today().slice(0, 7)}-01`);
  const [year, mo] = month.split('-').map(Number);
  const blanks = (new Date(year, mo - 1, 1).getDay() + 6) % 7;
  const days = new Date(year, mo, 0).getDate();
  const weekly = frequency === 'weekly';
  return (
    <div className="day-picker">
      <div className="month-year">
        <button type="button" className="icon-btn" aria-label="Mois précédent" onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft size={18} /></button>
        <strong>{formatDay(month, { month: 'long', year: 'numeric' })}</strong>
        <button type="button" className="icon-btn" aria-label="Mois suivant" onClick={() => setMonth(addMonths(month, 1))}><ChevronRight size={18} /></button>
      </div>
      <div className="day-grid">
        {HEAD.map((d) => <span key={d} aria-hidden="true">{d}</span>)}
        {Array.from({ length: blanks }, (_, i) => <span key={`vide${i}`} />)}
        {Array.from({ length: days }, (_, i) => {
          const date = i + 1;
          const weekday = ((blanks + i) % 7) + 1;
          // Un jour absent d'un mois court (le 31) tombe sur son dernier jour.
          const chosen = weekly ? weekday === value : date === Math.min(value, days);
          const iso = `${month.slice(0, 8)}${String(date).padStart(2, '0')}`;
          return (
            <button key={iso} type="button" aria-label={formatDay(iso, { weekday: 'long', day: 'numeric', month: 'long' })} aria-pressed={chosen} data-today={iso === today()} onClick={() => onChange(weekly ? weekday : date)}>
              {date}
            </button>
          );
        })}
      </div>
    </div>
  );
}
