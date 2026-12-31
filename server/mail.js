import nodemailer from 'nodemailer';

const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, MAIL_FROM } = process.env;

const transport = SMTP_HOST
  ? nodemailer.createTransport({
      host: SMTP_HOST,
      port: Number(SMTP_PORT || 465),
      secure: Number(SMTP_PORT || 465) === 465,
      auth: { user: SMTP_USER, pass: SMTP_PASS },
    })
  : null;

const escape = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Les messageries ignorent les feuilles de style : tableaux et styles en ligne uniquement.
const FONT = 'font-family:Arial,Helvetica,sans-serif';

export function renderActionMail({ name, title, intro, lines = [], label, url, minutes }) {
  const link = escape(url);
  // L'alignement est répété sur chaque cellule : certaines messageries ne le transmettent pas.
  const row = (padding, content, align = 'center') => `<tr><td align="${align}" style="padding:${padding};text-align:${align}">${content}</td></tr>`;
  const text = (content, style = '') => `<p style="margin:0;font-size:15px;line-height:24px;color:#43474f;${style}">${content}</p>`;
  const small = 'font-size:12px;line-height:18px;color:#7a7e87';
  const list = lines.length
    ? row('18px 28px 0', `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5f7;border-radius:10px">${lines.map((line, i) => row(`${i ? 4 : 14}px 16px ${i === lines.length - 1 ? 14 : 4}px`, text(escape(line), 'font-size:14px;line-height:21px'), 'left')).join('')}</table>`)
    : '';
  return `<!doctype html>
<html lang="fr" dir="ltr">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escape(title)}</title></head>
<body style="margin:0;padding:0;background:#f4f5f7;${FONT}">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0">${escape(intro)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5f7">
    <tr><td align="center" style="padding:32px 12px">
      <table role="presentation" align="center" width="100%" cellpadding="0" cellspacing="0" style="max-width:440px;margin:0 auto">
        <tr><td align="center" bgcolor="#404550" style="background:#404550;border-radius:14px 14px 0 0;padding:24px;text-align:center">
          <span style="font-size:28px;line-height:32px;font-weight:bold;letter-spacing:-0.5px;color:#ffffff">Ges<span style="color:#ffd36b">Fi</span></span>
        </td></tr>
        <tr><td bgcolor="#ffffff" style="background:#ffffff;border:1px solid #e3e5e9;border-top:0;border-radius:0 0 14px 14px">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
            ${row('30px 28px 0', `<h1 style="margin:0;font-size:21px;line-height:28px;color:#202329">${escape(title).replace('e-mail', '<span style="white-space:nowrap">e-mail</span>')}</h1>`)}
            ${row('16px 28px 0', text(name ? `Bonjour ${escape(name)},` : 'Bonjour,'))}
            ${row('6px 28px 0', text(escape(intro)))}
            ${list}
            ${row('24px 28px 0', `<table role="presentation" align="center" cellpadding="0" cellspacing="0" style="margin:0 auto"><tr><td align="center" bgcolor="#404550" style="background:#404550;border-radius:10px"><a href="${link}" style="display:inline-block;padding:14px 30px;font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none">${escape(label)}</a></td></tr></table>`)}
            ${minutes ? row('14px 28px 0', text(`Ce lien expire dans <strong>${minutes} minutes</strong>.`, 'font-size:13px;line-height:20px;color:#6b6f78')) : ''}
            ${row('24px 28px 0', '<div style="height:1px;line-height:1px;font-size:1px;background:#e9ebee">&nbsp;</div>')}
            ${row('16px 28px 24px', text(`Si le bouton ne fonctionne pas, copiez ce lien dans votre navigateur :<br><a href="${link}" style="color:#404550;word-break:break-all">${link}</a>`, small))}
          </table>
        </td></tr>
        ${row('16px 12px 0', text(!minutes ? 'Pour ne plus recevoir ces rappels : Réglages &gt; Rappels.' : 'Vous n’êtes pas à l’origine de cette demande ? Ignorez cet e-mail, rien ne sera modifié.', small))}
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

export async function sendActionMail({ to, name, subject, title = subject, intro, lines = [], label, url, minutes }) {
  if (!transport) {
    // En local sans SMTP, le lien s'affiche dans le terminal. En production, c'est une erreur.
    if (process.env.VERCEL || process.env.NODE_ENV === 'production') throw new Error('SMTP non configuré');
    console.log(`\n[e-mail non envoyé] ${subject} → ${to}\n${url}\n`);
    return;
  }
  await transport.sendMail({
    from: MAIL_FROM || SMTP_USER,
    to,
    subject,
    text: [name ? `Bonjour ${name},` : 'Bonjour,', intro, ...lines.map((l) => `- ${l}`), `${label} : ${url}`, minutes ? `Ce lien expire dans ${minutes} minutes.` : ''].filter(Boolean).join('\n\n'),
    html: renderActionMail({ name, title, intro, lines, label, url, minutes }),
  });
}
