import { useState } from 'react';
import { Camera } from 'lucide-react';
import { api } from '../lib/api.js';
import { ConfirmButton } from './ui.jsx';

const MAX = 500_000; // caractères : environ 370 Ko d'image

/** Réduit la photo avant envoi : un reçu reste lisible à 1200 px. */
async function shrink(file) {
  const image = await createImageBitmap(file).catch(() => {
    throw new Error('Cette image n’est pas lisible.');
  });
  for (let side = 1200; side >= 500; side -= 200) {
    const scale = Math.min(1, side / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL('image/jpeg', 0.6);
    if (data.length <= MAX) return data;
  }
  throw new Error('Cette image est trop lourde.');
}

export const sendReceipt = (operationId, data) => api('PUT', `/operations/${operationId}/receipt`, { data });

export default function ReceiptField({ operation, value, onChange, ctx }) {
  const [saved, setSaved] = useState(!!operation?.has_receipt);
  const [shown, setShown] = useState('');
  const [error, setError] = useState('');
  const choose = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setError('');
    shrink(file).then(onChange).catch((err) => setError(err.message));
  };
  const show = () => api('GET', `/operations/${operation.id}/receipt`).then((r) => setShown(r.data)).catch(ctx.fail);
  const remove = () =>
    ctx.act(() => api('DELETE', `/operations/${operation.id}/receipt`), () => { setSaved(false); setShown(''); }).catch(ctx.fail);
  const image = value || shown;

  return (
    <div className="receipt">
      <label className="btn btn-quiet">
        <Camera size={16} />
        {value || saved ? 'Changer la photo du reçu' : 'Joindre la photo du reçu'}
        <input type="file" accept="image/*" className="sr-only" onChange={choose} />
      </label>
      {saved && !image && <button type="button" className="btn btn-quiet" onClick={show}>Voir le reçu</button>}
      {image && <img src={image} alt="Reçu" />}
      {saved && <ConfirmButton onConfirm={remove}>Retirer le reçu</ConfirmButton>}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
