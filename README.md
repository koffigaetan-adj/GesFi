# GesFi

Gestion personnelle : comptes et sous-comptes entrées, sorties, virements,
épargne, dettes à échéances et pointage hebdomadaire. Multi-utilisateur : chacun ne voit
que ses données, et aucune donnée n'est préremplie.

## Ce qu'il faut créer

### 1. La base de données (Neon)
1. Sur [neon.com](https://neon.com), créez un projet (région Europe).
2. Ouvrez **SQL Editor**, collez tout le contenu de [`database/tables.sql`](database/tables.sql) et exécutez.
3. Dans **Connect**, copiez la chaîne **Pooled connection** : c'est `DATABASE_URL`.

### 2. L'envoi des e-mails
Nécessaire pour la confirmation d'inscription et le mot de passe oublié. Avec Gmail :
activez la validation en deux étapes du compte Google, créez un **mot de passe d'application**,
puis renseignez `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_USER=votre.adresse@gmail.com`,
`SMTP_PASS=` (le mot de passe d'application) et `MAIL_FROM=GesFi <votre.adresse@gmail.com>`.
Tout autre service SMTP convient.

### 3. Les variables d'environnement
Copiez `.env.example` en `.env` et remplissez-le. Le secret se génère avec :

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

## Lancer en local

Rien à créer : avec `DATABASE_URL` vide dans `.env`, une base Postgres embarquée démarre avec
l'application et garde les données dans `.data/`. Neon et l'e-mail ne servent que pour la mise en ligne.

```bash
npm install
npm run dev        # http://localhost:5173
```

Sans SMTP, les liens de confirmation s'affichent dans le terminal.
`npm run db:migrate` applique le schéma si vous n'utilisez pas le SQL Editor.

## Mettre en ligne (Vercel)

1. Importez le dépôt dans Vercel.
2. **Settings → Environment Variables** : ajoutez toutes les variables de `.env`,
   avec `BETTER_AUTH_URL` égale à l'adresse publique (ex. `https://mon-app.vercel.app`).
3. Déployez, puis créez votre compte dans l'application.

Sur téléphone : « Ajouter à l'écran d'accueil ». Une connexion internet est nécessaire.

## Environnements
| Branche | Vercel | Base Neon |
|---|---|---|
| `stage` | Preview (essais) | branche `stage` |
| `main` | Production | branche par défaut |

Chaque environnement a ses propres variables et son propre `BETTER_AUTH_SECRET`. Sur `stage`,
`BETTER_AUTH_URL` n'est pas nécessaire : l'adresse de la branche est détectée automatiquement.

## Sécurité
Mots de passe hachés (Better Auth), adresse e-mail à confirmer, double authentification
par application avec codes de secours, limitation des tentatives, sessions révocables,
cloisonnement des données par utilisateur jusque dans la base.

## Organisation
| Dossier | Contenu |
|---|---|
| `src/` | Interface React |
| `server/` | API (Hono), authentification, e-mails |
| `api/` | Point d'entrée Vercel |
| `database/tables.sql` | Schéma de la base |

## Rappels par e-mail et inscriptions

- `CRON_SECRET` : secret aléatoire, à créer dans Vercel (Production). Vercel appelle `/api/cron/reminders` chaque jour à 7 h UTC. Les tâches planifiées de Vercel ne tournent qu'en production.
- `ALLOWED_EMAILS` : adresses autorisées à s'inscrire, séparées par des virgules. Vide : tout le monde.

## Installer l'application

Depuis le navigateur : « Installer l'application » (Android, ordinateur) ou « Sur l'écran d'accueil » (iPhone). Disponible sur la version en ligne.
