/** Floute son contenu quand « on » est vrai ; les lecteurs d'écran ne le lisent pas non plus. */
export default function Blur({ on, children }) {
  if (!on) return children;
  return (
    <span className="blurred">
      <span aria-hidden="true" inert="">{children}</span>
      <span className="sr-only">Somme masquée</span>
    </span>
  );
}
