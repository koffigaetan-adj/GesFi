import { useState } from 'react';

/** Animation d'ouverture : le G se dessine, sa barre arrive, puis l'écran s'efface. */
export default function Intro() {
  const [done, setDone] = useState(false);
  if (done) return null;
  return (
    <div className="intro" aria-hidden="true" onAnimationEnd={(e) => e.target === e.currentTarget && setDone(true)}>
      <svg viewBox="0 0 512 512">
        <path className="intro-g" pathLength="1" d="M345 171A122 122 0 1 0 378 256" />
        <path className="intro-bar" pathLength="1" d="M378 256H266" />
      </svg>
      <p>Ges<b>Fi</b></p>
    </div>
  );
}
