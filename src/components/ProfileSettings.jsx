import { useState } from 'react';
import { authClient, must } from '../lib/auth.js';
import { AVATARS } from '../lib/avatars.js';
import Avatar from './Avatar.jsx';

export default function ProfileSettings({ ctx }) {
  const [chosen, setChosen] = useState(ctx.user.image || '');
  const choose = (id) => {
    const previous = chosen;
    setChosen(id);
    must(authClient.updateUser({ image: id }))
      .then(() => ctx.notify('Avatar enregistré'))
      .catch((err) => { setChosen(previous); ctx.fail(err); });
  };
  return (
    <section className="card">
      <h2>Mon avatar</h2>
      <div className="avatars" role="group" aria-label="Choisir un avatar">
        {AVATARS.map((a) => (
          <button key={a.id} type="button" aria-label={a.label} aria-pressed={chosen === a.id} onClick={() => choose(a.id)}>
            <Avatar id={a.id} size={64} />
          </button>
        ))}
      </div>
      {chosen && <button type="button" className="link" onClick={() => choose('')}>Revenir à mon initiale</button>}
    </section>
  );
}
