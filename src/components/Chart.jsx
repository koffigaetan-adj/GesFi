import { useEffect, useRef, useState } from 'react';
import { format, formatDay } from '../lib/money.js';

const H = 190;
const PAD = { top: 14, bottom: 26, left: 8, right: 8 };

/** Courbe d'évolution (une seule série) avec réticule, infobulle et tableau. */
export function Chart({ points, currency, label }) {
  const box = useRef(null);
  const [width, setWidth] = useState(320);
  const [hover, setHover] = useState(null);

  useEffect(() => {
    const observer = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);

  if (points.length < 2)
    return <div ref={box} className="hint">La courbe apparaîtra après votre première semaine de suivi.</div>;

  const values = points.map((p) => p.value);
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) { min -= 1; max += 1; }
  const x = (i) => PAD.left + (i * (width - PAD.left - PAD.right)) / (points.length - 1);
  const y = (v) => PAD.top + ((max - v) * (H - PAD.top - PAD.bottom)) / (max - min);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.value)}`).join('');
  const active = hover ?? points.length - 1;
  const move = (e) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    const i = Math.round(((px - PAD.left) / (width - PAD.left - PAD.right)) * (points.length - 1));
    setHover(Math.max(0, Math.min(points.length - 1, i)));
  };

  return (
    <figure className="chart" ref={box}>
      <figcaption>
        <span>{formatDay(points[active].date)}</span>
        <strong className="num">{format(points[active].value, currency)}</strong>
      </figcaption>
      <svg width={width} height={H} role="img" aria-label={label} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setHover(null)}>
        {[max, (max + min) / 2, min].map((v) => <line key={v} className="grid" x1="0" x2={width} y1={y(v)} y2={y(v)} />)}
        <path className="area" d={`${line}L${x(points.length - 1)},${H - PAD.bottom}L${x(0)},${H - PAD.bottom}Z`} />
        <path className="line" pathLength="1" d={line} />
        {hover !== null && <line className="cross" x1={x(active)} x2={x(active)} y1={PAD.top} y2={H - PAD.bottom} />}
        <circle className="dot" cx={x(active)} cy={y(points[active].value)} r="5" />
        <text x="0" y={H - 6}>{formatDay(points[0].date, { day: 'numeric', month: 'short' })}</text>
        <text x={width} y={H - 6} textAnchor="end">{formatDay(points.at(-1).date, { day: 'numeric', month: 'short' })}</text>
      </svg>
      <details>
        <summary>Voir les chiffres</summary>
        <table>
          <tbody>
            {[...points].reverse().map((p) => (
              <tr key={p.date}><td>{formatDay(p.date)}</td><td className="num">{format(p.value, currency)}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
