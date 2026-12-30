import { createAuthClient } from 'better-auth/react';
import { twoFactorClient } from 'better-auth/client/plugins';

export const authClient = createAuthClient({ plugins: [twoFactorClient()] });

const MESSAGES = {
  INVALID_EMAIL_OR_PASSWORD: 'Adresse e-mail ou mot de passe incorrect.',
  EMAIL_NOT_VERIFIED: 'Adresse non confirmée : un nouveau lien vient de vous être envoyé.',
  USER_ALREADY_EXISTS: 'Un compte existe déjà avec cette adresse.',
  PASSWORD_TOO_SHORT: 'Mot de passe trop court (10 caractères minimum).',
  INVALID_PASSWORD: 'Mot de passe incorrect.',
  INVALID_TOKEN: 'Ce lien a expiré. Refaites une demande.',
  INVALID_CODE: 'Code incorrect.',
  INVALID_TWO_FACTOR_COOKIE: 'Délai dépassé : reconnectez-vous.',
  INVALID_BACKUP_CODE: 'Code de secours incorrect.',
  SESSION_EXPIRED: 'Pour cette action, reconnectez-vous d’abord.',
  SESSION_NOT_FRESH: 'Pour cette action, déconnectez-vous puis reconnectez-vous.',
};

/** Better Auth renvoie { data, error } : on lève une erreur lisible en français. */
export async function must(promise) {
  const { data, error } = await promise;
  if (!error) return data;
  if (error.status === 429) throw new Error('Trop de tentatives. Patientez une minute.');
  throw new Error(MESSAGES[error.code] || error.message || 'Une erreur est survenue.');
}
