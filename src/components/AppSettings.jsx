import { useEffect, useState } from 'react';
import { MonitorDown } from 'lucide-react';
import { canInstall, install, isInstalled } from '../lib/install.js';

/** Installation depuis le navigateur : l'application a alors son icône, comme les autres. */
export default function AppSettings() {
  const [ready, setReady] = useState(canInstall);
  useEffect(() => {
    const update = () => setReady(canInstall());
    addEventListener('gesfi-install', update);
    return () => removeEventListener('gesfi-install', update);
  }, []);
  return (
    <section className="card">
      <h2>Application</h2>
      {isInstalled() ? (
        <p className="hint">GesFi est installée sur cet appareil.</p>
      ) : ready ? (
        <button type="button" className="btn btn-primary" onClick={install}><MonitorDown size={18} />Installer GesFi</button>
      ) : (
        <p className="hint">
          Pour l’installer avec son icône : sur iPhone, Safari, bouton Partager puis « Sur l’écran d’accueil ».
          Sur Android ou ordinateur, menu du navigateur puis « Installer l’application ».
        </p>
      )}
    </section>
  );
}
