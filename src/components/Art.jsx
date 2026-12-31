/**
 * Petites scènes animées, une par page, dans le même esprit que l'écran de connexion :
 * traits blancs sur la couleur choisie, pièces jaunes. Les mouvements sont dans styles.css.
 */
const coin = (cx, cy, className, r = 7) => <circle className={`art-coin ${className}`} cx={cx} cy={cy} r={r} />;

const SCENES = {
  // Aperçu : les pièces tombent sur des piles qui montent.
  '/': (
    <>
      <path className="s" d="M10 72h100" />
      {[24, 52, 80].map((x, i) => (
        <g key={x} className={`grow d${i}`}>
          {Array.from({ length: i + 2 }, (_, n) => <rect key={n} className="art-stack" x={x} y={62 - n * 10} width="18" height="8" rx="4" />)}
        </g>
      ))}
      {coin(33, 12, 'drop')}
      {coin(61, 10, 'drop d1')}
      {coin(89, 8, 'drop d2')}
    </>
  ),
  // Comptes : une pièce entre dans le portefeuille.
  '/comptes': (
    <>
      {coin(60, 10, 'drop', 10)}
      <g className="bob">
        <rect className="art-fill" x="28" y="30" width="64" height="44" rx="10" />
        <path className="s" d="M36 30l36-12 6 12" />
        <rect className="art-hole" x="70" y="44" width="22" height="16" rx="6" />
        <circle className="art-coin" cx="78" cy="52" r="3" />
      </g>
    </>
  ),
  // Opérations : l'argent entre et sort.
  '/operations': (
    <>
      <path className="s flow" d="M16 26h88" />
      <path className="s" d="M94 17l10 9-10 9" />
      <path className="s flow back" d="M104 56H16" />
      <path className="s" d="M26 47l-10 9 10 9" />
      {coin(20, 26, 'go')}
      {coin(100, 56, 'come')}
    </>
  ),
  // Prévu : le calendrier qui revient chaque mois.
  '/prevu': (
    <>
      <rect className="s" x="26" y="16" width="56" height="54" rx="9" />
      <path className="s" d="M26 32h56M40 9v13M68 9v13" />
      {[0, 1, 2, 3, 4, 5].map((i) => <rect key={i} className={`art-day d${i}`} x={35 + (i % 3) * 15} y={40 + Math.floor(i / 3) * 14} width="8" height="8" rx="2" />)}
      <g className="spin">
        <circle className="art-hole" cx="88" cy="60" r="17" />
        <path className="art-line" d="M80 56a9 9 0 0 1 16 0M96 64a9 9 0 0 1-16 0M96 50v7h-7M80 70v-7h7" />
      </g>
    </>
  ),
  // Dettes : le reçu se coche quand il est réglé.
  '/dettes': (
    <>
      <path className="s" d="M36 10h48v62l-8-6-8 6-8-6-8 6-8-6-8 6z" />
      <path className="s write" pathLength="1" d="M46 24h28" />
      <path className="s write d1" pathLength="1" d="M46 36h28" />
      <path className="s write d2" pathLength="1" d="M46 48h16" />
      {coin(14, 58, 'pay', 9)}
      <g className="stamp">
        <circle className="art-ok" cx="84" cy="18" r="13" />
        <path className="art-tick" d="M78 18l5 5 8-10" />
      </g>
    </>
  ),
  // Pointage : la loupe passe sur chaque ligne et la coche.
  '/pointage': (
    <>
      {[18, 40, 62].map((y, i) => (
        <g key={y}>
          <path className="s" d={`M14 ${y}h56`} />
          <path className={`art-tick ok d${i}`} d={`M82 ${y}l5 5 9-11`} />
        </g>
      ))}
      <g className="scan">
        <circle className="art-glass" cx="36" cy="20" r="12" />
        <path className="s" d="M45 29l10 10" />
      </g>
    </>
  ),
  // Notes : les lignes s'écrivent sur la page.
  '/notes': (
    <>
      <rect className="s" x="30" y="10" width="54" height="62" rx="9" />
      <path className="s write" pathLength="1" d="M42 27h30" />
      <path className="s write d1" pathLength="1" d="M42 41h30" />
      <path className="s write d2" pathLength="1" d="M42 55h18" />
      {coin(92, 58, 'drop', 9)}
    </>
  ),
  // Réglages : les engrenages tournent.
  '/reglages': (
    <>
      <g className="spin"><circle className="art-gear" cx="46" cy="42" r="20" /><circle className="s" cx="46" cy="42" r="7" /></g>
      <g className="spin back"><circle className="art-gear small" cx="83" cy="24" r="12" /><circle className="art-coin" cx="83" cy="24" r="4" /></g>
    </>
  ),
};

export default function Art({ page }) {
  return <svg className="art" viewBox="0 0 120 80" aria-hidden="true">{SCENES[page]}</svg>;
}
