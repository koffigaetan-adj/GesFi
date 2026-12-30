import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

/**
 * Menu qui se déploie depuis le bouton burger, en haut à droite. Basé sur <dialog> :
 * focus piégé et touche Échap gérés par le navigateur.
 */
export default function BurgerMenu({ onClose, children }) {
  const ref = useRef(null);
  const [closing, setClosing] = useState(false);
  useEffect(() => {
    if (!ref.current.open) ref.current.showModal();
  }, []);
  // La fermeture attend la fin de l'animation de repli.
  const close = () => setClosing(true);

  return (
    <dialog
      ref={ref}
      className="burger-menu"
      aria-label="Menu"
      data-closing={closing || undefined}
      onCancel={(e) => { e.preventDefault(); close(); }}
      onMouseDown={(e) => e.target === ref.current && close()}
      onAnimationEnd={(e) => closing && e.target === ref.current && onClose()}
    >
      <div>
        <button type="button" className="icon-btn burger-close" onClick={close} aria-label="Fermer"><X size={24} /></button>
        <nav className="side-group">{children(close)}</nav>
      </div>
    </dialog>
  );
}
