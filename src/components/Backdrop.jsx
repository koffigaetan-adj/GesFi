import { Landmark, PiggyBank, ReceiptText, Smartphone } from 'lucide-react';

/** Fond animé de la connexion sur téléphone : les mêmes éléments que la scène, derrière la carte. */
export default function Backdrop() {
  return (
    <div className="backdrop" aria-hidden="true">
      <span className="orb a" />
      <span className="orb b" />
      {[Landmark, PiggyBank, Smartphone, ReceiptText].map((Icon, i) => (
        <span key={i} className={`float f${i}`}><Icon size={26} strokeWidth={1.8} /></span>
      ))}
      {Array.from({ length: 7 }, (_, i) => <i key={i} className={`rise r${i}`} />)}
    </div>
  );
}
