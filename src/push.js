// Phone notifications (Web Push) without any extra library.
// We send an empty "wake up" push; the phone then asks the server what the message is.
import { b64url, enc } from './util.js';

export async function getVapid(db) {
  const row = await db.get("SELECT value FROM settings WHERE key='vapid'");
  if (row) return JSON.parse(row.value);
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const publicKey = b64url(await crypto.subtle.exportKey('raw', kp.publicKey));
  const privateJwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
  const v = { publicKey, privateJwk };
  await db.run("INSERT OR REPLACE INTO settings (key, value) VALUES ('vapid', ?)", [JSON.stringify(v)]);
  return v;
}

async function vapidJwt(vapid, audience, subject) {
  const header = b64url(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const payload = b64url(enc.encode(JSON.stringify({
    aud: audience, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject
  })));
  const key = await crypto.subtle.importKey('jwk', vapid.privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${header}.${payload}`));
  return `${header}.${payload}.${b64url(sig)}`;
}

// Returns 'ok', 'gone' (subscription expired, delete it) or 'error'
export async function sendPush(vapid, endpoint, subject = 'mailto:home@example.com') {
  try {
    const aud = new URL(endpoint).origin;
    const jwt = await vapidJwt(vapid, aud, subject);
    const r = await fetch(endpoint, {
      method: 'POST',
      headers: { TTL: '86400', Urgency: 'normal', Authorization: `vapid t=${jwt}, k=${vapid.publicKey}`, 'Content-Length': '0' }
    });
    if (r.status === 404 || r.status === 410) return 'gone';
    return r.ok ? 'ok' : 'error';
  } catch (e) {
    return 'error';
  }
}
