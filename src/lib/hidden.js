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
  const toggle = (id) => {
    const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
    localStorage.setItem(key, JSON.stringify(next));
    setIds(next);
  };
  return { isHidden: (id) => ids.includes(id), toggle };
}
