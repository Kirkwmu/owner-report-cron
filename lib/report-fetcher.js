// Pulls the latest AppFolio scheduled-report emails from Gmail.
// Matches by sender + subject. Returns { ownerStatement, openWorkOrders } as Buffers.

import { searchMessages, getMessage, getAttachment, findAttachments } from './gmail-client.js';
import { logger } from './logger.js';

const DEFAULT_FROM = 'donotreply@appfolio.com';
const DEFAULT_OWNER_STMT_SUBJECT = 'Owner Statement (Enhanced)';
const DEFAULT_OPEN_WO_SUBJECT = 'Open Work Orders';

// Find the newest matching email within the last `withinDays` days.
async function fetchLatestReportEmail({ from, subject, withinDays = 3 }) {
  const after = Math.floor((Date.now() - withinDays * 86400_000) / 1000);
  const query = `from:${from} subject:"${subject}" has:attachment after:${after}`;
  logger.info({ msg: 'gmail search', query });

  const messages = await searchMessages(query, { maxResults: 5 });
  if (!messages.length) {
    logger.warn({ msg: 'no matching report email found', query });
    return null;
  }

  // Newest first (Gmail list returns reverse-chronological).
  const full = await getMessage(messages[0].id);
  const attachments = findAttachments(full, ['.csv', '.pdf', '.xlsx']);

  if (!attachments.length) {
    logger.warn({ msg: 'matching email found but no attachments', messageId: messages[0].id });
    return null;
  }

  // Prefer CSV when available — easiest to parse deterministically.
  const preferred = attachments.find(a => a.filename.toLowerCase().endsWith('.csv'))
    || attachments[0];

  const buf = await getAttachment(full.id, preferred.attachmentId);
  return {
    messageId: full.id,
    filename: preferred.filename,
    mimeType: preferred.mimeType,
    buffer: buf,
    receivedAt: new Date(parseInt(full.internalDate, 10)).toISOString()
  };
}

export async function fetchReportBundle({ withinDays = 3 } = {}) {
  const from = process.env.APPFOLIO_REPORT_FROM || DEFAULT_FROM;
  const stmtSubject = process.env.APPFOLIO_OWNER_STATEMENT_SUBJECT || DEFAULT_OWNER_STMT_SUBJECT;
  const woSubject = process.env.APPFOLIO_OPEN_WO_SUBJECT || DEFAULT_OPEN_WO_SUBJECT;

  const [ownerStatement, openWorkOrders] = await Promise.all([
    fetchLatestReportEmail({ from, subject: stmtSubject, withinDays }),
    fetchLatestReportEmail({ from, subject: woSubject, withinDays })
  ]);

  return { ownerStatement, openWorkOrders };
}
