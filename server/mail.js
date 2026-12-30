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
const FONT = "font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

export function renderActionMail({ name, title, intro, label, url }) {
  const hello = name ? `Bonjour ${escape(name)},` : 'Bonjour,';
  const link = escape(url);
  return `<!doctype html>
<html lang="fr">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escape(title)}</title></head>
<body style="margin:0;padding:0;background:#eef0f3;${FONT};color:#202329">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0">${escape(intro)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef0f3">
    <tr><td align="center" style="padding:32px 16px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:18px;overflow:hidden">
        <tr><td align="center" bgcolor="#404550" style="background:#404550;padding:28px 24px">
          <div style="font-size:30px;font-weight:800;letter-spacing:-1px;color:#ffffff">Ges<span style="color:#ffd36b">Fi</span></div>
          <div style="margin-top:4px;font-size:13px;color:#d9dbe0">Tous vos comptes, au même endroit.</div>
        </td></tr>
        <tr><td style="padding:32px 28px 8px">
          <h1 style="margin:0 0 16px;font-size:21px;line-height:1.3;color:#202329">${escape(title).replace('e-mail', '<span style="white-space:nowrap">e-mail</span>')}</h1>
          <p style="margin:0 0 8px;font-size:15px;line-height:1.6">${hello}</p>
          <p style="margin:0;font-size:15px;line-height:1.6">${escape(intro)}</p>
        </td></tr>
        <tr><td align="center" style="padding:24px 28px">
          <table role="presentation" cellpadding="0" cellspacing="0"><tr>
            <td align="center" bgcolor="#404550" style="border-radius:12px;background:#404550">
              <a href="${link}" style="display:inline-block;padding:15px 30px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px">${escape(label)}</a>
            </td>
          </tr></table>
          <p style="margin:14px 0 0;font-size:13px;color:#6b6f78">Ce lien est valable une heure.</p>
        </td></tr>
        <tr><td style="padding:0 28px 28px">
          <div style="border-top:1px solid #e3e5e9;padding-top:18px;font-size:12px;line-height:1.6;color:#6b6f78">
            Le bouton ne fonctionne pas ? Copiez ce lien dans votre navigateur :<br>
            <a href="${link}" style="color:#404550;word-break:break-all">${link}</a>
          </div>
        </td></tr>
      </table>
      <p style="max-width:440px;margin:18px auto 0;font-size:12px;line-height:1.6;color:#6b6f78">Vous n'êtes pas à l'origine de cette demande ? Ignorez ce message : rien ne sera modifié.</p>
    </td></tr>
  </table>
</body>
</html>`;
}

export async function sendActionMail({ to, name, subject, title = subject, intro, label, url }) {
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
    text: `${name ? `Bonjour ${name},` : 'Bonjour,'}\n\n${intro}\n\n${label} :\n${url}\n\nCe lien est valable une heure.\nSi vous n'êtes pas à l'origine de cette demande, ignorez ce message.`,
    html: renderActionMail({ name, title, intro, label, url }),
  });
}
