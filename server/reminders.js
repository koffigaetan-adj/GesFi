import { query } from './db.js';
import { appURL } from './auth.js';
import { sendActionMail } from './mail.js';
import { addDays, checkDue, checkSchedule, format, formatDay, today, tontineStatus } from '../src/lib/money.js';

/** Ce qui mérite un rappel pour une personne, une ligne par élément. */
async function linesFor(uid, settings) {
  const [wallets, operations, installments, checks, recurring] = await Promise.all(
    [
      'select * from wallet where user_id=$1',
      'select * from operation where user_id=$1',
      `select i.*, d.label, d.currency, d.direction from installment i join debt d on d.id = i.debt_id
       where i.user_id=$1 and i.operation_id is null order by i.due_date`,
      'select * from balance_check where user_id=$1',
      'select * from recurring where user_id=$1',
    ].map((sql) => query(sql, [uid])),
  );
  const now = today();
  const soon = addDays(now, settings.remind_days);
  const date = (iso) => formatDay(iso, { day: 'numeric', month: 'long' });
  const lines = [];
  for (const i of installments.filter((x) => x.due_date <= soon))
    lines.push(`${i.direction === 'owed' ? 'On vous doit' : 'À régler'} : ${i.label}, ${format(i.amount, i.currency)} (${date(i.due_date)})`);
  for (const w of wallets.filter((x) => x.tontine && !x.archived)) {
    const t = tontineStatus(w, operations);
    if (t.nextDue && t.nextDue <= soon) lines.push(`Cotisation ${w.name} : ${format(t.nextAmount, w.currency)} (${date(t.nextDue)})`);
    if (t.toReceive) lines.push(`${w.name} : c’est le moment de recevoir ${format(t.total, w.currency)}`);
  }
  const confirm = recurring.filter((r) => r.next_due <= now).length;
  if (confirm) lines.push(`${confirm} opération(s) prévue(s) à valider`);
  // Le pointage n'est rappelé que le jour prévu, pas tous les jours qui suivent.
  if (checkDue(settings, wallets, checks) && checkSchedule(settings).last === now) lines.push('Pointage de vos comptes à faire');
  return lines;
}

export async function sendReminders() {
  const users = await query(
    `select u.id, u.email, u.name, s.* from "user" u join user_settings s on s.user_id = u.id
     where s.email_reminders and u."emailVerified" and (s.last_reminder is null or s.last_reminder < $1)`,
    [today()],
  );
  let sent = 0;
  let failed = 0;
  for (const user of users) {
    try {
      const lines = await linesFor(user.id, user);
      if (!lines.length) continue;
      await sendActionMail({
        to: user.email,
        name: user.name,
        subject: 'GesFi : vos rappels du jour',
        title: 'Vos rappels du jour',
        intro: 'Voici ce qui demande votre attention :',
        lines,
        label: 'Ouvrir GesFi',
        url: appURL,
      });
      await query('update user_settings set last_reminder=$2 where user_id=$1', [user.id, today()]);
      sent += 1;
    } catch (err) {
      failed += 1;
      console.error('Rappel non envoyé :', err.message);
    }
  }
  return { sent, failed };
}
