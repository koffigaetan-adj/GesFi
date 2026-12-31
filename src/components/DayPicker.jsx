import { useState } from 'react';
import { Calendar } from 'lucide-react';
import { WEEKDAYS } from '../lib/money.js';

/**
 * Choix du jour d'un rappel : le champ ouvre des cases, qui se referment dès qu'on en touche une.
 * Chaque semaine : lundi à dimanche (1 à 7). Chaque mois : le numéro du jour (1 à 31).
 */
export default function DayPicker({ frequency, value, onChange }) {
  const [open, setOpen] = useState(false);
  const weekly = frequency === 'weekly';
  const text = weekly ? `Chaque ${WEEKDAYS[value - 1].toLowerCase()}` : `Le ${value === 1 ? '1er' : value} de chaque mois`;
  const choices = weekly ? WEEKDAYS.map((name) => [name.slice(0, 3), name]) : Array.from({ length: 31 }, (_, i) => [i + 1, `Le ${i === 0 ? '1er' : i + 1}`]);
  return (
    <div>
      <button type="button" className="month-value" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={`Jour du pointage : ${text}`}>
        <span>{text}</span>
        <Calendar size={18} />
      </button>
      {open && (
        <div className="day-picker">
          <div className="day-grid">
            {choices.map(([short, name], i) => (
              <button key={name} type="button" aria-label={name} aria-pressed={value === i + 1} onClick={() => { onChange(i + 1); setOpen(false); }}>
                {short}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
