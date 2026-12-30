import { useState } from 'react';
import { BANKS } from '../data/banks.js';

/** Logo de la banque du compte ; à défaut (ou si l'image ne charge pas), ses initiales. */
export default function WalletLogo({ wallet, small }) {
  const [failed, setFailed] = useState('');
  const logo = BANKS[wallet.bank]?.logo;
  const initials = wallet.name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  const hue = [...wallet.name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  const className = `wlogo ${small ? 'small' : ''}`;
  if (logo && failed !== logo)
    return (
      <span className={`${className} image`}>
        {/* no-referrer : le site du logo n'apprend pas d'où vient la demande */}
        <img src={logo} alt="" referrerPolicy="no-referrer" onError={() => setFailed(logo)} />
      </span>
    );
  return <span className={className} style={{ '--hue': hue }} aria-hidden="true">{initials}</span>;
}
