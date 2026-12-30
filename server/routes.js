import { Hono } from 'hono';
import { z } from 'zod';
import { auth } from './auth.js';
import { query, transaction } from './db.js';
import { BANKS } from '../src/data/banks.js';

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
  // 23503 = clé étrangère, 23514 = contrainte check, 22P02/22003 = valeur illisible ou trop grande
  if (['23503', '23514', '22P02', '22003'].includes(err.code)) return c.json({ error: 'Opération refusée : données incohérentes.' }, 400);
  console.error(err);
  return c.json({ error: 'Erreur du serveur. Réessayez.' }, 500);
});

data.use('*', async (c, next) => {
  if (c.req.method !== 'GET') {
    // Anti-CSRF : JSON obligatoire et même origine.
    const origin = c.req.header('origin');
    const host = c.req.header('x-forwarded-host') || c.req.header('host');
    if (origin && new URL(origin).host !== host) throw new Refused('Origine non autorisée', 403);
    if (!c.req.header('content-type')?.startsWith('application/json')) throw new Refused('Format non accepté', 415);
  }
  const session = await auth.api.getSession({ headers: c.req.raw.headers });
  if (!session?.user.emailVerified) throw new Refused('Connexion requise', 401);
  c.set('uid', session.user.id);
  await next();
});

const id = z.string().uuid();
const currency = z.enum(['EUR', 'XOF']);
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

const SETTINGS_DEFAULT = { xof_per_eur: 655.957, display_currency: 'EUR', check_frequency: 'weekly', check_day: 7 };

// ───────── Lecture globale ─────────
data.get('/data', async (c) => {
  const uid = c.get('uid');
  const [wallets, operations, debts, installments, checks, settings] = await Promise.all(
    [
      'select * from wallet where user_id = $1 order by created_at',
      'select * from operation where user_id = $1 order by occurred_on desc, created_at desc',
      'select * from debt where user_id = $1 order by created_at desc',
      'select * from installment where user_id = $1 order by due_date',
      'select * from balance_check where user_id = $1 order by checked_on desc, created_at desc',
      'select xof_per_eur, display_currency, check_frequency, check_day from user_settings where user_id = $1',
    ].map((sql) => query(sql, [uid])),
  );
  return c.json({ wallets, operations, debts, installments, checks, settings: settings[0] || SETTINGS_DEFAULT });
});

// ───────── Comptes et sous-comptes ─────────
const walletFields = {
  name: text(60).min(1),
  bank: z.string().refine((v) => v === '' || Object.hasOwn(BANKS, v)),
  kind: z.enum(['current', 'savings', 'cash', 'mobile']),
  initial_balance: money,
  goal: positive.nullable(),
};

data.post('/wallets', async (c) => {
  const uid = c.get('uid');
  const w = await body(c, z.object({ ...walletFields, currency, parent_id: id.nullable() }));
  await transaction(async (q) => {
    if (w.parent_id) {
      const parent = await ownWallet(q, uid, w.parent_id);
      if (parent.parent_id) throw new Refused('Un sous-compte ne peut pas avoir de sous-compte.');
    }
    await q(
      `insert into wallet (user_id, parent_id, name, bank, currency, kind, initial_balance, goal)
       values ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [uid, w.parent_id, w.name, w.bank, w.currency, w.kind, w.initial_balance, w.goal],
    );
  });
  return c.json({ ok: true }, 201);
});

// La devise ne change que sur un compte sans historique : sinon les montants saisis perdraient leur sens.
data.put('/wallets/:id', async (c) => {
  const uid = c.get('uid');
  const walletId = paramId(c);
  const w = await body(c, z.object({ ...walletFields, currency, archived: z.boolean() }));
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
    await q(
      `update wallet set name=$2, bank=$3, currency=$4, kind=$5, initial_balance=$6, goal=$7, archived=$8 where id=$1`,
      [walletId, w.name, w.bank, w.currency, w.kind, w.initial_balance, w.goal, w.archived],
    );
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
    if ((await q('select 1 from operation where wallet_id = $1 or to_wallet_id = $1 limit 1', [walletId])).length)
      throw new Refused('Ce compte a un historique : archivez-le au lieu de le supprimer.', 409);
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
});

async function operationValues(q, uid, op) {
  const from = await ownWallet(q, uid, op.wallet_id);
  let toId = null;
  let toAmount = null;
  if (op.kind === 'transfer') {
    if (!op.to_wallet_id || op.to_wallet_id === op.wallet_id) throw new Refused('Choisissez un compte de destination différent.');
    const to = await ownWallet(q, uid, op.to_wallet_id);
    toId = to.id;
    toAmount = to.currency === from.currency ? op.amount : op.to_amount;
    if (!toAmount) throw new Refused('Indiquez le montant reçu dans la devise du compte de destination.');
  }
  return [op.kind, op.wallet_id, toId, op.amount, toAmount, op.category, op.label, op.occurred_on];
}

data.post('/operations', async (c) => {
  const uid = c.get('uid');
  const op = await body(c, operationSchema);
  await transaction(async (q) => {
    await q(
      `insert into operation (user_id, kind, wallet_id, to_wallet_id, amount, to_amount, category, label, occurred_on)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [uid, ...(await operationValues(q, uid, op))],
    );
  });
  return c.json({ ok: true }, 201);
});

data.put('/operations/:id', async (c) => {
  const uid = c.get('uid');
  const opId = paramId(c);
  const op = await body(c, operationSchema);
  await transaction(async (q) => {
    const old = found(await q('select kind from operation where id=$1 and user_id=$2 for update', [opId, uid]));
    if (old.kind === 'adjustment') throw new Refused('Un ajustement de pointage se supprime, il ne se modifie pas.');
    if ((await q('select 1 from installment where operation_id = $1', [opId])).length)
      throw new Refused('Ce paiement est lié à une échéance : annulez-le depuis Dettes.', 409);
    await q(
      `update operation set kind=$3, wallet_id=$4, to_wallet_id=$5, amount=$6, to_amount=$7,
         category=$8, label=$9, occurred_on=$10 where id=$1 and user_id=$2`,
      [opId, uid, ...(await operationValues(q, uid, op))],
    );
  });
  return c.json({ ok: true });
});

data.delete('/operations/:id', async (c) => {
  found(await query('delete from operation where id=$1 and user_id=$2 returning id', [paramId(c), c.get('uid')]));
  return c.json({ ok: true });
});

// ───────── Dettes et échéances ─────────
const debtSchema = z.object({ label: text().min(1), creditor: text(60), note: text(500) });
const installmentSchema = z.object({ due_date: day, amount: positive });

data.post('/debts', async (c) => {
  const uid = c.get('uid');
  const d = await body(
    c,
    debtSchema.extend({ currency, installments: z.array(installmentSchema).min(1).max(120) }),
  );
  await transaction(async (q) => {
    const [debt] = await q(
      'insert into debt (user_id, label, creditor, currency, note) values ($1,$2,$3,$4,$5) returning id',
      [uid, d.label, d.creditor, d.currency, d.note],
    );
    for (const i of d.installments)
      await q('insert into installment (user_id, debt_id, due_date, amount) values ($1,$2,$3,$4)', [
        uid, debt.id, i.due_date, i.amount,
      ]);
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
  found(await query('delete from debt where id=$1 and user_id=$2 returning id', [paramId(c), c.get('uid')]));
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
    const wallet = await ownWallet(q, uid, p.wallet_id);
    if (p.settled > inst.amount) throw new Refused('Le montant dépasse l’échéance.');
    const debited = wallet.currency === debt.currency ? p.settled : p.debited;
    if (!debited) throw new Refused('Indiquez le montant débité dans la devise du compte.');

    const [op] = await q(
      `insert into operation (user_id, kind, wallet_id, amount, category, label, occurred_on)
       values ($1,'expense',$2,$3,'Dette',$4,$5) returning id`,
      [uid, wallet.id, debited, debt.label, p.paid_on],
    );
    await q('update installment set operation_id=$2, amount=$3 where id=$1', [instId, op.id, p.settled]);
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
    if (inst.operation_id) await q('delete from operation where id=$1 and user_id=$2', [inst.operation_id, uid]);
  });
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
      const [{ moves }] = await q(
        `select coalesce(sum(case
             when to_wallet_id = $1 then to_amount
             when kind in ('income','adjustment') then amount
             else -amount end), 0) as moves
         from operation where (wallet_id = $1 or to_wallet_id = $1) and occurred_on <= $2`,
        [wallet.id, checked_on],
      );
      const gap = Math.round((e.balance - wallet.initial_balance - moves) * 100) / 100;
      let opId = null;
      if (gap !== 0) {
        const [op] = await q(
          `insert into operation (user_id, kind, wallet_id, amount, category, label, occurred_on)
           values ($1,'adjustment',$2,$3,'Ajustement','Écart de pointage',$4) returning id`,
          [uid, wallet.id, gap, checked_on],
        );
        opId = op.id;
      }
      await q(
        'insert into balance_check (user_id, wallet_id, checked_on, balance, gap, operation_id) values ($1,$2,$3,$4,$5,$6)',
        [uid, wallet.id, checked_on, e.balance, gap, opId],
      );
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
        display_currency: currency,
        check_frequency: z.enum(['weekly', 'monthly', 'off']),
        check_day: z.number().int().min(1).max(31),
      })
      .refine((v) => v.check_frequency !== 'weekly' || v.check_day <= 7),
  );
  await query(
    `insert into user_settings (user_id, xof_per_eur, display_currency, check_frequency, check_day) values ($1,$2,$3,$4,$5)
     on conflict (user_id) do update set xof_per_eur = excluded.xof_per_eur, display_currency = excluded.display_currency,
       check_frequency = excluded.check_frequency, check_day = excluded.check_day`,
    [c.get('uid'), s.xof_per_eur, s.display_currency, s.check_frequency, s.check_day],
  );
  return c.json({ ok: true });
});

data.post('/wipe', async (c) => {
  const uid = c.get('uid');
  await body(c, z.object({ confirm: z.literal('EFFACER') }));
  await transaction(async (q) => {
    await q('delete from debt where user_id=$1', [uid]); // échéances en cascade
    await q('delete from balance_check where user_id=$1', [uid]);
    await q('delete from operation where user_id=$1', [uid]);
    await q('delete from wallet where user_id=$1 and parent_id is not null', [uid]);
    await q('delete from wallet where user_id=$1', [uid]);
  });
  return c.json({ ok: true });
});
