// Cloudflare version: `npx wrangler deploy`. Files in public/ are served by Cloudflare directly.
import { createApp } from './app.js';
import { d1Adapter } from './db.js';
import { reminderTick } from './reminders.js';
import { SCHEMA } from './schema.js';

const app = createApp({ db: (c) => d1Adapter(c.env.DB), env: (c) => c.env });

export default {
  fetch: app.fetch,
  async scheduled(event, env, ctx) {
    const db = d1Adapter(env.DB);
    ctx.waitUntil(db.exec(SCHEMA).then(() => reminderTick(db, env)));
  }
};
