// One-time helper: walk through Google OAuth consent and print a refresh token.
// Run locally on your laptop:  node scripts/get-refresh-token.js
//
// Requires GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET env vars (from Google Cloud
// Console — see README §2 step by step).

import { google } from 'googleapis';
import http from 'http';
import { URL } from 'url';

const PORT = 53682;
const REDIRECT = `http://localhost:${PORT}/oauth-callback`;

const SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/gmail.send'
];

const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = process.env;
if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET) {
  console.error('Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET env vars first.');
  process.exit(1);
}

const oauth = new google.auth.OAuth2(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, REDIRECT);

const url = oauth.generateAuthUrl({
  access_type: 'offline',
  prompt: 'consent',           // forces refresh_token even on re-auth
  scope: SCOPES
});

console.log('\n1. Open this URL in the browser logged into kirk@prosperityindustries.net:\n');
console.log('   ' + url + '\n');
console.log('2. Approve. You will be redirected to localhost — this script captures the code.\n');

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, `http://localhost:${PORT}`);
    if (u.pathname !== '/oauth-callback') {
      res.writeHead(404).end();
      return;
    }
    const code = u.searchParams.get('code');
    if (!code) throw new Error('No code in callback');

    const { tokens } = await oauth.getToken(code);
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end('<h2>OK — check your terminal for the refresh token.</h2>');

    console.log('\n=== TOKENS ===');
    console.log(JSON.stringify(tokens, null, 2));
    console.log('\n=== COPY THIS INTO RAILWAY ===');
    console.log('GOOGLE_REFRESH_TOKEN=' + tokens.refresh_token);
    console.log('\nDone. You can ctrl+C this script.\n');
  } catch (err) {
    console.error('Token exchange failed:', err.message);
    res.writeHead(500).end(err.message);
  }
});

server.listen(PORT, () => {
  console.log(`Waiting for callback on http://localhost:${PORT}/oauth-callback ...`);
});
