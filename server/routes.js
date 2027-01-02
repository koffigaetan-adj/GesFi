import { Hono } from 'hono';
import { z } from 'zod';
import { auth } from './auth.js';
import { query, transaction } from './db.js';
import { BANKS } from '../src/data/banks.js';
import { addDays, convert } from '../src/lib/money.js';

export const data = new Hono();

class Refused extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

data.onError((err, c) => {
  if (err instanceof Refused) return c.json({ error: err.message }, err.status);
  if (err instanceof z.ZodError) return c.json({ error: 'Données invalides : vérifiez les champs.' }, 400);
  if (err instanceof SyntaxError) return c.json({ error: 'Requête illisible.' }, 400);
  // 23503 = clé étrangère, 23514 = contrainte check, 22P02/22003/22021 = valeur illisible ou trop grande
  if (['23503', '23514', '22P02', '22003', '22021'].includes(err.code)) return c.json({ error: 'Opération refusée : données incohérentes.' }, 400);
  console.error(err);
  return c.json({ error: 'Erreur du serveur. Réessayez.' }, 500);
});

data.use('*', async (c, next) => {
  if (c.req.method !== 'GET') {
    // Anti-CSRF : JSON obligatoire et même origine.
    const origin = c.req.header('origin');
    const host = c.req.header('x-forwarded-host') || c.req.header('host');
    if (origin && (URL.canParse(origin) ? new URL(origin).host : null) !== host) throw new Refused('Origine non autorisée', 403);
    if (!c.req.header('content-type')?.startsWith('application/json')) throw new Refused('Format non accepté', 415);
  }
  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  if (!session?.user.emailVerified) throw new Refused('Connexion requise', 401);
  c.set('uid', session.user.id);
  await next();
});

const id = z.string().uuid();
const currency = z.enum(['EUR', 'XOF', 'USD']);
const money = z.number().finite().min(-1e12).max(1e12).transform((n) => Math.round(n * 100) / 100);
const positive = money.refine((n) => n > 0);
const text = (max = 120) => z.string().trim().max(max);
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().startsWith(s));
// +1 jour de marge pour les fuseaux en avance sur UTC.
const pastDay = day.refine((s) => Date.parse(s) <= Date.now() + 86400000, 'future');

const body = async (c, schema) => schema.parse(await c.req.json());
const paramId = (c, name = 'id') => id.parse(c.req.param(name));
const found = (rows) => {
  if (!rows.length) throw new Refused('Élément introuvable', 404);
  return rows[0];
};
const ownWallet = async (q, uid, walletId) =>
  found(await q('select * from wallet where id = $1 and user_id = $2 for update', [walletId, uid]));

const cents = (n) => Math.round(n * 100) / 100;

/** Somme des opérations d'un compte jusqu'à une date, hors écarts de pointage. */
async function moves(q, walletId, upTo) {
  const [{ total }] = await q(
    `select coalesce(sum(case when to_wallet_id = $1 then to_amount when kind = 'income' then amount else -amount end), 0) as total
     from operation where (wallet_id = $1 or to_wallet_id = $1) and kind <> 'adjustment' and occurred_on <= $2`,
    [walletId, upTo],
  );
  return total;
}

/**
 * Un pointage fait foi : à sa date, le compte vaut le solde constaté. Après tout changement,
 * les écarts sont recalculés, pour qu'une dépense oubliée et ajoutée ensuite ne compte pas deux fois.
 */
async function reconcile(q, uid, ...walletIds) {
  for (const walletId of new Set(walletIds.filter(Boolean))) {
    const [wallet] = await q('select * from wallet where id=$1 and user_id=$2 for update', [walletId, uid]);
    if (!wallet) continue;
    const checks = await q('select * from balance_check where wallet_id=$1 order by checked_on, created_at', [walletId]);
    let applied = 0;
    for (const check of checks) {
      const gap = cents(check.balance - wallet.initial_balance - (await moves(q, walletId, check.checked_on)) - applied);
      applied = cents(applied + gap);
      let opId = check.operation_id;
      if (gap === 0 && opId) {
        await q('delete from operation where id=$1', [opId]);
        opId = null;
      } else if (gap !== 0 && opId) {
        await q('update operation set amount=$2 where id=$1', [opId, gap]);
      } else if (gap !== 0) {
        const [op] = await q(
          `insert into operation (user_id, kind, wallet_id, amount, category, label, occurred_on)
           values ($1,'adjustment',$2,$3,'Ajustement','Écart de pointage',$4) returning id`,
          [uid, walletId, gap, check.checked_on],
        );
        opId = op.id;
      }
      await q('update balance_check set gap=$2, operation_id=$3 where id=$1', [check.id, gap, opId]);
    }
  }
}

const SETTINGS_DEFAULT = { xof_per_eur: 655.957, usd_per_eur: 1.07, display_currency: 'EUR', check_frequency: 'weekly', check_day: 7, remind_days: 1, email_reminders: false };

// ───────── Lecture globale ─────────
data.get('/data', async (c) => {
  const uid = c.get('uid');
  const [wallets, operations, debts, installments, checks, recurring, budgets, settings] = await Promise.all(
    [
      'select * from wallet where user_id = $1 order by created_at',
      `select o.*, r.operation_id is not null as has_receipt from operation o
       left join receipt r on r.operation_id = o.id where o.user_id = $1 order by o.occurred_on desc, o.created_at desc`,
      'select * from debt where user_id = $1 order by created_at desc',
      'select * from installment where user_id = $1 order by due_date',
      'select * from balance_check where user_id = $1 order by checked_on desc, created_at desc',
      'select * from recurring where user_id = $1 order by next_due, created_at',
      'select category, amount, currency from budget where user_id = $1 order by category',
      'select xof_per_eur, usd_per_eur, display_currency, check_frequency, check_day, remind_days, email_reminders from user_settings where user_id = $1',
    ].map((sql) => query(sql, [uid])),
  );
  // Même précaution pour les notes : sans leur table (42P01), le reste s'affiche.
  const notes = await query('select id, title, body, pinned, updated_at from note where user_id = $1 order by pinned desc, updated_at desc', [uid])
    .catch((err) => { if (err.code === '42P01') return []; throw err; });
  // Tri ici plutôt qu'en SQL : une base pas encore mise à jour continue de s'afficher.
  wallets.sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  return c.json({ wallets, operations, debts, installments, checks, recurring, budgets, notes, settings: settings[0] || SETTINGS_DEFAULT });
});

// ───────── Comptes et sous-comptes ─────────
const walletFields = {
  name: text(60).min(1),
  bank: z.string().refine((v) => v === '' || Object.hasOwn(BANKS, v)),
  kind: z.enum(['current', 'savings', 'cash', 'mobile', 'tontine']),
  initial_balance: money,
  goal: positive.nullable(),
  goal_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
  tontine: z
    .object({
      amount: positive,
      // « months » = nombre de cotisations, quel que soit le rythme.
      freq: z.enum(['month', 'week', 'day']).default('month'),
      months: z.number().int().min(1).max(400),
      start: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])(-\d{2})?$/),
      take: z.number().int().min(1).max(400),
      day: z.number().int().min(1).max(31),
      before: z.number().int().min(0).max(400),
      received: z.boolean(),
    })
    .refine((t) => t.take <= t.months && t.before <= t.months && (t.freq === 'month') === (t.start.length === 7))
    .nullable()
    .default(null),
};

/** Pour une tontine, le solde de départ découle de ce qui a été versé et reçu avant le suivi. */
function withTontine(w) {
  if (w.kind !== 'tontine') return { ...w, tontine: null, goal_date: w.kind === 'savings' && w.goal ? w.goal_date : null };
  if (!w.tontine) throw new Refused('Renseignez la cotisation et la durée de la tontine.');
  const t = w.tontine;
  return { ...w, goal: null, goal_date: null, initial_balance: cents(t.before * t.amount - (t.received ? t.months * t.amount : 0)) };
}

// Part de tontine déjà ramassée, à verser sur un compte au moment d'enregistrer la tontine.
const deposit = z.object({ wallet_id: id, to_amount: positive.nullable(), date: pastDay }).nullable().default(null);

async function depositShare(q, uid, tontineId, w) {
  if (!w.deposit) return;
  if (!w.tontine) throw new Refused('Seule une tontine se verse ainsi.');
  const to = await ownWallet(q, uid, w.deposit.wallet_id);
  if (to.kind === 'tontine') throw new Refused('Choisissez un compte, pas une tontine.');
  if ((await q("select 1 from operation where wallet_id = $1 and kind = 'transfer'", [tontineId])).length)
    throw new Refused('La réception de cette tontine est déjà enregistrée.', 409);
  const total = cents(w.tontine.amount * w.tontine.months);
  const arrived = to.currency === w.currency ? total : w.deposit.to_amount;
  if (!arrived) throw new Refused('Indiquez le montant arrivé dans la devise du compte.');
  await q(
    `insert into operation (user_id, kind, wallet_id, to_wallet_id, amount, to_amount, category, label, occurred_on)
     values ($1,'transfer',$2,$3,$4,$5,'',$6,$7)`,
    [uid, tontineId, to.id, total, arrived, `Tontine reçue : ${w.name}`.slice(0, 120), w.deposit.date],
  );
  await reconcile(q, uid, to.id);
}

/** La part versée maintenant devient une opération : elle ne doit pas aussi être retirée du solde de départ. */
const unreceived = (w) => (w.deposit && w.tontine ? { ...w, tontine: { ...w.tontine, received: false } } : w);

data.post('/wallets', async (c) => {
  const uid = c.get('uid');
  const w = withTontine(unreceived(await body(c, z.object({ ...walletFields, currency, deposit, parent_id: id.nullable() }))));
  await transaction(async (q) => {
    if (w.parent_id) {
      const parent = await ownWallet(q, uid, w.parent_id);
      if (parent.parent_id) throw new Refused('Un sous-compte ne peut pas avoir de sous-compte.');
    }
    const [created] = await q(
      `insert into wallet (user_id, parent_id, name, bank, currency, kind, initial_balance, goal, tontine, goal_date)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`,
      [uid, w.parent_id, w.name, w.bank, w.currency, w.kind, w.initial_balance, w.goal, w.tontine, w.goal_date],
    );
    await depositShare(q, uid, created.id, w);
  });
  return c.json({ ok: true }, 201);
});

data.put('/wallets/order', async (c) => {
  const uid = c.get('uid');
  const { ids } = await body(c, z.object({ ids: z.array(id).min(1).max(500) }));
  await query(
    `update wallet w set position = x.rank from unnest($2::uuid[]) with ordinality as x(id, rank)
     where w.id = x.id and w.user_id = $1`,
    [uid, ids],
  );
  return c.json({ ok: true });
});

// La devise ne change que sur un compte sans historique : sinon les montants saisis perdraient leur sens.
data.put('/wallets/:id', async (c) => {
  const uid = c.get('uid');
  const walletId = paramId(c);
  const w = withTontine(unreceived(await body(c, z.object({ ...walletFields, currency, deposit, archived: z.boolean() }))));
  await transaction(async (q) => {
    const old = await ownWallet(q, uid, walletId);
    if (old.currency !== w.currency) {
      const used = await q(
        `select 1 from operation where wallet_id = $1 or to_wallet_id = $1
         union all select 1 from balance_check where wallet_id = $1 limit 1`,
        [walletId],
      );
      if (used.length) throw new Refused('Ce compte a déjà un historique : sa devise ne peut plus changer.', 409);
    }
    if (w.archived && !old.archived) {
      const [{ total }] = await q(
        `select coalesce(sum(case when to_wallet_id = $1 then to_amount when kind in ('income','adjustment') then amount else -amount end), 0) as total
         from operation where wallet_id = $1 or to_wallet_id = $1`,
        [walletId],
      );
      if (cents(w.initial_balance + total) !== 0)
        throw new Refused('Il reste de l’argent sur ce compte : virez-le ailleurs avant d’archiver.', 409);
    }
    await q(
      `update wallet set name=$2, bank=$3, currency=$4, kind=$5, initial_balance=$6, goal=$7, archived=$8, tontine=$9, goal_date=$10 where id=$1`,
      [walletId, w.name, w.bank, w.currency, w.kind, w.initial_balance, w.goal, w.archived, w.tontine, w.goal_date],
    );
    await depositShare(q, uid, walletId, w);
    await reconcile(q, uid, walletId);
  });
  return c.json({ ok: true });
});

data.delete('/wallets/:id', async (c) => {
  const uid = c.get('uid');
  const walletId = paramId(c);
  await transaction(async (q) => {
    await ownWallet(q, uid, walletId);
    if ((await q('select 1 from wallet where parent_id = $1 limit 1', [walletId])).length)
      throw new Refused('Supprimez d’abord ses sous-comptes.', 409);
    if ((await q('select 1 from operation where wallet_id = $1 or to_wallet_id = $1 limit 1', [walletId])).length) {
      // Supprimer l'historique doit être demandé explicitement.
      if (c.req.query('history') !== '1') throw new Refused('Ce compte a un historique : archivez-le au lieu de le supprimer.', 409);
      // Les virements restent sur les autres comptes, en entrées ou sorties : leurs soldes ne bougent pas.
      await q(
        `update operation set kind='income', wallet_id=to_wallet_id, amount=to_amount, to_wallet_id=null, to_amount=null, category='Autre'
         where wallet_id=$1 and kind='transfer'`,
        [walletId],
      );
      await q(`update operation set kind='expense', to_wallet_id=null, to_amount=null, category='Autre' where to_wallet_id=$1`, [walletId]);
      await q('delete from balance_check where wallet_id=$1', [walletId]);
      await q('delete from operation where wallet_id=$1', [walletId]);
    }
    await q('delete from wallet where id = $1', [walletId]);
  });
  return c.json({ ok: true });
});

// ───────── Opérations ─────────
const operationSchema = z.object({
  kind: z.enum(['income', 'expense', 'transfer']),
  wallet_id: id,
  to_wallet_id: id.nullable(),
  amount: positive,
  to_amount: positive.nullable(),
  category: text(40),
  label: text(),
  occurred_on: pastDay,
  // Somme d'origine d'une sortie ou d'une entrée faite dans une autre devise que le compte.
  origin_amount: positive.nullable().default(null),
  origin_currency: currency.nullable().default(null),
});

const noTontine = (w) => {
  if (w.kind === 'tontine') throw new Refused('Une tontine ne bouge que par « Payer la cotisation » et « J’ai reçu ma part ».');
  return w;
};

async function operationValues(q, uid, op) {
  const from = await ownWallet(q, uid, op.wallet_id);
  if (op.kind !== 'transfer') noTontine(from);
  let toId = null;
  let toAmount = null;
  if (op.kind === 'transfer') {
    if (!op.to_wallet_id || op.to_wallet_id === op.wallet_id) throw new Refused('Choisissez un compte de destination différent.');
    const to = await ownWallet(q, uid, op.to_wallet_id);
    toId = to.id;
    toAmount = to.currency === from.currency ? op.amount : op.to_amount;
    if (!toAmount) throw new Refused('Indiquez le montant reçu dans la devise du compte de destination.');
  }
  const foreign = op.kind !== 'transfer' && op.origin_amount && op.origin_currency && op.origin_currency !== from.currency;
  return [op.kind, op.wallet_id, toId, op.amount, toAmount, op.category, op.label, op.occurred_on,
    foreign ? op.origin_amount : null, foreign ? op.origin_currency : null];
}

data.post('/operations', async (c) => {
  const uid = c.get('uid');
  const op = await body(c, operationSchema.extend({ id: id.optional(), fee: positive.nullable().default(null) }));
  await transaction(async (q) => {
    const [created] = await q(
      `insert into operation (id, user_id, kind, wallet_id, to_wallet_id, amount, to_amount, category, label, occurred_on, origin_amount, origin_currency)
       values (coalesce($1::uuid, gen_random_uuid()),$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) on conflict (id) do nothing returning id`,
      [op.id ?? null, uid, ...(await operationValues(q, uid, op))],
    );
    // Envoi répété : l'opération existe déjà, ses frais aussi.
    if (created && op.fee && op.kind === 'transfer') {
      noTontine(await ownWallet(q, uid, op.wallet_id));
      await q(
        `insert into operation (user_id, kind, wallet_id, amount, category, label, occurred_on, parent_id)
         values ($1,'expense',$2,$3,'Frais bancaires',$4,$5,$6)`,
        [uid, op.wallet_id, op.fee, `Frais : ${op.label || 'virement'}`.slice(0, 120), op.occurred_on, created.id],
      );
    }
    await reconcile(q, uid, op.wallet_id, op.to_wallet_id);
  });
  return c.json({ ok: true }, 201);
});

// Import d'un relevé bancaire : montant négatif = sortie, positif = entrée.
data.post('/operations/import', async (c) => {
  const uid = c.get('uid');
  const { wallet_id, rows } = await body(
    c,
    z.object({
      wallet_id: id,
      rows: z.array(z.object({ occurred_on: pastDay, amount: money.refine((n) => n !== 0), label: text() })).min(1).max(500),
    }),
  );
  await transaction(async (q) => {
    noTontine(await ownWallet(q, uid, wallet_id));
    await q(
      `insert into operation (user_id, kind, wallet_id, amount, category, label, occurred_on)
       select $1, case when x.amount > 0 then 'income' else 'expense' end, $2, abs(x.amount), 'Autre', x.label, x.occurred_on
       from jsonb_to_recordset($3::jsonb) as x(occurred_on date, amount numeric, label text)`,
      [uid, wallet_id, JSON.stringify(rows)],
    );
    await reconcile(q, uid, wallet_id);
  });
  return c.json({ ok: true }, 201);
});

// ───────── Reçus ─────────
const ownOperation = async (uid, opId) => found(await query('select id from operation where id=$1 and user_id=$2', [opId, uid]));

data.get('/operations/:id/receipt', async (c) => {
  const row = found(await query('select data from receipt where operation_id=$1 and user_id=$2', [paramId(c), c.get('uid')]));
  return c.json(row);
});

data.put('/operations/:id/receipt', async (c) => {
  const uid = c.get('uid');
  const opId = paramId(c);
  const r = await body(c, z.object({ data: z.string().max(600000).regex(/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/) }));
  await ownOperation(uid, opId);
  await query(
    'insert into receipt (operation_id, user_id, data) values ($1,$2,$3) on conflict (operation_id) do update set data = excluded.data',
    [opId, uid, r.data],
  );
  return c.json({ ok: true });
});

data.delete('/operations/:id/receipt', async (c) => {
  await query('delete from receipt where operation_id=$1 and user_id=$2', [paramId(c), c.get('uid')]);
  return c.json({ ok: true });
});

data.put('/operations/:id', async (c) => {
  const uid = c.get('uid');
  const opId = paramId(c);
  const op = await body(c, operationSchema);
  await transaction(async (q) => {
    const old = found(await q('select kind, wallet_id, to_wallet_id from operation where id=$1 and user_id=$2 for update', [opId, uid]));
    if (old.kind === 'adjustment') throw new Refused('Un ajustement de pointage se supprime, il ne se modifie pas.');
    if ((await q('select 1 from installment where operation_id = $1', [opId])).length)
      throw new Refused('Ce paiement est lié à une échéance : annulez-le depuis Dettes.', 409);
    await q(
      `update operation set kind=$3, wallet_id=$4, to_wallet_id=$5, amount=$6, to_amount=$7,
         category=$8, label=$9, occurred_on=$10, origin_amount=$11, origin_currency=$12 where id=$1 and user_id=$2`,
      [opId, uid, ...(await operationValues(q, uid, op))],
    );
    await reconcile(q, uid, old.wallet_id, old.to_wallet_id, op.wallet_id, op.to_wallet_id);
  });
  return c.json({ ok: true });
});

data.delete('/operations/:id', async (c) => {
  const uid = c.get('uid');
  const opId = paramId(c);
  await transaction(async (q) => {
    const op = found(await q('select * from operation where id=$1 and user_id=$2 for update', [opId, uid]));
    // Supprimer un écart, c'est annuler le pointage qui l'a créé.
    if (op.kind === 'adjustment') await q('delete from balance_check where operation_id=$1', [opId]);
    await q('delete from operation where id=$1', [opId]);
    await reconcile(q, uid, op.wallet_id, op.to_wallet_id);
  });
  return c.json({ ok: true });
});

// ───────── Opérations qui se répètent ─────────
const recurringSchema = operationSchema.omit({ occurred_on: true }).extend({ next_due: day, freq: z.enum(['week', 'month', 'year']).default('month'),
  // Jour voulu : « le 31 » reste le 31 même si la prochaine date tombe un 28.
  day_of_month: z.number().int().min(1).max(31).optional(),
});

async function recurringValues(q, uid, r) {
  // Mêmes contrôles qu'une opération (propriété des comptes, devises).
  const [kind, wallet, to, amount, toAmount, category, label, , originAmount, originCurrency] = await operationValues(q, uid, { ...r, occurred_on: r.next_due });
  return [kind, wallet, to, amount, toAmount, category, label, r.day_of_month ?? Number(r.next_due.slice(8)), r.next_due, originAmount, originCurrency, r.freq];
}

/** La fois d'après, selon le rythme. */
const followingDate = (r) =>
  r.freq === 'week' ? addDays(r.next_due, 7) : followingMonth(r.next_due, r.day_of_month, r.freq === 'year' ? 12 : 1);

/** Même jour, un ou douze mois plus tard ; le 31 devient le dernier jour des mois plus courts. */
function followingMonth(date, dayOfMonth, step) {
  const [y, m] = date.split('-').map(Number);
  const length = new Date(Date.UTC(y, m - 1 + step + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + step, Math.min(dayOfMonth, length))).toISOString().slice(0, 10);
}

data.post('/recurring', async (c) => {
  const uid = c.get('uid');
  const r = await body(c, recurringSchema);
  await transaction(async (q) => {
    await q(
      `insert into recurring (user_id, kind, wallet_id, to_wallet_id, amount, to_amount, category, label, day_of_month, next_due, origin_amount, origin_currency, freq)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [uid, ...(await recurringValues(q, uid, r))],
    );
  });
  return c.json({ ok: true }, 201);
});

data.put('/recurring/:id', async (c) => {
  const uid = c.get('uid');
  const recId = paramId(c);
  const r = await body(c, recurringSchema);
  await transaction(async (q) => {
    found(await q('select id from recurring where id=$1 and user_id=$2 for update', [recId, uid]));
    await q(
      `update recurring set kind=$3, wallet_id=$4, to_wallet_id=$5, amount=$6, to_amount=$7, category=$8, label=$9,
         day_of_month=$10, next_due=$11, origin_amount=$12, origin_currency=$13, freq=$14 where id=$1 and user_id=$2`,
      [recId, uid, ...(await recurringValues(q, uid, r))],
    );
  });
  return c.json({ ok: true });
});

data.delete('/recurring/:id', async (c) => {
  found(await query('delete from recurring where id=$1 and user_id=$2 returning id', [paramId(c), c.get('uid')]));
  return c.json({ ok: true });
});

// Valider (ou passer) le mois. "due" identifie le mois visé : un double clic ne compte qu'une fois.
data.post('/recurring/:id/confirm', async (c) => {
  const uid = c.get('uid');
  const recId = paramId(c);
  const p = await body(c, z.object({ due: day, paid_on: pastDay, skip: z.boolean() }));
  await transaction(async (q) => {
    const r = found(await q('select * from recurring where id=$1 and user_id=$2 for update', [recId, uid]));
    if (r.next_due !== p.due) throw new Refused('Déjà validé.', 409);
    if (!p.skip && (await q('select 1 from wallet where id in ($1,$2) and archived', [r.wallet_id, r.to_wallet_id])).length)
      throw new Refused('Le compte de cette opération est archivé : modifiez-la.', 409);
    if (!p.skip) {
      // Prévu dans une autre devise : conversion au taux du moment.
      let { amount } = r;
      if (r.origin_currency) {
        const wallet = await ownWallet(q, uid, r.wallet_id);
        const [settings] = await q('select * from user_settings where user_id=$1', [uid]);
        amount = cents(convert(r.origin_amount, r.origin_currency, wallet.currency, settings || SETTINGS_DEFAULT));
      }
      await q(
        `insert into operation (user_id, kind, wallet_id, to_wallet_id, amount, to_amount, category, label, occurred_on, origin_amount, origin_currency)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [uid, r.kind, r.wallet_id, r.to_wallet_id, amount, r.to_amount, r.category, r.label, p.paid_on, r.origin_amount, r.origin_currency],
      );
    }
    if (!p.skip) await reconcile(q, uid, r.wallet_id, r.to_wallet_id);
    await q('update recurring set next_due=$2 where id=$1', [recId, followingDate(r)]);
  });
  return c.json({ ok: true });
});

// ───────── Budgets ─────────
const category = text(40).min(1);

data.put('/budgets', async (c) => {
  const b = await body(c, z.object({ category, amount: positive, currency }));
  await query(
    `insert into budget (user_id, category, amount, currency) values ($1,$2,$3,$4)
     on conflict (user_id, category) do update set amount = excluded.amount, currency = excluded.currency`,
    [c.get('uid'), b.category, b.amount, b.currency],
  );
  return c.json({ ok: true });
});

data.post('/budgets/delete', async (c) => {
  const b = await body(c, z.object({ category }));
  await query('delete from budget where user_id=$1 and category=$2', [c.get('uid'), b.category]);
  return c.json({ ok: true });
});

// ───────── Dettes et échéances ─────────
const debtSchema = z.object({ label: text().min(1), creditor: text(60), note: text(500) });
const installmentSchema = z.object({ due_date: day, amount: positive });

data.post('/debts', async (c) => {
  const uid = c.get('uid');
  const d = await body(
    c,
    debtSchema.extend({
      currency,
      direction: z.enum(['owe', 'owed']).default('owe'),
      installments: z.array(installmentSchema).min(1).max(120),
      // Le compte par lequel l'argent est passé : sorti si on a prêté, entré si on a emprunté.
      loan: z.object({ wallet_id: id, amount: positive, date: pastDay }).nullable().default(null),
    }),
  );
  await transaction(async (q) => {
    const [debt] = await q(
      'insert into debt (user_id, label, creditor, currency, note, direction) values ($1,$2,$3,$4,$5,$6) returning id',
      [uid, d.label, d.creditor, d.currency, d.note, d.direction],
    );
    for (const i of d.installments)
      await q('insert into installment (user_id, debt_id, due_date, amount) values ($1,$2,$3,$4)', [
        uid, debt.id, i.due_date, i.amount,
      ]);
    if (d.loan) {
      const wallet = noTontine(await ownWallet(q, uid, d.loan.wallet_id));
      const owed = d.direction === 'owed';
      const [op] = await q(
        `insert into operation (user_id, kind, wallet_id, amount, category, label, occurred_on)
         values ($1,$2,$3,$4,$5,$6,$7) returning id`,
        [uid, owed ? 'expense' : 'income', wallet.id, d.loan.amount, owed ? 'Prêt' : 'Emprunt', d.label, d.loan.date],
      );
      await q('update debt set operation_id=$2 where id=$1', [debt.id, op.id]);
      await reconcile(q, uid, wallet.id);
    }
  });
  return c.json({ ok: true }, 201);
});

data.put('/debts/:id', async (c) => {
  const d = await body(c, debtSchema);
  found(
    await query('update debt set label=$3, creditor=$4, note=$5 where id=$1 and user_id=$2 returning id', [
      paramId(c), c.get('uid'), d.label, d.creditor, d.note,
    ]),
  );
  return c.json({ ok: true });
});

// Les paiements déjà faits restent dans l'historique des comptes.
data.delete('/debts/:id', async (c) => {
  const uid = c.get('uid');
  const debtId = paramId(c);
  await transaction(async (q) => {
    const debt = found(await q('select operation_id from debt where id=$1 and user_id=$2 for update', [debtId, uid]));
    // Sans aucun paiement, c'est une erreur de saisie : le prêt ou l'emprunt est retiré aussi.
    const paid = await q('select 1 from installment where debt_id=$1 and operation_id is not null limit 1', [debtId]);
    await q('delete from debt where id=$1 and user_id=$2', [debtId, uid]);
    if (debt.operation_id && !paid.length) {
      const [op] = await q('delete from operation where id=$1 and user_id=$2 returning wallet_id', [debt.operation_id, uid]);
      if (op) await reconcile(q, uid, op.wallet_id);
    }
  });
  return c.json({ ok: true });
});

data.post('/debts/:id/installments', async (c) => {
  const uid = c.get('uid');
  const debtId = paramId(c);
  const i = await body(c, installmentSchema);
  found(await query('select id from debt where id=$1 and user_id=$2', [debtId, uid]));
  await query('insert into installment (user_id, debt_id, due_date, amount) values ($1,$2,$3,$4)', [
    uid, debtId, i.due_date, i.amount,
  ]);
  return c.json({ ok: true }, 201);
});

data.put('/installments/:id', async (c) => {
  const i = await body(c, installmentSchema);
  found(
    await query(
      'update installment set due_date=$3, amount=$4 where id=$1 and user_id=$2 and operation_id is null returning id',
      [paramId(c), c.get('uid'), i.due_date, i.amount],
    ),
  );
  return c.json({ ok: true });
});

data.delete('/installments/:id', async (c) => {
  found(
    await query('delete from installment where id=$1 and user_id=$2 and operation_id is null returning id', [
      paramId(c), c.get('uid'),
    ]),
  );
  return c.json({ ok: true });
});

// Payer = créer la dépense sur le compte choisi ET marquer l'échéance, en une seule transaction.
data.post('/installments/:id/pay', async (c) => {
  const uid = c.get('uid');
  const instId = paramId(c);
  const p = await body(
    c,
    z.object({ wallet_id: id, paid_on: pastDay, settled: positive, debited: positive.nullable() }),
  );
  await transaction(async (q) => {
    // FOR UPDATE : deux clics ou deux appareils ne peuvent pas débiter deux fois.
    const inst = found(await q('select * from installment where id=$1 and user_id=$2 for update', [instId, uid]));
    if (inst.operation_id) throw new Refused('Cette échéance est déjà payée.', 409);
    const debt = found(await q('select * from debt where id=$1', [inst.debt_id]));
    const wallet = noTontine(await ownWallet(q, uid, p.wallet_id));
    if (p.settled > inst.amount) throw new Refused('Le montant dépasse l’échéance.');
    const debited = wallet.currency === debt.currency ? p.settled : p.debited;
    if (!debited) throw new Refused('Indiquez le montant débité dans la devise du compte.');

    // Ce qu'on me rembourse est une entrée ; ce que je rembourse, une sortie.
    const owed = debt.direction === 'owed';
    const [op] = await q(
      `insert into operation (user_id, kind, wallet_id, amount, category, label, occurred_on)
       values ($1,$2,$3,$4,$5,$6,$7) returning id`,
      [uid, owed ? 'income' : 'expense', wallet.id, debited, owed ? 'Remboursement' : 'Dette', debt.label, p.paid_on],
    );
    await q('update installment set operation_id=$2, amount=$3 where id=$1', [instId, op.id, p.settled]);
    await reconcile(q, uid, wallet.id);
    // Paiement partiel : le reste redevient une échéance à la même date.
    const rest = Math.round((inst.amount - p.settled) * 100) / 100;
    if (rest > 0)
      await q('insert into installment (user_id, debt_id, due_date, amount) values ($1,$2,$3,$4)', [
        uid, inst.debt_id, inst.due_date, rest,
      ]);
  });
  return c.json({ ok: true });
});

data.post('/installments/:id/unpay', async (c) => {
  const uid = c.get('uid');
  const instId = paramId(c);
  await transaction(async (q) => {
    const inst = found(await q('select * from installment where id=$1 and user_id=$2 for update', [instId, uid]));
    if (inst.operation_id) {
      const [op] = await q('delete from operation where id=$1 and user_id=$2 returning wallet_id', [inst.operation_id, uid]);
      await reconcile(q, uid, op?.wallet_id);
    }
  });
  return c.json({ ok: true });
});

// ───────── Notes ─────────
const noteShape = z.object({ title: text(), body: text(10000), pinned: z.boolean().default(false) });
const noteSchema = noteShape.refine((n) => n.title || n.body);

data.post('/notes', async (c) => {
  const n = await body(c, noteShape.extend({ id: id.optional() }).refine((v) => v.title || v.body));
  // Même identifiant reçu deux fois : la note est mise à jour, et seulement si elle est à cette personne.
  await query(
    `insert into note (id, user_id, title, body, pinned) values (coalesce($1::uuid, gen_random_uuid()),$2,$3,$4,$5)
     on conflict (id) do update set title = excluded.title, body = excluded.body, pinned = excluded.pinned, updated_at = now()
     where note.user_id = excluded.user_id`,
    [n.id ?? null, c.get('uid'), n.title, n.body, n.pinned],
  );
  return c.json({ ok: true }, 201);
});

data.put('/notes/:id', async (c) => {
  const n = await body(c, noteSchema);
  found(await query('update note set title=$3, body=$4, pinned=$5, updated_at=now() where id=$1 and user_id=$2 returning id', [
    paramId(c), c.get('uid'), n.title, n.body, n.pinned,
  ]));
  return c.json({ ok: true });
});

data.delete('/notes/:id', async (c) => {
  found(await query('delete from note where id=$1 and user_id=$2 returning id', [paramId(c), c.get('uid')]));
  return c.json({ ok: true });
});

// ───────── Pointage hebdomadaire ─────────
data.post('/checks', async (c) => {
  const uid = c.get('uid');
  const { checked_on, entries } = await body(
    c,
    z.object({ checked_on: pastDay, entries: z.array(z.object({ wallet_id: id, balance: money })).min(1).max(100) }),
  );
  await transaction(async (q) => {
    for (const e of entries) {
      const wallet = await ownWallet(q, uid, e.wallet_id);
      // Refaire le pointage du jour remplace le précédent.
      await q(
        'delete from operation where id in (select operation_id from balance_check where wallet_id=$1 and checked_on=$2)',
        [wallet.id, checked_on],
      );
      await q('delete from balance_check where wallet_id=$1 and checked_on=$2', [wallet.id, checked_on]);
      await q('insert into balance_check (user_id, wallet_id, checked_on, balance, gap) values ($1,$2,$3,$4,0)', [
        uid, wallet.id, checked_on, e.balance,
      ]);
      await reconcile(q, uid, wallet.id);
    }
  });
  return c.json({ ok: true }, 201);
});

// ───────── Réglages et remise à zéro ─────────
data.put('/settings', async (c) => {
  const s = await body(
    c,
    z
      .object({
        xof_per_eur: z.number().positive().max(100000),
        usd_per_eur: z.number().positive().max(1000),
        display_currency: currency,
        check_frequency: z.enum(['weekly', 'monthly', 'off']),
        check_day: z.number().int().min(1).max(31),
        remind_days: z.number().int().min(0).max(30),
        email_reminders: z.boolean().default(false),
      })
      .refine((v) => v.check_frequency !== 'weekly' || v.check_day <= 7),
  );
  await query(
    `insert into user_settings (user_id, xof_per_eur, display_currency, check_frequency, check_day, remind_days, email_reminders, usd_per_eur) values ($1,$2,$3,$4,$5,$6,$7,$8)
     on conflict (user_id) do update set xof_per_eur = excluded.xof_per_eur, display_currency = excluded.display_currency,
       check_frequency = excluded.check_frequency, check_day = excluded.check_day, remind_days = excluded.remind_days,
       email_reminders = excluded.email_reminders, usd_per_eur = excluded.usd_per_eur`,
    [c.get('uid'), s.xof_per_eur, s.display_currency, s.check_frequency, s.check_day, s.remind_days, s.email_reminders, s.usd_per_eur],
  );
  return c.json({ ok: true });
});

data.post('/wipe', async (c) => {
  const uid = c.get('uid');
  await body(c, z.object({ confirm: z.literal('EFFACER') }));
  await transaction(async (q) => {
    await q('delete from debt where user_id=$1', [uid]); // échéances en cascade
    await q('delete from balance_check where user_id=$1', [uid]);
    await q('delete from recurring where user_id=$1', [uid]);
    await q('delete from budget where user_id=$1', [uid]);
    await q('delete from note where user_id=$1', [uid]);
    await q('delete from operation where user_id=$1', [uid]);
    await q('delete from wallet where user_id=$1 and parent_id is not null', [uid]);
    await q('delete from wallet where user_id=$1', [uid]);
  });
  return c.json({ ok: true });
});

// ───────── Restauration d'une sauvegarde ─────────
const stamp = z.string().max(40).refine((s) => !Number.isNaN(Date.parse(s)));
const list = (shape) => z.array(z.object(shape)).max(20000).default([]);
const backupSchema = z.object({
  app: z.literal('gesfi'),
  data: z.object({
    wallets: list({ id, parent_id: id.nullable(), ...walletFields, currency, archived: z.boolean(), created_at: stamp, position: z.number().int().min(0).max(1000000).default(1000000) }),
    operations: list({ id, kind: z.enum(['income', 'expense', 'transfer', 'adjustment']), wallet_id: id, to_wallet_id: id.nullable(), amount: money, to_amount: money.nullable(), category: text(40), label: text(), occurred_on: day, created_at: stamp, parent_id: id.nullable().default(null), origin_amount: positive.nullable().default(null), origin_currency: currency.nullable().default(null) }),
    debts: list({ id, label: text().min(1), creditor: text(60), note: text(500), currency, direction: z.enum(['owe', 'owed']).default('owe'), created_at: stamp, operation_id: id.nullable().default(null) }),
    installments: list({ debt_id: id, due_date: day, amount: positive, operation_id: id.nullable() }),
    checks: list({ wallet_id: id, checked_on: day, balance: money, gap: money, operation_id: id.nullable(), created_at: stamp }),
    recurring: list({ kind: z.enum(['income', 'expense', 'transfer']), wallet_id: id, to_wallet_id: id.nullable(), amount: positive, to_amount: positive.nullable(), category: text(40), label: text(), day_of_month: z.number().int().min(1).max(31), next_due: day, origin_amount: positive.nullable().default(null), origin_currency: currency.nullable().default(null), freq: z.enum(['week', 'month', 'year']).default('month') }),
    budgets: list({ category, amount: positive, currency }),
    // Absent des sauvegardes d'avant les notes : on garde alors les notes en place.
    notes: z.array(z.object({ title: text(), body: text(10000), pinned: z.boolean(), updated_at: stamp })).max(20000).optional(),
  }),
});

/** Insère un lot de lignes en une requête ; les noms de colonnes viennent du code, jamais du fichier. */
const insertRows = (q, table, columns, rows) =>
  rows.length
    ? q(`insert into ${table} (${Object.keys(columns).join(',')}) select ${Object.keys(columns).join(',')} from jsonb_to_recordset($1::jsonb)
         as x(${Object.entries(columns).map(([n, t]) => `${n} ${t}`).join(',')})`, [JSON.stringify(rows)])
    : null;

// Remplace toutes les données par celles du fichier. Les identifiants sont renouvelés :
// un fichier ne peut ainsi rien viser chez un autre utilisateur.
data.post('/restore', async (c) => {
  const uid = c.get('uid');
  const { data: d } = await body(c, backupSchema);
  const map = new Map();
  const fresh = (old) => map.set(old, crypto.randomUUID()).get(old);
  const ref = (old) => {
    if (old === null) return null;
    if (!map.has(old)) throw new Refused('Ce fichier de sauvegarde est incomplet.');
    return map.get(old);
  };
  for (const list of [d.wallets, d.operations, d.debts]) for (const row of list) fresh(row.id);
  const own = (row, extra) => ({ ...row, ...extra, user_id: uid });

  await transaction(async (q) => {
    for (const table of ['debt', 'balance_check', 'recurring', 'budget', 'operation', ...(d.notes ? ['note'] : [])]) await q(`delete from ${table} where user_id=$1`, [uid]);
    await q('delete from wallet where user_id=$1 and parent_id is not null', [uid]);
    await q('delete from wallet where user_id=$1', [uid]);

    const wallets = d.wallets.map((w) => own(w, { id: ref(w.id), parent_id: ref(w.parent_id) }));
    const walletColumns = { id: 'uuid', user_id: 'text', parent_id: 'uuid', name: 'text', bank: 'text', currency: 'text', kind: 'text', initial_balance: 'numeric', goal: 'numeric', goal_date: 'date', tontine: 'jsonb', archived: 'boolean', created_at: 'timestamptz', position: 'integer' };
    await insertRows(q, 'wallet', walletColumns, wallets.filter((w) => !w.parent_id));
    await insertRows(q, 'wallet', walletColumns, wallets.filter((w) => w.parent_id));
    await insertRows(q, 'operation', { id: 'uuid', user_id: 'text', kind: 'text', wallet_id: 'uuid', to_wallet_id: 'uuid', amount: 'numeric', to_amount: 'numeric', category: 'text', label: 'text', occurred_on: 'date', created_at: 'timestamptz', parent_id: 'uuid', origin_amount: 'numeric', origin_currency: 'text' },
      d.operations.map((o) => own(o, { id: ref(o.id), wallet_id: ref(o.wallet_id), to_wallet_id: ref(o.to_wallet_id), parent_id: ref(o.parent_id) })));
    await insertRows(q, 'debt', { id: 'uuid', user_id: 'text', label: 'text', creditor: 'text', note: 'text', currency: 'text', direction: 'text', created_at: 'timestamptz', operation_id: 'uuid' },
      d.debts.map((x) => own(x, { id: ref(x.id), operation_id: ref(x.operation_id) })));
    await insertRows(q, 'installment', { user_id: 'text', debt_id: 'uuid', due_date: 'date', amount: 'numeric', operation_id: 'uuid' },
      d.installments.map((i) => own(i, { debt_id: ref(i.debt_id), operation_id: ref(i.operation_id) })));
    await insertRows(q, 'balance_check', { user_id: 'text', wallet_id: 'uuid', checked_on: 'date', balance: 'numeric', gap: 'numeric', operation_id: 'uuid', created_at: 'timestamptz' },
      d.checks.map((x) => own(x, { wallet_id: ref(x.wallet_id), operation_id: ref(x.operation_id) })));
    await insertRows(q, 'recurring', { user_id: 'text', kind: 'text', wallet_id: 'uuid', to_wallet_id: 'uuid', amount: 'numeric', to_amount: 'numeric', category: 'text', label: 'text', day_of_month: 'smallint', next_due: 'date', origin_amount: 'numeric', origin_currency: 'text', freq: 'text' },
      d.recurring.map((x) => own(x, { wallet_id: ref(x.wallet_id), to_wallet_id: ref(x.to_wallet_id) })));
    await insertRows(q, 'budget', { user_id: 'text', category: 'text', amount: 'numeric', currency: 'text' }, d.budgets.map((b) => own(b)));
    await insertRows(q, 'note', { user_id: 'text', title: 'text', body: 'text', pinned: 'boolean', updated_at: 'timestamptz' }, (d.notes || []).map((n) => own(n)));
  });
  return c.json({ ok: true });
});
