// Home version: run on a PC on your home network with `npm start`.
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import Database from 'better-sqlite3';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { createApp } from './app.js';
import { sqliteAdapter } from './db.js';
import { reminderTick } from './reminders.js';

// Read settings from a .env file if there is one
if (existsSync('.env')) {
  for (const line of readFileSync('.env', 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

mkdirSync('data', { recursive: true });
const sqlite = new Database(process.env.DB_FILE || 'data/home-dues.db');
sqlite.pragma('journal_mode = WAL');
const db = sqliteAdapter(sqlite);

const api = createApp({ db: () => db, env: () => process.env });
api.use('/*', serveStatic({ root: './public' }));

const port = Number(process.env.PORT || 8787);
serve({ fetch: api.fetch, port, hostname: '0.0.0.0' }, () => {
  console.log(`Home dues is running: http://localhost:${port}`);
  console.log('Other phones on your Wi-Fi: http://<this-PC-IP-address>:' + port);
});

// Check every 10 minutes whether today's reminder should go out
const tick = () => reminderTick(db, process.env).then((r) => r && console.log('Reminders sent', r)).catch((e) => console.error('Reminder error', e));
setTimeout(tick, 5000);
setInterval(tick, 10 * 60 * 1000);
