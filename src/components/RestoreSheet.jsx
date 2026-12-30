import { useState } from 'react';
import { api } from '../lib/api.js';
import { download, formatDay, today } from '../lib/money.js';
import { Alert, Sheet } from './ui.jsx';

export const saveBackup = (data) =>
  download(`gesfi-sauvegarde-${today()}.json`, JSON.stringify({ app: 'gesfi', date: today(), data }), 'application/json');

export default function RestoreSheet({ onClose, ctx }) {
  const [backup, setBackup] = useState(null);
  const [error, setError] = useState('');
  const choose = async (e) => {
    setError('');
    const file = e.target.files[0];
    if (!file) return;
    try {
      const content = JSON.parse(await file.text());
      if (content?.app !== 'gesfi' || !Array.isArray(content.data?.wallets)) throw new Error();
      setBackup(content);
    } catch {
      setError('Ce fichier n’est pas une sauvegarde GesFi.');
    }
  };
  const restore = () => ctx.act(() => api('POST', '/restore', backup), onClose).catch(ctx.fail);

  return (
    <Sheet title="Restaurer une sauvegarde" onClose={onClose}>
      <p>Choisissez un fichier « gesfi-sauvegarde ». Son contenu remplacera vos données actuelles.</p>
      <input type="file" accept=".json,application/json" onChange={choose} aria-label="Fichier de sauvegarde" />
      {error && <p className="error" role="alert">{error}</p>}
      {backup && (
        <Alert title="Remplacer vos données ?" action="Remplacer" onClose={() => setBackup(null)} onConfirm={restore}>
          <p>Sauvegarde du {backup.date ? formatDay(backup.date) : 'fichier choisi'} : {backup.data.wallets.length} compte(s), {backup.data.operations?.length || 0} opération(s).</p>
          <p>Vos données actuelles et les photos de reçus seront effacées.</p>
        </Alert>
      )}
    </Sheet>
  );
}
