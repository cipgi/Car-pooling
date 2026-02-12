import { google } from 'googleapis';
import nodemailer from 'nodemailer';
import { EMAIL_ENABLED, MOCK_MODE } from '../config.js';

let transporter;
let gmailClient;

function resolveSmtpConfig() {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_SECURE } = process.env;

  if (!SMTP_HOST || !SMTP_PORT) {
    throw new Error('Missing SMTP_HOST or SMTP_PORT environment variable');
  }

  return {
    host: SMTP_HOST,
    port: Number.parseInt(SMTP_PORT, 10),
    secure: SMTP_SECURE === 'true',
    auth: SMTP_USER
      ? {
          user: SMTP_USER,
          pass: SMTP_PASS,
        }
      : undefined,
  };
}

function resolveFromAddress() {
  const { EMAIL_FROM } = process.env;

  if (!EMAIL_FROM) {
    throw new Error('Missing EMAIL_FROM environment variable');
  }

  return EMAIL_FROM;
}

function resolveTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransport(resolveSmtpConfig());
  }

  return transporter;
}

function resolveEmailProvider() {
  return (process.env.EMAIL_PROVIDER || 'smtp').toLowerCase();
}

function resolveGmailApiClient() {
  const {
    GMAIL_API_CLIENT_ID,
    GMAIL_API_CLIENT_SECRET,
    GMAIL_API_REFRESH_TOKEN,
  } = process.env;

  if (!GMAIL_API_CLIENT_ID || !GMAIL_API_CLIENT_SECRET || !GMAIL_API_REFRESH_TOKEN) {
    throw new Error(
      'Missing GMAIL_API_CLIENT_ID, GMAIL_API_CLIENT_SECRET or GMAIL_API_REFRESH_TOKEN'
    );
  }

  if (!gmailClient) {
    const auth = new google.auth.OAuth2(
      GMAIL_API_CLIENT_ID,
      GMAIL_API_CLIENT_SECRET
    );
    auth.setCredentials({ refresh_token: GMAIL_API_REFRESH_TOKEN });
    gmailClient = google.gmail({ version: 'v1', auth });
  }

  return gmailClient;
}

function encodeBase64WithWrap(value) {
  return value.replace(/.{1,76}/g, '$&\r\n').trim();
}

function normalizeAttachments(attachments) {
  if (!Array.isArray(attachments)) {
    return [];
  }

  return attachments
    .map((attachment, index) => {
      const rawName = attachment?.filename || `allegato-${index + 1}`;
      const filename = String(rawName).replace(/[\r\n"]/g, '_');
      const contentType =
        attachment?.contentType || attachment?.type || 'application/octet-stream';

      if (Buffer.isBuffer(attachment?.content)) {
        return {
          filename,
          contentType,
          base64: attachment.content.toString('base64'),
        };
      }

      if (typeof attachment?.content === 'string') {
        return {
          filename,
          contentType,
          base64: Buffer.from(attachment.content, 'utf8').toString('base64'),
        };
      }

      return null;
    })
    .filter(Boolean);
}

function composeMimeMessage({ from, to, subject, text, html, attachments = [] }) {
  const mixedBoundary = `mixed_${Date.now()}_${Math.random().toString(16).slice(2)}`;
  const alternativeBoundary = `alt_${Date.now()}_${Math.random().toString(16).slice(2)}`;
  const safeText = text || '';
  const safeHtml = html || `<p>${safeText.replace(/\n/g, '<br />')}</p>`;
  const normalizedAttachments = normalizeAttachments(attachments);
  const lines = [`From: ${from}`, `To: ${to}`, `Subject: ${subject}`, 'MIME-Version: 1.0'];

  if (!normalizedAttachments.length) {
    lines.push(
      `Content-Type: multipart/alternative; boundary="${alternativeBoundary}"`,
      '',
      `--${alternativeBoundary}`,
      'Content-Type: text/plain; charset="UTF-8"',
      'Content-Transfer-Encoding: 7bit',
      '',
      safeText,
      `--${alternativeBoundary}`,
      'Content-Type: text/html; charset="UTF-8"',
      'Content-Transfer-Encoding: 7bit',
      '',
      safeHtml,
      `--${alternativeBoundary}--`,
      ''
    );
    return Buffer.from(lines.join('\r\n')).toString('base64url');
  }

  lines.push(
    `Content-Type: multipart/mixed; boundary="${mixedBoundary}"`,
    '',
    `--${mixedBoundary}`,
    `Content-Type: multipart/alternative; boundary="${alternativeBoundary}"`,
    '',
    `--${alternativeBoundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 7bit',
    '',
    safeText,
    `--${alternativeBoundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: 7bit',
    '',
    safeHtml,
    `--${alternativeBoundary}--`
  );

  normalizedAttachments.forEach((attachment) => {
    lines.push(
      `--${mixedBoundary}`,
      `Content-Type: ${attachment.contentType}; name="${attachment.filename}"`,
      'Content-Transfer-Encoding: base64',
      `Content-Disposition: attachment; filename="${attachment.filename}"`,
      '',
      encodeBase64WithWrap(attachment.base64)
    );
  });

  lines.push(`--${mixedBoundary}--`, '');

  return Buffer.from(lines.join('\r\n')).toString('base64url');
}

async function sendViaGmailApi({ from, to, subject, text, html, attachments }) {
  const client = resolveGmailApiClient();
  const userId = process.env.GMAIL_API_USER_ID || 'me';
  const raw = composeMimeMessage({ from, to, subject, text, html, attachments });

  await client.users.messages.send({
    userId,
    requestBody: { raw },
  });
}

export async function sendEmail({ to, subject, text, html, attachments }) {
  if (!to || !subject) {
    throw new Error('Missing required email payload fields');
  }

  const from = resolveFromAddress();
  const provider = resolveEmailProvider();

  if (!EMAIL_ENABLED && !MOCK_MODE) {
    console.log(`[email disabled] ${subject} -> ${to}`);
    return { skipped: true };
  }

  if (MOCK_MODE) {
    console.log(`[mock email] ${subject} -> ${to}\n${text || ''}`);
    return { mocked: true };
  }

  if (provider === 'gmail_api') {
    await sendViaGmailApi({ from, to, subject, text, html, attachments });
    return { delivered: true, provider: 'gmail_api' };
  }

  const mailTransporter = resolveTransporter();

  await mailTransporter.sendMail({
    from,
    to,
    subject,
    text,
    html,
    attachments,
  });

  return { delivered: true, provider: 'smtp' };
}

function resolveVerificationLink(token) {
  const { EMAIL_VERIFICATION_URL } = process.env;

  if (!EMAIL_VERIFICATION_URL) {
    throw new Error('Missing EMAIL_VERIFICATION_URL environment variable');
  }

  const url = new URL(EMAIL_VERIFICATION_URL);
  url.searchParams.set('token', token);
  return url.toString();
}

export async function sendVerificationEmail({ to, name, token }) {
  const greeting = name ? `Ciao ${name}` : 'Ciao';
  const verificationLink = resolveVerificationLink(token);

  return sendEmail({
    to,
    subject: 'Conferma la tua email',
    text: `${greeting}, conferma la tua email visitando il link: ${verificationLink}`,
    html: `<p>${greeting},</p><p>Conferma la tua email visitando il link:</p><p><a href="${verificationLink}">${verificationLink}</a></p>`,
  });
}
