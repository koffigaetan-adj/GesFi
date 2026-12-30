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

export async function sendActionMail({ to, subject, intro, label, url }) {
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
    text: `${intro}\n\n${url}\n\nSi vous n'êtes pas à l'origine de cette demande, ignorez ce message.`,
    html: `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:24px;color:#14211f">
      <h1 style="font-size:20px">GesFi</h1>
      <p>${escape(intro)}</p>
      <p><a href="${escape(url)}" style="display:inline-block;background:#0f5c4f;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none">${escape(label)}</a></p>
      <p style="font-size:12px;color:#66756f">Si vous n'êtes pas à l'origine de cette demande, ignorez ce message.</p>
    </div>`,
  });
}
