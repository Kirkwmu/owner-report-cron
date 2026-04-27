// Gmail API client — OAuth refresh-token flow.
// One-time setup creates the refresh token (see README §2). Runtime is stateless.

import { google } from 'googleapis';

let cachedClient = null;

function getOAuth2Client() {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN } = process.env;
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REFRESH_TOKEN) {
    throw new Error('Gmail OAuth env vars missing — set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN');
  }
  const oauth = new google.auth.OAuth2(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET);
  oauth.setCredentials({ refresh_token: GOOGLE_REFRESH_TOKEN });
  return oauth;
}

export function getGmail() {
  if (cachedClient) return cachedClient;
  const auth = getOAuth2Client();
  cachedClient = google.gmail({ version: 'v1', auth });
  return cachedClient;
}

// ─── Message search ──────────────────────────────────────────────────────────
export async function searchMessages(query, { maxResults = 25 } = {}) {
  const gmail = getGmail();
  const res = await gmail.users.messages.list({
    userId: 'me',
    q: query,
    maxResults
  });
  return res.data.messages || [];
}

// ─── Message + attachment fetch ──────────────────────────────────────────────
export async function getMessage(id) {
  const gmail = getGmail();
  const res = await gmail.users.messages.get({ userId: 'me', id, format: 'full' });
  return res.data;
}

export async function getAttachment(messageId, attachmentId) {
  const gmail = getGmail();
  const res = await gmail.users.messages.attachments.get({
    userId: 'me',
    messageId,
    id: attachmentId
  });
  // Gmail returns base64url — convert to Buffer.
  return Buffer.from(res.data.data, 'base64url');
}

// Walk MIME tree, collect any attachment with a filename ending in one of the given extensions.
export function findAttachments(message, extensions = ['.csv', '.pdf', '.xlsx']) {
  const out = [];
  const exts = extensions.map(e => e.toLowerCase());

  function walk(part) {
    if (!part) return;
    const filename = part.filename || '';
    const lower = filename.toLowerCase();
    if (filename && part.body?.attachmentId && exts.some(e => lower.endsWith(e))) {
      out.push({ filename, attachmentId: part.body.attachmentId, mimeType: part.mimeType });
    }
    (part.parts || []).forEach(walk);
  }

  walk(message.payload);
  return out;
}

// ─── Draft creation ──────────────────────────────────────────────────────────
// Standard RFC 2822 message → base64url for Gmail API drafts.create.
export async function createDraft({ to, subject, htmlBody, fromName = 'Prosperity REIS' }) {
  const gmail = getGmail();
  const fromAddr = process.env.GMAIL_USER || 'kirk@prosperityindustries.net';

  const boundary = '----=_owner_report_' + Date.now();
  const raw = [
    `From: "${fromName}" <${fromAddr}>`,
    `To: ${to}`,
    `Subject: ${encodeMimeHeader(subject)}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: 7bit',
    '',
    'This message contains an HTML version. Please view in an HTML-capable email client.',
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: 7bit',
    '',
    htmlBody,
    '',
    `--${boundary}--`
  ].join('\r\n');

  const encoded = Buffer.from(raw).toString('base64url');

  const res = await gmail.users.drafts.create({
    userId: 'me',
    requestBody: { message: { raw: encoded } }
  });
  return res.data;
}

// RFC 2047 encoded-word for non-ASCII in Subject lines.
function encodeMimeHeader(s) {
  // ASCII shortcut
  if (/^[\x20-\x7E]*$/.test(s)) return s;
  return '=?UTF-8?B?' + Buffer.from(s, 'utf8').toString('base64') + '?=';
}

// ─── Notification email helper (sends, not drafts) ───────────────────────────
export async function sendNotification({ to, subject, body }) {
  const gmail = getGmail();
  const fromAddr = process.env.GMAIL_USER || 'kirk@prosperityindustries.net';

  const raw = [
    `From: "owner-report-cron" <${fromAddr}>`,
    `To: ${to}`,
    `Subject: ${encodeMimeHeader(subject)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    '',
    body
  ].join('\r\n');

  const encoded = Buffer.from(raw).toString('base64url');
  await gmail.users.messages.send({
    userId: 'me',
    requestBody: { raw: encoded }
  });
}
