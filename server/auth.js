import { betterAuth } from 'better-auth';
import { twoFactor } from 'better-auth/plugins';
import { pool } from './db.js';
import { sendActionMail } from './mail.js';

const secret = process.env.BETTER_AUTH_SECRET;
if (!secret || secret.length < 32) throw new Error('BETTER_AUTH_SECRET manquant ou trop court (32 caractères minimum)');

// Sur une branche de prévisualisation (stage), Vercel fournit l'adresse stable de la branche.
const vercelHost =
  process.env.VERCEL_ENV === 'preview' ? process.env.VERCEL_BRANCH_URL : process.env.VERCEL_PROJECT_PRODUCTION_URL;
const baseURL = process.env.BETTER_AUTH_URL || (vercelHost ? `https://${vercelHost}` : 'http://localhost:5173');

export const auth = betterAuth({
  appName: 'GesFi',
  baseURL,
  secret,
  database: pool,
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    minPasswordLength: 10,
    maxPasswordLength: 128,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: ({ user, url }) =>
      sendActionMail({
        to: user.email,
        name: user.name,
        subject: 'Réinitialiser votre mot de passe',
        intro: 'Vous avez demandé un nouveau mot de passe pour votre compte GesFi.',
        label: 'Choisir un nouveau mot de passe',
        url,
      }),
  },
  emailVerification: {
    sendOnSignUp: true,
    sendOnSignIn: true,
    autoSignInAfterVerification: true,
    sendVerificationEmail: ({ user, url }) =>
      sendActionMail({
        to: user.email,
        name: user.name,
        subject: 'Confirmez votre adresse e-mail',
        intro: 'Bienvenue sur GesFi. Confirmez votre adresse pour activer votre compte.',
        label: 'Confirmer mon adresse',
        url,
      }),
  },
  user: { deleteUser: { enabled: true } },
  session: { expiresIn: 60 * 60 * 24 * 14, updateAge: 60 * 60 * 24 },
  // En base : en serverless, un compteur en mémoire serait remis à zéro à chaque instance.
  rateLimit: { enabled: true, storage: 'database', window: 60, max: 100 },
  advanced: { ipAddress: { ipAddressHeaders: ['x-forwarded-for'] } },
  plugins: [twoFactor({ issuer: 'GesFi' })],
});
