/**
 * Animation de l'écran de connexion : banque, mobile money et épargne alimentent GesFi,
 * qui règle ensuite une dette. Un cycle dure 6 secondes (réglé dans styles.css).
 */
const node = (x, y, label, icon) => (
  <g transform={`translate(${x} ${y})`}>
    <rect className="tile-bg" x="-34" y="-30" width="68" height="60" rx="14" />
    {icon}
    <text y="46">{label}</text>
  </g>
);

const PATHS = {
  bank: 'M76 52 C120 52 120 112 148 118',
  mobile: 'M76 182 C120 182 120 138 148 130',
  savings: 'M284 52 C240 52 240 112 212 118',
  debt: 'M212 130 C240 138 240 182 284 182',
};

export default function Scene() {
  return (
    <svg className="scene" viewBox="0 0 360 240" aria-hidden="true">
      {Object.entries(PATHS).map(([name, d]) => <path key={name} className="flow" d={d} />)}

      {/* Les pièces suivent les liens : trois entrent, une sort vers la dette. */}
      {Object.entries(PATHS).map(([name, d]) => (
        <circle key={name} className={`coin ${name}`} r="7" style={{ offsetPath: `path('${d}')` }} />
      ))}

      {node(42, 52, 'Banque', (
        <g className="ink">
          <path d="M-18 -6 0 -18 18 -6z" />
          <path d="M-14 -2h5v14h-5zM-2.5 -2h5v14h-5zM9 -2h5v14h-5zM-18 14h36v4h-36z" />
        </g>
      ))}
      {node(42, 182, 'Mobile money', (
        <g>
          <rect className="stroke" x="-11" y="-19" width="22" height="38" rx="5" />
          <path className="stroke" d="M-4 12h8" />
        </g>
      ))}
      {node(318, 52, 'Épargne', (
        <g className="ink">
          <ellipse cx="0" cy="1" rx="18" ry="13" />
          <path d="M-12 10h6v8h-6zM6 10h6v8H6zM12 -10l8 -5-2 10z" />
          <path className="slot" d="M-6 -7h10" />
        </g>
      ))}
      <g className="debt">
        {node(318, 182, 'Dettes', (
          <g>
            <path className="stroke" d="M-12 -19h24v36l-6-4-6 4-6-4-6 4zM-5 -9h10M-5 -1h10" />
            <g className="paid">
              <circle cx="14" cy="-18" r="10" />
              <path d="M9 -18l4 4 7-8" />
            </g>
          </g>
        ))}
      </g>

      {/* GesFi au centre : tout est rassemblé, le total monte. */}
      <g className="hub">
        <circle className="pulse" cx="180" cy="124" r="44" />
        <rect className="hub-bg" x="140" y="86" width="80" height="76" rx="18" />
        <g className="mark" transform="translate(180 124) scale(.19) translate(-256 -256)">
          <path d="M345 171A122 122 0 1 0 378 256" />
          <path className="bar" d="M378 256H266" />
        </g>
      </g>
    </svg>
  );
}
