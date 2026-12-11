// One-time helper: connects a Gmail account so the app can send reminder emails.
// Usage: put GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET in .env, then run `npm run gmail-setup`.
import http from 'node:http';
import { readFileSync, existsSync, appendFileSync } from 'node:fs';

const env = {};
if (existsSync('.env')) for (const l of readFileSync('.env', 'utf8').split(/\r?\n/)) {
  const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/); if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const id = process.env.GMAIL_CLIENT_ID || env.GMAIL_CLIENT_ID;
const secret = process.env.GMAIL_CLIENT_SECRET || env.GMAIL_CLIENT_SECRET;
if (!id || !secret) { console.log('First add GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET to the .env file (see README).'); process.exit(1); }

const port = 5179, redirect = `http://localhost:${port}/callback`;
const url = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
  client_id: id, redirect_uri: redirect, response_type: 'code', access_type: 'offline', prompt: 'consent',
  scope: 'https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/userinfo.email'
});

http.createServer(async (req, res) => {
  const u = new URL(req.url, redirect);
  if (u.pathname !== '/callback') { res.end(); return; }
  const code = u.searchParams.get('code');
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code, client_id: id, client_secret: secret, redirect_uri: redirect, grant_type: 'authorization_code' })
  });
  const j = await r.json();
  if (!j.refresh_token) { res.end('Failed: ' + JSON.stringify(j)); console.log('Failed:', j); process.exit(1); }
  const me = await (await fetch('https://www.googleapis.com/oauth2/v2/userinfo', { headers: { Authorization: 'Bearer ' + j.access_token } })).json();
  res.end('Done! Gmail is connected. You can close this tab.');
  if (!env.GMAIL_REFRESH_TOKEN) appendFileSync('.env', `\nGMAIL_REFRESH_TOKEN=${j.refresh_token}\n${env.GMAIL_SENDER ? '' : `GMAIL_SENDER=${me.email}\n`}`);
  console.log('\nConnected Gmail account:', me.email);
  console.log('Saved to .env. For Cloudflare, also run:');
  console.log('  npx wrangler secret put GMAIL_REFRESH_TOKEN   (paste:', j.refresh_token, ')');
  process.exit(0);
}).listen(port, () => console.log('Open this link in your browser and allow access:\n\n' + url + '\n'));
