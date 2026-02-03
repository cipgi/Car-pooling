import nodemailer from 'nodemailer';
import { MOCK_MODE } from '../config.js';

function resolveSmtpConfig() {
  const {
    SMTP_HOST,
    SMTP_PORT,
    SMTP_USER,
    SMTP_PASS,
    SMTP_SECURE,
    EMAIL_FROM,
    EMAIL_VERIFICATION_URL,
  } = process.env;

  if (!EMAIL_FROM) {
    throw new Error('Missing EMAIL_FROM environment variable');
  }

  if (!EMAIL_VERIFICATION_URL) {
    throw new Error('Missing EMAIL_VERIFICATION_URL environment variable');
  }

  if (MOCK_MODE) {
    return {
      smtp: null,
      from: EMAIL_FROM,
      verificationUrl: EMAIL_VERIFICATION_URL,
    };
  }

  if (!SMTP_HOST || !SMTP_PORT) {
    throw new Error('Missing SMTP_HOST or SMTP_PORT environment variable');
  }

  return {
    smtp: {
      host: SMTP_HOST,
      port: Number.parseInt(SMTP_PORT, 10),
      secure: SMTP_SECURE === 'true',
      auth: SMTP_USER
        ? {
            user: SMTP_USER,
            pass: SMTP_PASS,
          }
        : undefined,
    },
    from: EMAIL_FROM,
    verificationUrl: EMAIL_VERIFICATION_URL,
  };
}

export async function sendVerificationEmail({ to, name, token }) {
  const { smtp, from, verificationUrl } = resolveSmtpConfig();
  const url = new URL(verificationUrl);
  url.searchParams.set('token', token);

  if (MOCK_MODE) {
    console.log(`Mock email verification link for ${to}: ${url.toString()}`);
    return;
  }

  const transporter = nodemailer.createTransport(smtp);
  const greeting = name ? `Ciao ${name}` : 'Ciao';

  await transporter.sendMail({
    from,
    to,
    subject: 'Conferma la tua email',
    text: `${greeting}, conferma la tua email visitando il link: ${url.toString()}`,
    html: `<p>${greeting},</p><p>Conferma la tua email visitando il link:</p><p><a href="${url.toString()}">${url.toString()}</a></p>`,
  });
}
