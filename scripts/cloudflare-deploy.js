// One-step Cloudflare setup: sign in, create the database, deploy, print the app's address.
// Run with: npm run cloudflare   (or double-click deploy-cloudflare.bat on Windows)
import { execSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const run = (args, opts = {}) => spawnSync(npx, ['wrangler', ...args], { encoding: 'utf8', shell: process.platform === 'win32', ...opts });
const step = (t) => console.log(`\n=== ${t} ===`);

step('1/4 Signing in to Cloudflare');
let who = run(['whoami']);
if (!/associated with the email|You are logged in/i.test(who.stdout + who.stderr)) {
  console.log('A browser window will open. Sign in (or create a free account) and click Allow.');
  const r = run(['login'], { stdio: 'inherit' });
  if (r.status !== 0) { console.log('Sign-in did not finish. Run this again.'); process.exit(1); }
}

step('2/4 Creating the database');
const toml = readFileSync('wrangler.toml', 'utf8');
let id = (toml.match(/database_id\s*=\s*"([^"]+)"/) || [])[1];
if (false) { // database is created automatically by `wrangler deploy` (see wrangler.toml)
  const list = run(['d1', 'list', '--json']);
  try { id = JSON.parse(list.stdout).find((d) => d.name === 'home-dues')?.uuid; } catch { id = null; }
  if (!id) {
    const c = run(['d1', 'create', 'home-dues']);
    const out = c.stdout + c.stderr;
    id = (out.match(/"?database_id"?\s*[=:]\s*"([0-9a-f-]{36})"/) || out.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/) || [])[1];
    if (!id) { console.log(out); console.log('Could not create the database (see above).'); process.exit(1); }
  }
  writeFileSync('wrangler.toml', toml.replace(/database_id\s*=\s*"[^"]*"/, `database_id = "${id}"`));
}
console.log('The home-dues database is created automatically on deploy.');

step('3/4 Uploading the app');
const d = run(['deploy']);
const out = d.stdout + d.stderr;
if (d.status !== 0) { console.log(out); console.log('Upload failed (see above).'); process.exit(1); }
const url = (out.match(/https:\/\/[^\s]+\.workers\.dev/) || [])[0];

step('4/4 Done');
console.log(url ? `Your app is live: ${url}` : out);
console.log('Open it on your phone, set the home passcode and add your family.');
console.log('To update later, run this again — your data is kept.');
if (url && process.platform === 'win32') try { execSync(`start "" "${url}"`); } catch {}
