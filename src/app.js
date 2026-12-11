// The whole server: one set of routes used by both the home (Node) and Cloudflare versions.
import { Hono } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { SCHEMA, DEFAULT_ITEMS } from './schema.js';
import { randomToken, hashPasscode, localNow, fmtDate, rupees, esc } from './util.js';
import { getSettings, loadLedger, buildDigest, deliver } from './reminders.js';
import { allocate } from './ledger.js';
import { getVapid } from './push.js';
import { gmailConfigured } from './email.js';

const SERVICES = ['laundry', 'dry'];
const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const num = (v) => (v === '' || v == null || isNaN(Number(v)) ? null : Number(v));
const nowIso = () => new Date().toISOString();

export function createApp({ db: getDb, env: getEnv }) {
  const app = new Hono();
  let schemaReady = false;

  app.use('*', async (c, next) => {
    c.set('db', getDb(c));
    c.set('env', getEnv(c));
    if (!schemaReady) { await c.get('db').exec(SCHEMA); schemaReady = true; }
    await next();
  });

  app.onError((err, c) => {
    console.error(err);
    return c.json({ error: err.expose ? err.message : 'Something went wrong on the server.' }, err.status || 500);
  });

  const fail = (msg, status = 400) => Object.assign(new Error(msg), { status, expose: true });

  async function setSetting(db, key, value) {
    await db.run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [key, String(value)]);
  }

  async function startSession(c, memberId) {
    const token = randomToken();
    await c.get('db').run('INSERT INTO sessions (token, member_id, created_at) VALUES (?, ?, ?)', [token, memberId, nowIso()]);
    setCookie(c, 'hd_session', token, {
      httpOnly: true, sameSite: 'Lax', path: '/', maxAge: 60 * 60 * 24 * 365,
      secure: new URL(c.req.url).protocol === 'https:'
    });
  }

  // ---------- public routes ----------
  app.get('/api/status', async (c) => {
    const s = await getSettings(c.get('db'));
    return c.json({ setup: !s.raw.passcode_hash });
  });

  app.post('/api/setup', async (c) => {
    const db = c.get('db');
    const s = await getSettings(db);
    if (s.raw.passcode_hash) throw fail('Already set up.', 409);
    const { passcode, members } = await c.req.json();
    if (!passcode || String(passcode).length < 4) throw fail('Choose a home passcode of at least 4 characters.');
    const list = (members || []).filter((m) => m && String(m.name || '').trim());
    if (!list.length) throw fail('Add at least one family member.');
    const salt = randomToken(12);
    await setSetting(db, 'passcode_salt', salt);
    await setSetting(db, 'passcode_hash', await hashPasscode(String(passcode), salt));
    let firstId = null;
    for (const m of list) {
      const r = await db.run('INSERT INTO members (name, email) VALUES (?, ?)', [String(m.name).trim(), (m.email || '').trim() || null]);
      firstId ??= r.lastId;
    }
    const have = await db.get('SELECT COUNT(*) n FROM items');
    if (!have.n) {
      for (const svc of SERVICES) {
        let i = 0;
        for (const [name, price] of DEFAULT_ITEMS[svc]) {
          await db.run('INSERT INTO items (service, name, price, sort) VALUES (?, ?, ?, ?)', [svc, name, price, i++]);
        }
      }
    }
    await startSession(c, firstId);
    return c.json({ ok: true });
  });

  app.post('/api/login', async (c) => {
    const db = c.get('db');
    const { passcode, member_id } = await c.req.json();
    const s = await getSettings(db);
    if (!s.raw.passcode_hash) throw fail('Not set up yet.', 409);
    if ((await hashPasscode(String(passcode || ''), s.raw.passcode_salt)) !== s.raw.passcode_hash) {
      await new Promise((r) => setTimeout(r, 600));
      throw fail('Wrong passcode.', 401);
    }
    if (!member_id) return c.json({ members: await db.all('SELECT id, name FROM members WHERE active = 1 ORDER BY id') });
    const m = await db.get('SELECT id FROM members WHERE id = ? AND active = 1', [member_id]);
    if (!m) throw fail('Pick who you are.');
    await startSession(c, m.id);
    return c.json({ ok: true });
  });

  // The phone asks for the message after a "wake up" push
  app.get('/api/push/last', async (c) => {
    const row = await c.get('db').get('SELECT last_message FROM push_subs WHERE endpoint = ?', [c.req.query('endpoint') || '']);
    return c.json(row?.last_message ? JSON.parse(row.last_message) : { title: 'Home dues', body: 'Open the app to see what is due.' });
  });

  // Public pickup slip anyone with the link can open
  app.get('/s/:token', async (c) => {
    const db = c.get('db');
    const b = await db.get('SELECT * FROM batches WHERE share_token = ?', [c.req.param('token')]);
    if (!b) return c.html('<p style="font-family:sans-serif;padding:24px">This pickup slip no longer exists.</p>', 404);
    const s = await getSettings(db);
    const today = localNow(s.timezone).date;
    const { batches } = await loadLedger(db, today);
    const L = batches.find((x) => x.id === b.id);
    const done = !!b.returned_on;
    return c.html(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Pickup slip</title><style>body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#F5F6F8;color:#15181E}
.w{max-width:480px;margin:0 auto;padding:20px}.c{background:#fff;border:1px solid #E1E4EA;border-radius:14px;padding:16px;margin-bottom:12px}
h1{font-size:22px;margin:0 0 4px}.m{color:#5B6270;font-size:14px}.r{display:flex;justify-content:space-between;padding:4px 0;font-size:15px}
.t{font-weight:700;font-size:20px;border-top:1px solid #E1E4EA;margin-top:6px;padding-top:8px}img{width:100%;border-radius:10px}
.b{display:inline-block;padding:4px 10px;border-radius:10px;font-size:13px;font-weight:600}</style></head><body><div class="w">
<div class="c"><h1>Pickup: ${esc(b.shop || 'Dry cleaner')}</h1>
<div class="m">${b.bill_no ? `Bill no. <b>${esc(b.bill_no)}</b> · ` : ''}Given ${esc(fmtDate(b.given_on))}${b.ready_on ? ` · Ready ${esc(fmtDate(b.ready_on))}` : ''}</div>
<p>${done ? '<span class="b" style="background:#E7F5EC;color:#1F7A4A">Already picked up</span>' : '<span class="b" style="background:#FFEDE1;color:#8A3508">To be picked up</span>'}</p></div>
<div class="c">${L.items.map((i) => `<div class="r"><span>${i.qty} × ${esc(i.name)}</span><span>${rupees(i.qty * i.unit_price)}</span></div>`).join('')}
<div class="r t"><span>${L.due > 0 ? 'Pay at shop' : 'Already paid'}</span><span>${rupees(L.due > 0 ? L.due : L.amount)}</span></div>
${b.note ? `<p class="m">${esc(b.note)}</p>` : ''}</div>
${b.photo ? `<div class="c"><div class="m" style="margin-bottom:8px">Bill photo</div><img src="${esc(b.photo)}" alt="Bill photo"></div>` : ''}
</div></body></html>`);
  });

  // ---------- everything below needs a signed-in family member ----------
  app.use('/api/*', async (c, next) => {
    const token = getCookie(c, 'hd_session');
    const row = token && await c.get('db').get(
      'SELECT m.* FROM sessions s JOIN members m ON m.id = s.member_id WHERE s.token = ? AND m.active = 1', [token]);
    if (!row) return c.json({ error: 'Please sign in.', auth: true }, 401);
    c.set('me', row);
    c.set('token', token);
    await next();
  });

  app.post('/api/logout', async (c) => {
    await c.get('db').run('DELETE FROM sessions WHERE token = ?', [c.get('token')]);
    deleteCookie(c, 'hd_session', { path: '/' });
    return c.json({ ok: true });
  });

  app.get('/api/state', async (c) => {
    const db = c.get('db');
    const s = await getSettings(db);
    const today = localNow(s.timezone).date;
    const [ledger, members, items, shops, vapid] = await Promise.all([
      loadLedger(db, today),
      db.all('SELECT id, name, email, email_reminders, active FROM members ORDER BY id'),
      db.all('SELECT * FROM items WHERE active = 1 ORDER BY service, sort, id'),
      db.all("SELECT DISTINCT shop FROM batches WHERE service = 'dry' AND shop IS NOT NULL AND shop <> '' ORDER BY shop"),
      getVapid(db)
    ]);
    return c.json({
      me: { id: c.get('me').id, name: c.get('me').name },
      today,
      settings: {
        timezone: s.timezone, reminder_hour: s.reminder_hour, laundry_remind_days: s.laundry_remind_days,
        dry_repeat_days: s.dry_repeat_days, unpaid_day: s.unpaid_day, gmail: gmailConfigured(c.get('env'))
      },
      vapidKey: vapid.publicKey,
      members, items, shops: shops.map((r) => r.shop),
      batches: ledger.batches, totals: ledger.totals, payments: ledger.payments
    });
  });

  // ----- batches (a laundry pile or a dry-cleaning order) -----
  async function saveBatchItems(db, batchId, items) {
    await db.run('DELETE FROM batch_items WHERE batch_id = ?', [batchId]);
    for (const it of items || []) {
      const qty = Math.max(0, Math.floor(Number(it.qty) || 0));
      if (!qty || !String(it.name || '').trim()) continue;
      await db.run('INSERT INTO batch_items (batch_id, name, unit_price, qty) VALUES (?, ?, ?, ?)',
        [batchId, String(it.name).trim(), Number(it.unit_price) || 0, qty]);
    }
  }

  function cleanPhoto(p) {
    if (p == null || p === '') return null;
    if (typeof p !== 'string' || !/^data:image\/(jpeg|png|webp);base64,/.test(p)) throw fail('That photo could not be read.');
    if (p.length > 1_500_000) throw fail('That photo is too large.');
    return p;
  }

  app.post('/api/batches', async (c) => {
    const db = c.get('db');
    const b = await c.req.json();
    if (!SERVICES.includes(b.service)) throw fail('Unknown service.');
    if (!isDate(b.given_on)) throw fail('Pick the date the clothes were given.');
    if (!(b.items || []).some((i) => Number(i.qty) > 0)) throw fail('Add at least one piece of clothing.');
    const r = await db.run(`INSERT INTO batches (service, shop, bill_no, given_on, remind_days, ready_on, asked_amount, note, photo, share_token, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, [
      b.service, b.shop || null, b.bill_no || null, b.given_on, num(b.remind_days),
      isDate(b.ready_on) ? b.ready_on : null, num(b.asked_amount), b.note || null, cleanPhoto(b.photo),
      randomToken(12), c.get('me').id, nowIso()
    ]);
    await saveBatchItems(db, r.lastId, b.items);
    return c.json({ id: r.lastId });
  });

  app.put('/api/batches/:id', async (c) => {
    const db = c.get('db');
    const id = Number(c.req.param('id'));
    const cur = await db.get('SELECT * FROM batches WHERE id = ?', [id]);
    if (!cur) throw fail('Not found.', 404);
    const b = await c.req.json();
    if (!isDate(b.given_on)) throw fail('Pick the date the clothes were given.');
    const photo = b.photo === undefined ? cur.photo : cleanPhoto(b.photo);
    await db.run(`UPDATE batches SET shop = ?, bill_no = ?, given_on = ?, remind_days = ?, ready_on = ?, asked_amount = ?, note = ?, photo = ?,
      returned_on = ?, pieces_returned = ? WHERE id = ?`, [
      b.shop || null, b.bill_no || null, b.given_on, num(b.remind_days), isDate(b.ready_on) ? b.ready_on : null,
      num(b.asked_amount), b.note || null, photo,
      isDate(b.returned_on) ? b.returned_on : null, num(b.pieces_returned), id
    ]);
    if (Array.isArray(b.items)) await saveBatchItems(db, id, b.items);
    return c.json({ ok: true });
  });

  // Laundry came back / dry cleaning picked up (optionally paid at the same time)
  app.post('/api/batches/:id/return', async (c) => {
    const db = c.get('db');
    const id = Number(c.req.param('id'));
    const cur = await db.get('SELECT * FROM batches WHERE id = ?', [id]);
    if (!cur) throw fail('Not found.', 404);
    const b = await c.req.json();
    if (!isDate(b.returned_on)) throw fail('Pick the date.');
    await db.run('UPDATE batches SET returned_on = ?, pieces_returned = ?, asked_amount = ?, note = ?, returned_by = ? WHERE id = ?', [
      b.returned_on, num(b.pieces_returned), b.asked_amount === undefined ? cur.asked_amount : num(b.asked_amount),
      b.note === undefined ? cur.note : (b.note || null), c.get('me').id, id
    ]);
    const pay = num(b.pay_amount);
    if (pay && pay > 0) {
      await db.run(`INSERT INTO payments (group_id, service, batch_id, amount, method, paid_on, created_by, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [randomToken(8), cur.service, id, pay, b.method || 'cash', b.returned_on, c.get('me').id, nowIso()]);
    }
    return c.json({ ok: true });
  });

  app.post('/api/batches/:id/undo-return', async (c) => {
    // laundry: the asked amount is entered on return, so clear it too; dry cleaning keeps its bill amount
    await c.get('db').run(`UPDATE batches SET returned_on = NULL, pieces_returned = NULL, returned_by = NULL,
      asked_amount = CASE WHEN service = 'laundry' THEN NULL ELSE asked_amount END WHERE id = ?`, [Number(c.req.param('id'))]);
    return c.json({ ok: true });
  });

  app.delete('/api/batches/:id', async (c) => {
    const db = c.get('db');
    const id = Number(c.req.param('id'));
    await db.run('DELETE FROM batch_items WHERE batch_id = ?', [id]);
    await db.run('UPDATE payments SET batch_id = NULL WHERE batch_id = ?', [id]); // money already paid stays as credit
    await db.run('DELETE FROM batches WHERE id = ?', [id]);
    return c.json({ ok: true });
  });

  app.get('/api/batches/:id/photo', async (c) => {
    const row = await c.get('db').get('SELECT photo FROM batches WHERE id = ?', [Number(c.req.param('id'))]);
    if (!row?.photo) return c.notFound();
    const [, mime, data] = row.photo.match(/^data:([^;]+);base64,(.*)$/) || [];
    const bin = atob(data);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return c.body(bytes, 200, { 'Content-Type': mime, 'Cache-Control': 'private, max-age=600' });
  });

  // ----- payments -----
  app.post('/api/payments', async (c) => {
    const db = c.get('db');
    const p = await c.req.json();
    if (!SERVICES.includes(p.service)) throw fail('Unknown service.');
    const amount = num(p.amount);
    if (!amount || amount <= 0) throw fail('Enter the amount paid.');
    if (!isDate(p.paid_on)) throw fail('Pick the date.');
    const s = await getSettings(db);
    let rows;
    if (p.batch_id) rows = [{ batch_id: Number(p.batch_id), amount }];
    else rows = allocate((await loadLedger(db, localNow(s.timezone).date)).batches, p.service, amount);
    const group = randomToken(8);
    for (const r of rows) {
      await db.run(`INSERT INTO payments (group_id, service, batch_id, amount, method, paid_on, note, created_by, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, [group, p.service, r.batch_id, r.amount, p.method || 'cash', p.paid_on, p.note || null, c.get('me').id, nowIso()]);
    }
    return c.json({ ok: true, split: rows });
  });

  app.delete('/api/payments/:group', async (c) => {
    await c.get('db').run('DELETE FROM payments WHERE group_id = ?', [c.req.param('group')]);
    return c.json({ ok: true });
  });

  // ----- price list -----
  app.put('/api/items/:service', async (c) => {
    const db = c.get('db');
    const service = c.req.param('service');
    if (!SERVICES.includes(service)) throw fail('Unknown service.');
    const { items } = await c.req.json();
    const keep = [];
    let sort = 0;
    for (const it of items || []) {
      const name = String(it.name || '').trim();
      if (!name) continue;
      const price = Math.max(0, Number(it.price) || 0);
      if (it.id) {
        await db.run('UPDATE items SET name = ?, price = ?, sort = ?, active = 1 WHERE id = ? AND service = ?', [name, price, sort++, it.id, service]);
        keep.push(Number(it.id));
      } else {
        const r = await db.run('INSERT INTO items (service, name, price, sort) VALUES (?, ?, ?, ?)', [service, name, price, sort++]);
        keep.push(r.lastId);
      }
    }
    const all = await db.all('SELECT id FROM items WHERE service = ? AND active = 1', [service]);
    for (const r of all) if (!keep.includes(r.id)) await db.run('UPDATE items SET active = 0 WHERE id = ?', [r.id]);
    return c.json({ ok: true });
  });

  // ----- family & settings -----
  app.post('/api/members', async (c) => {
    const m = await c.req.json();
    if (!String(m.name || '').trim()) throw fail('Enter a name.');
    const r = await c.get('db').run('INSERT INTO members (name, email, email_reminders) VALUES (?, ?, ?)',
      [m.name.trim(), (m.email || '').trim() || null, m.email_reminders === false ? 0 : 1]);
    return c.json({ id: r.lastId });
  });

  app.put('/api/members/:id', async (c) => {
    const m = await c.req.json();
    if (!String(m.name || '').trim()) throw fail('Enter a name.');
    await c.get('db').run('UPDATE members SET name = ?, email = ?, email_reminders = ?, active = ? WHERE id = ?', [
      m.name.trim(), (m.email || '').trim() || null, m.email_reminders ? 1 : 0, m.active === false ? 0 : 1, Number(c.req.param('id'))
    ]);
    return c.json({ ok: true });
  });

  app.put('/api/settings', async (c) => {
    const db = c.get('db');
    const s = await c.req.json();
    const h = num(s.reminder_hour);
    if (h != null && h >= 0 && h <= 23) await setSetting(db, 'reminder_hour', Math.floor(h));
    const ld = num(s.laundry_remind_days);
    if (ld != null && ld >= 1) await setSetting(db, 'laundry_remind_days', Math.floor(ld));
    const dr = num(s.dry_repeat_days);
    if (dr != null && dr >= 1) await setSetting(db, 'dry_repeat_days', Math.floor(dr));
    if (['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].includes(s.unpaid_day)) await setSetting(db, 'unpaid_day', s.unpaid_day);
    if (s.new_passcode) {
      if (String(s.new_passcode).length < 4) throw fail('The passcode needs at least 4 characters.');
      const salt = randomToken(12);
      await setSetting(db, 'passcode_salt', salt);
      await setSetting(db, 'passcode_hash', await hashPasscode(String(s.new_passcode), salt));
    }
    return c.json({ ok: true });
  });

  // ----- phone notifications -----
  app.post('/api/push/subscribe', async (c) => {
    const { endpoint } = await c.req.json();
    if (!endpoint || !/^https:\/\//.test(endpoint)) throw fail('Bad subscription.');
    const db = c.get('db');
    await db.run('DELETE FROM push_subs WHERE endpoint = ?', [endpoint]);
    await db.run('INSERT INTO push_subs (member_id, endpoint, created_at) VALUES (?, ?, ?)', [c.get('me').id, endpoint, nowIso()]);
    return c.json({ ok: true });
  });

  app.post('/api/push/unsubscribe', async (c) => {
    const { endpoint } = await c.req.json();
    await c.get('db').run('DELETE FROM push_subs WHERE endpoint = ?', [endpoint || '']);
    return c.json({ ok: true });
  });

  // Send today's reminder to just me, right now, to check it works
  app.post('/api/reminders/test', async (c) => {
    const db = c.get('db');
    const s = await getSettings(db);
    const now = localNow(s.timezone);
    let lines = await buildDigest(db, s, now.date, now.weekday, true);
    if (!lines.length) lines = ['Test reminder: nothing is due right now. Reminders are working.'];
    const origin = new URL(c.req.url).origin;
    const r = await deliver(db, c.get('env'), lines, { memberId: c.get('me').id, origin });
    return c.json({ ...r, lines });
  });

  app.get('/api/export.csv', async (c) => {
    const db = c.get('db');
    const s = await getSettings(db);
    const { batches } = await loadLedger(db, localNow(s.timezone).date);
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const head = ['Service', 'Shop', 'Bill no', 'Given', 'Ready', 'Returned/picked', 'Pieces', 'Predicted', 'Asked', 'Paid', 'Balance', 'Status', 'Items'];
    const lines = batches.map((b) => [b.service === 'dry' ? 'Dry cleaning' : 'Laundry', b.shop, b.bill_no, b.given_on, b.ready_on, b.returned_on,
      b.pieces, b.predicted, b.asked_amount, b.paid, b.due, b.status, b.items.map((i) => `${i.qty} ${i.name}`).join('; ')].map(q).join(','));
    return c.body([head.join(','), ...lines].join('\n'), 200, {
      'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="home-dues.csv"'
    });
  });

  return app;
}
