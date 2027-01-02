import { useState } from 'react';

/** Comptes dont les sommes sont masquées, retenus sur cet appareil. */
export function useHidden(userId) {
  const key = `gesfi-hidden-${userId}`;
  const [ids, setIds] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(key)) || [];
    } catch {
      return [];
    }
  });
  const save = (next) => {
    localStorage.setItem(key, JSON.stringify(next));
    setIds(next);
  };
  const toggle = (id) => save(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
  /** Masque ou affiche plusieurs comptes d'un coup. */
  const setMany = (list, hide) => save([...ids.filter((x) => !list.includes(x)), ...(hide ? list : [])]);
  return { isHidden: (id) => ids.includes(id), toggle, setMany };
}
