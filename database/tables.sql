-- GesFi : création de toutes les tables.
-- Neon > SQL Editor > choisissez la branche (stage, puis production) > collez TOUT ce fichier > Run.
-- Peut être relancé sans risque : rien n'est supprimé, seul ce qui manque est ajouté.

-- GesFi : schéma complet. À exécuter une fois sur une base Neon vide
-- (SQL Editor de Neon, ou `npm run db:migrate`). Ré-exécutable sans risque.
-- Aucune donnée n'est insérée : chaque utilisateur crée ses propres comptes.

-- ───────── Authentification (Better Auth) ─────────
create table if not exists "user" ("id" text not null primary key, "name" text not null, "email" text not null unique, "emailVerified" boolean not null, "image" text, "createdAt" timestamptz default current_timestamp not null, "updatedAt" timestamptz default current_timestamp not null, "twoFactorEnabled" boolean);
create table if not exists "session" ("id" text not null primary key, "expiresAt" timestamptz not null, "token" text not null unique, "createdAt" timestamptz default current_timestamp not null, "updatedAt" timestamptz not null, "ipAddress" text, "userAgent" text, "userId" text not null references "user" ("id") on delete cascade);
create table if not exists "account" ("id" text not null primary key, "accountId" text not null, "providerId" text not null, "userId" text not null references "user" ("id") on delete cascade, "accessToken" text, "refreshToken" text, "idToken" text, "accessTokenExpiresAt" timestamptz, "refreshTokenExpiresAt" timestamptz, "scope" text, "password" text, "createdAt" timestamptz default current_timestamp not null, "updatedAt" timestamptz not null);
create table if not exists "verification" ("id" text not null primary key, "identifier" text not null, "value" text not null, "expiresAt" timestamptz not null, "createdAt" timestamptz default current_timestamp not null, "updatedAt" timestamptz default current_timestamp not null);
create table if not exists "twoFactor" ("id" text not null primary key, "secret" text not null, "backupCodes" text not null, "userId" text not null references "user" ("id") on delete cascade, "verified" boolean, "failedVerificationCount" integer, "lockedUntil" timestamptz);
create table if not exists "rateLimit" ("id" text not null primary key, "key" text not null unique, "count" integer not null, "lastRequest" bigint not null);
create index if not exists "session_userId_idx" on "session" ("userId");
create index if not exists "account_userId_idx" on "account" ("userId");
create index if not exists "verification_identifier_idx" on "verification" ("identifier");
create index if not exists "twoFactor_secret_idx" on "twoFactor" ("secret");
create index if not exists "twoFactor_userId_idx" on "twoFactor" ("userId");

-- ───────── Finances ─────────
-- Les clés étrangères composites (id, user_id) interdisent, au niveau de la base,
-- de rattacher une ligne aux données d'un autre utilisateur.
create table if not exists user_settings (
  user_id text primary key references "user"(id) on delete cascade,
  xof_per_eur numeric(12,3) not null default 655.957 check (xof_per_eur > 0),
  display_currency text not null default 'EUR' check (display_currency in ('EUR','XOF'))
);

-- Rappel de pointage : jour de semaine (1 = lundi … 7 = dimanche) ou jour du mois (1 à 31).
alter table user_settings add column if not exists check_frequency text not null default 'weekly' check (check_frequency in ('weekly','monthly','off'));
alter table user_settings add column if not exists check_day smallint not null default 7 check (check_day between 1 and 31);

-- Un « wallet » est un compte (ou un sous-compte si parent_id est rempli).
create table if not exists wallet (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references "user"(id) on delete cascade,
  parent_id uuid,
  name text not null,
  currency text not null check (currency in ('EUR','XOF')),
  kind text not null check (kind in ('current','savings','cash','mobile')),
  initial_balance numeric(16,2) not null default 0,
  goal numeric(16,2) check (goal > 0),
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (parent_id, user_id) references wallet (id, user_id)
);

-- Le pays n'est plus suivi ; la banque est choisie dans la liste de src/data/banks.js (qui porte les logos).
alter table wallet drop column if exists country;
alter table wallet drop column if exists logo_url;
alter table wallet add column if not exists bank text not null default '';

-- Tontine : un compte où l'on cotise chaque mois, avec un mois de réception.
alter table wallet add column if not exists tontine jsonb;
alter table wallet drop constraint if exists wallet_kind_check;
alter table wallet add constraint wallet_kind_check check (kind in ('current','savings','cash','mobile','tontine'));

create table if not exists operation (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references "user"(id) on delete cascade,
  kind text not null check (kind in ('income','expense','transfer','adjustment')),
  wallet_id uuid not null,
  to_wallet_id uuid,
  amount numeric(16,2) not null,
  to_amount numeric(16,2),
  category text not null default '',
  label text not null default '',
  occurred_on date not null,
  created_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (wallet_id, user_id) references wallet (id, user_id),
  foreign key (to_wallet_id, user_id) references wallet (id, user_id),
  check (kind = 'adjustment' or amount > 0),
  check ((kind = 'transfer') = (to_wallet_id is not null)),
  check ((kind = 'transfer') = (to_amount is not null)),
  check (to_amount > 0),
  check (to_wallet_id <> wallet_id)
);

create table if not exists debt (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references "user"(id) on delete cascade,
  label text not null,
  creditor text not null default '',
  currency text not null check (currency in ('EUR','XOF')),
  note text not null default '',
  created_at timestamptz not null default now(),
  unique (id, user_id)
);

-- Une échéance est « payée » quand elle pointe vers une opération.
-- Supprimer l'opération rouvre donc automatiquement l'échéance.
create table if not exists installment (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references "user"(id) on delete cascade,
  debt_id uuid not null,
  due_date date not null,
  amount numeric(16,2) not null check (amount > 0),
  operation_id uuid references operation(id) on delete set null,
  foreign key (debt_id, user_id) references debt (id, user_id) on delete cascade
);

-- Historique des pointages : solde réel constaté et écart avec le solde calculé.
create table if not exists balance_check (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references "user"(id) on delete cascade,
  wallet_id uuid not null,
  checked_on date not null,
  balance numeric(16,2) not null,
  gap numeric(16,2) not null,
  operation_id uuid references operation(id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (wallet_id, user_id) references wallet (id, user_id) on delete cascade
);

create index if not exists wallet_user_idx on wallet (user_id);
create index if not exists operation_user_date_idx on operation (user_id, occurred_on desc);
create index if not exists operation_wallet_idx on operation (wallet_id);
create index if not exists operation_to_wallet_idx on operation (to_wallet_id);
create index if not exists debt_user_idx on debt (user_id);
create index if not exists installment_user_due_idx on installment (user_id, due_date);
create index if not exists installment_operation_idx on installment (operation_id);
create index if not exists balance_check_user_idx on balance_check (user_id, checked_on desc);

-- Jours d'avance du rappel avant une échéance de dette.
alter table user_settings add column if not exists remind_days smallint not null default 1 check (remind_days between 0 and 30);

-- Opérations qui reviennent chaque mois, à valider d'un clic.
create table if not exists recurring (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references "user"(id) on delete cascade,
  kind text not null check (kind in ('income','expense','transfer')),
  wallet_id uuid not null,
  to_wallet_id uuid,
  amount numeric(16,2) not null check (amount > 0),
  to_amount numeric(16,2) check (to_amount > 0),
  category text not null default '',
  label text not null default '',
  day_of_month smallint not null check (day_of_month between 1 and 31),
  next_due date not null,
  created_at timestamptz not null default now(),
  foreign key (wallet_id, user_id) references wallet (id, user_id) on delete cascade,
  foreign key (to_wallet_id, user_id) references wallet (id, user_id) on delete cascade,
  check ((kind = 'transfer') = (to_wallet_id is not null)),
  check ((kind = 'transfer') = (to_amount is not null))
);
create index if not exists recurring_user_idx on recurring (user_id);

-- Plafond mensuel par catégorie de dépense.
create table if not exists budget (
  user_id text not null references "user"(id) on delete cascade,
  category text not null,
  amount numeric(16,2) not null check (amount > 0),
  currency text not null check (currency in ('EUR','XOF')),
  primary key (user_id, category)
);

-- Date visée pour un objectif d'épargne.
alter table wallet add column if not exists goal_date date;

-- « owe » : je dois ; « owed » : on me doit.
alter table debt add column if not exists direction text not null default 'owe' check (direction in ('owe','owed'));

-- Rappels par e-mail (désactivés tant qu'on ne les demande pas), un envoi par jour au plus.
alter table user_settings add column if not exists email_reminders boolean not null default false;
alter table user_settings add column if not exists last_reminder date;

-- Photo d'un reçu, réduite par l'application avant envoi.
create table if not exists receipt (
  operation_id uuid primary key references operation(id) on delete cascade,
  user_id text not null references "user"(id) on delete cascade,
  data text not null,
  foreign key (operation_id, user_id) references operation (id, user_id) on delete cascade
);
create index if not exists receipt_user_idx on receipt (user_id);

-- Prêt ou emprunt : l'opération qui a fait sortir ou entrer l'argent.
alter table debt add column if not exists operation_id uuid references operation(id) on delete set null;

-- Frais d'un virement : supprimés avec lui.
alter table operation add column if not exists parent_id uuid references operation(id) on delete cascade;

-- Ordre d'affichage des comptes, choisi dans les Réglages. Les nouveaux comptes se placent à la fin.
alter table wallet add column if not exists position integer not null default 1000000;

-- Dollar américain : accepté partout, avec son taux (variable) et la somme d’origine d’une dépense.
alter table user_settings add column if not exists usd_per_eur numeric(12,4) not null default 1.07 check (usd_per_eur > 0);
alter table user_settings drop constraint if exists user_settings_display_currency_check;
alter table user_settings add constraint user_settings_display_currency_check check (display_currency in ('EUR','XOF','USD'));
alter table wallet drop constraint if exists wallet_currency_check;
alter table wallet add constraint wallet_currency_check check (currency in ('EUR','XOF','USD'));
alter table debt drop constraint if exists debt_currency_check;
alter table debt add constraint debt_currency_check check (currency in ('EUR','XOF','USD'));
alter table budget drop constraint if exists budget_currency_check;
alter table budget add constraint budget_currency_check check (currency in ('EUR','XOF','USD'));
alter table operation add column if not exists origin_amount numeric(16,2) check (origin_amount > 0);
alter table operation add column if not exists origin_currency text check (origin_currency in ('EUR','XOF','USD'));
alter table recurring add column if not exists origin_amount numeric(16,2) check (origin_amount > 0);
alter table recurring add column if not exists origin_currency text check (origin_currency in ('EUR','XOF','USD'));

-- Notes libres.
create table if not exists note (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references "user"(id) on delete cascade,
  title text not null default '',
  body text not null default '',
  pinned boolean not null default false,
  updated_at timestamptz not null default now()
);
create index if not exists note_user_idx on note (user_id);

-- Rythme d’une opération prévue : chaque semaine, mois ou année.
alter table recurring add column if not exists freq text not null default 'month' check (freq in ('week','month','year'));
