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
  const row = (padding, content) => `<tr><td style="padding:${padding}">${content}</td></tr>`;
  const text = (content, style = '') => `<p style="margin:0;font-size:15px;line-height:24px;color:#43474f;${style}">${content}</p>`;
  return `<!doctype html>
<html lang="fr">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escape(title)}</title></head>
<body style="margin:0;padding:0;background:#f4f5f7;${FONT}">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0">${escape(intro)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5f7">
    <tr><td align="center" style="padding:40px 16px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:460px">
        ${row('0 4px 18px', '<span style="font-size:24px;font-weight:bold;letter-spacing:-0.5px;color:#202329">Ges<span style="color:#d99712">Fi</span></span>')}
        <tr><td bgcolor="#ffffff" style="background:#ffffff;border:1px solid #e3e5e9;border-radius:14px">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
            ${row('32px 32px 0', `<h1 style="margin:0;font-size:20px;line-height:28px;color:#202329">${escape(title).replace('e-mail', '<span style="white-space:nowrap">e-mail</span>')}</h1>`)}
            ${row('18px 32px 0', text(name ? `Bonjour ${escape(name)},` : 'Bonjour,'))}
            ${row('8px 32px 0', text(escape(intro)))}
            ${lines.map((line) => row('8px 32px 0', text(`• ${escape(line)}`))).join('')}
            ${row('26px 32px 0', `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" bgcolor="#404550" style="background:#404550;border-radius:10px"><a href="${link}" style="display:block;padding:14px 20px;font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none">${escape(label)}</a></td></tr></table>`)}
            ${row('14px 32px 30px', minutes ? text(`Ce lien expire dans <strong>${minutes} minutes</strong>.`, 'font-size:13px;line-height:20px;color:#6b6f78;text-align:center') : '')}
            ${row('0 32px', '<div style="height:1px;line-height:1px;background:#e9ebee">&nbsp;</div>')}
            ${row('18px 32px 26px', text(`Si le bouton ne fonctionne pas, copiez ce lien dans votre navigateur :<br><a href="${link}" style="color:#404550;word-break:break-all">${link}</a>`, 'font-size:12px;line-height:18px;color:#8a8e97'))}
          </table>
        </td></tr>
        ${row('18px 4px 0', text(!minutes ? 'Pour ne plus recevoir ces rappels : Réglages > Rappels.' : 'Vous n’êtes pas à l’origine de cette demande ? Ignorez cet e-mail, rien ne sera modifié.', 'font-size:12px;line-height:18px;color:#8a8e97'))}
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
