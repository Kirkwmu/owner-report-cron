// Pulls AppFolio scheduled-report emails from Gmail.
//
// We expect THREE recurring reports configured in AppFolio:
//   1. General Ledger        — sent monthly on the 7th and 23rd, "Current Month" / "Last Month" range
//   2. Owner Directory       — sent monthly (less frequent — owner data rarely changes)
//   3. (optional) Open Work Orders — for the future per-property WO section
//
// Subjects/from address are configurable via env vars. The fetcher returns
// the latest matching email's first CSV/PDF/XLSX attachment.

import { searchMessages, getMessage, getAttachment, findAttachments } from './gmail-client.js';
import { logger } from './logger.js';

const DEFAULT_FROM = 'donotreply@appfolio.com';
const DEFAULT_GL_SUBJECT = 'General Ledger';
const DEFAULT_DIRECTORY_SUBJECT = 'Owner Directory';
const DEFAULT_WO_SUBJECT = 'Open Work Orders';

async function fetchLatestReportEmail({ from, subject, withinDays = 4 }) {
  const after = Math.floor((Date.now() - withinDays * 86400_000) / 1000);
  const query = `from:${from} subject:"${subject}" has:attachment after:${after}`;
  logger.info({ msg: 'gmail search', query });

  const messages = await searchMessages(query, { maxResults: 5 });
  if (!messages.length) {
    logger.warn({ msg: 'no matching report email found', query });
    return null;
  }

  const full = await getMessage(messages[0].id);
  const attachments = findAttachments(full, ['.csv', '.pdf', '.xlsx']);
  if (!attachments.length) {
    logger.warn({ msg: 'matching email found but no attachments', messageId: full.id });
    return null;
  }

  const preferred = attachments.find(a => a.filename.toLowerCase().endsWith('.csv')) || attachments[0];
  const buf = await getAttachment(full.id, preferred.attachmentId);

  return {
    messageId: full.id,
    filename: preferred.filename,
    mimeType: preferred.mimeType,
    buffer: buf,
    receivedAt: new Date(parseInt(full.internalDate, 10)).toISOString()
  };
}

export async function fetchReportBundle({ withinDays = 4, directoryWithinDays = 35 } = {}) {
  const from = process.env.APPFOLIO_REPORT_FROM || DEFAULT_FROM;
  const glSubject = process.env.APPFOLIO_GL_SUBJECT || DEFAULT_GL_SUBJECT;
  const directorySubject = process.env.APPFOLIO_OWNER_DIRECTORY_SUBJECT || DEFAULT_DIRECTORY_SUBJECT;
  const woSubject = process.env.APPFOLIO_OPEN_WO_SUBJECT || DEFAULT_WO_SUBJECT;

  const [generalLedger, ownerDirectory, openWorkOrders] = await Promise.all([
    fetchLatestReportEmail({ from, subject: glSubject, withinDays }),
    fetchLatestReportEmail({ from, subject: directorySubject, withinDays: directoryWithinDays }),
    fetchLatestReportEmail({ from, subject: woSubject, withinDays })
  ]);

  return { generalLedger, ownerDirectory, openWorkOrders };
}
