// Daily reminder digest: laundry not back yet, dry cleaning waiting for pickup, and money owed.
import { buildLedger } from './ledger.js';
import { localNow, fmtDate, rupees, esc } from './util.js';
import { getVapid, sendPush } from './push.js';
import { gmailConfigured, sendEmail } from './email.js';

export async function getSettings(db) {
  const rows = await db.all('SELECT key, value FROM settings');
  const s = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return {
    timezone: s.timezone || 'Asia/Kolkata',
    reminder_hour: Number(s.reminder_hour ?? 9),
    laundry_remind_days: Number(s.laundry_remind_days ?? 4),
    dry_repeat_days: Number(s.dry_repeat_days ?? 2),
    unpaid_day: s.unpaid_day || 'Sun',
    last_digest: s.last_digest || '',
    raw: s
  };
}

export async function loadLedger(db, today) {
  const [batches, batchItems, payments] = await Promise.all([
    db.all('SELECT * FROM batches ORDER BY given_on DESC, id DESC'),
    db.all('SELECT * FROM batch_items'),
    db.all('SELECT * FROM payments ORDER BY paid_on DESC, id DESC')
  ]);
  return { ...buildLedger({ batches, batchItems, payments, today }), payments };
}

export async function buildDigest(db, settings, today, weekday, force = false) {
  const { batches, totals } = await loadLedger(db, today);
  const lines = [];
  for (const b of batches) {
    if (b.service === 'laundry' && b.overdue) {
      lines.push(`Laundry given ${fmtDate(b.given_on)} (${b.pieces} pcs) is not back after ${b.daysOut} days.`);
    }
    if (b.service === 'dry' && b.status === 'ready') {
      const rep = Math.max(1, settings.dry_repeat_days);
      if (force || b.waiting % rep === 0) {
        const when = b.waiting === 0 ? 'is ready today' : `has been ready for ${b.waiting} day${b.waiting > 1 ? 's' : ''}`;
        lines.push(`Dry cleaning at ${b.shop || 'the shop'} ${when} — ${rupees(b.due)} to pay${b.bill_no ? `, bill ${b.bill_no}` : ''}.`);
      }
    }
  }
  const owed = totals.laundry.due + totals.dry.due;
  if (owed > 0 && (lines.length || weekday === settings.unpaid_day || force)) {
    lines.push(`Total to pay: ${rupees(owed)} (laundry ${rupees(totals.laundry.due)}, dry cleaning ${rupees(totals.dry.due)}).`);
  }
  return lines;
}

export async function deliver(db, env, lines, { memberId = null, origin = '' } = {}) {
  const result = { emails: 0, pushes: 0, errors: [] };
  if (!lines.length) return result;
  const title = 'Home dues reminder';
  const text = lines.join('\n');
  const members = await db.all('SELECT * FROM members WHERE active = 1' + (memberId ? ' AND id = ?' : ''), memberId ? [memberId] : []);
  if (gmailConfigured(env)) {
    const link = origin || env.APP_URL || '';
    const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#15181E"><h2 style="margin:0 0 12px">${title}</h2>
      <ul style="padding-left:18px">${lines.map((l) => `<li style="margin-bottom:6px">${esc(l)}</li>`).join('')}</ul>
      ${link ? `<p><a href="${esc(link)}" style="color:#2F55D4">Open Home dues</a></p>` : ''}</div>`;
    for (const m of members) {
      if (!m.email || !m.email_reminders) continue;
      try { await sendEmail(env, m.email, title, html); result.emails++; } catch (e) { result.errors.push(String(e.message || e)); }
    }
  }
  const ids = members.map((m) => m.id);
  if (ids.length) {
    const subs = await db.all(`SELECT * FROM push_subs WHERE member_id IN (${ids.map(() => '?').join(',')})`, ids);
    if (subs.length) {
      const vapid = await getVapid(db);
      const msg = JSON.stringify({ title, body: text, at: new Date().toISOString() });
      for (const s of subs) {
        await db.run('UPDATE push_subs SET last_message = ? WHERE id = ?', [msg, s.id]);
        const r = await sendPush(vapid, s.endpoint, env.GMAIL_SENDER ? `mailto:${env.GMAIL_SENDER}` : undefined);
        if (r === 'ok') result.pushes++;
        else if (r === 'gone') await db.run('DELETE FROM push_subs WHERE id = ?', [s.id]);
        else result.errors.push('A phone notification could not be sent.');
      }
    }
  }
  return result;
}

// Called every few minutes (home) or hourly (Cloudflare cron). Sends once a day at the chosen hour.
export async function reminderTick(db, env) {
  const settings = await getSettings(db);
  if (!settings.raw.passcode_hash) return null;
  const now = localNow(settings.timezone);
  if (now.hour < settings.reminder_hour || settings.last_digest === now.date) return null;
  await db.run("INSERT OR REPLACE INTO settings (key, value) VALUES ('last_digest', ?)", [now.date]);
  const lines = await buildDigest(db, settings, now.date, now.weekday);
  return deliver(db, env, lines);
}
