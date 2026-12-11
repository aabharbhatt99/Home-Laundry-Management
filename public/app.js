// Home dues — laundry & dry cleaning tracker. Plain JavaScript, no build step.

const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const root = document.getElementById('root');
let S = null; // everything from the server: batches, payments, items, members, settings
const SVC = { laundry: { name: 'Laundry', who: 'him', out: 'With him', color: 'var(--blue)' }, dry: { name: 'Dry cleaning', who: 'shop', out: 'At shop', color: 'var(--orange)' } };

// ---------- helpers ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rs = (n) => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
const todayISO = () => S?.today || new Date().toLocaleDateString('en-CA');
const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
function fd(iso, withYear = false) {
  if (!iso) return '—';
  const d = new Date(iso + 'T00:00:00Z');
  const t = todayISO();
  if (iso === t) return 'Today';
  if (iso === addDays(t, -1)) return 'Yesterday';
  return d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC' });
}
const memberName = (id) => S.members.find((m) => m.id === id)?.name || '';
const byWho = (id) => (id ? (id === S.me.id ? 'you' : memberName(id)) : '');
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

async function api(path, opts = {}) {
  const r = await fetch(path, {
    method: opts.method || 'GET',
    headers: opts.body ? { 'Content-Type': 'application/json' } : {},
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    credentials: 'same-origin'
  });
  let data = {};
  try { data = await r.json(); } catch { /* empty body */ }
  if (r.status === 401 && data.auth) { S = null; showLogin(); throw new Error('Please sign in.'); }
  if (!r.ok) throw new Error(data.error || 'Could not reach the server.');
  return data;
}

function toast(msg) {
  $('.toast')?.remove();
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2600);
}

async function refresh() { S = await api('/api/state'); }
const go = (hash) => { if (location.hash === hash) render(); else location.hash = hash; };

const I = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  laundry: '<rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="12" cy="13" r="4"/><path d="M8 6h2"/>',
  dry: '<path d="M12 4a2 2 0 0 1 2 2c0 1-2 2-2 3M12 9l-9 7h18z"/>',
  prices: '<path d="M20 12l-8 8-9-9V3h8z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  back: '<path d="M15 5l-7 7 7 7"/>', plus: '<path d="M12 5v14M5 12h14"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>', camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>'
};
const icon = (name, color = 'currentColor', size = 22) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[name]}</svg>`;

// status label for a batch
function statusPill(b) {
  const map = {
    out: ['p-gray', `With him · ${plural(b.daysOut, 'day')}`], at_shop: ['p-gray', 'At shop'],
    ready: ['p-orange', b.waiting ? `Ready · waiting ${plural(b.waiting, 'day')}` : 'Ready today'],
    unpaid: ['p-red', 'Unpaid'], part: ['p-yellow', 'Part paid'], paid: ['p-green', 'Paid']
  };
  let [cls, label] = map[b.status];
  if (b.status === 'out' && b.overdue) cls = 'p-orange';
  return `<span class="pill ${cls}">${esc(label)}</span>`;
}
const diffText = (b) => (b.asked_amount != null && Math.abs(b.diff) >= 1
  ? `<span class="${b.diff > 0 ? 'over' : ''}">(${b.diff > 0 ? '+' : '−'}${rs(Math.abs(b.diff))})</span>` : '');
const itemsSummary = (b, max = 3) => {
  const its = [...b.items].sort((x, y) => y.qty - x.qty);
  const head = its.slice(0, max).map((i) => `${i.qty} ${i.name.toLowerCase()}`);
  const rest = its.slice(max).reduce((s, i) => s + i.qty, 0);
  return head.join(', ') + (rest ? `, ${rest} other` : '');
};

// ---------- shell ----------
function shell(active, inner) {
  const tab = (key, href, label) => `<a href="${href}" class="${active === key ? 'on' : ''}">${icon(key)}${label}</a>`;
  const side = (key, href, label) => `<a href="${href}" class="nav ${active === key ? 'on' : ''}">${icon(key)}${label}</a>`;
  return `<div class="app">
    <aside class="side"><div class="brand">Home dues</div>
      ${side('home', '#/', 'Overview')}${side('laundry', '#/laundry', 'Laundry')}${side('dry', '#/dry', 'Dry cleaning')}${side('prices', '#/prices', 'Price list')}
      <a href="#/settings" class="nav ${active === 'settings' ? 'on' : ''}">${icon('gear')}Family &amp; reminders</a>
      <div class="who muted">Signed in as <b style="color:var(--ink)">${esc(S.me.name)}</b></div></aside>
    <main id="view">${inner}</main>
    <nav class="tabs" aria-label="Main">${tab('home', '#/', 'Home')}${tab('laundry', '#/laundry', 'Laundry')}${tab('dry', '#/dry', 'Dry clean')}${tab('prices', '#/prices', 'Prices')}</nav>
  </div>`;
}
const topbar = (title, backHref, right = '', sub = '') => `<div class="top">
  <a class="iconbtn ghost" href="${backHref}" aria-label="Back">${icon('back')}</a>
  <div class="grow"><h1>${esc(title)}</h1>${sub ? `<div class="xs muted">${sub}</div>` : ''}</div>${right}</div>`;

// ---------- router ----------
const routes = [
  [/^#?\/?$/, () => viewHome()],
  [/^#\/(laundry|dry)$/, (m) => viewList(m[1])],
  [/^#\/(laundry|dry)\/new$/, (m) => viewForm(m[1])],
  [/^#\/b\/(\d+)$/, (m) => viewBatch(Number(m[1]))],
  [/^#\/b\/(\d+)\/edit$/, (m) => viewForm(null, Number(m[1]))],
  [/^#\/pay\/(laundry|dry)$/, (m) => viewSettle(m[1])],
  [/^#\/prices$/, () => viewPrices()],
  [/^#\/settings$/, () => viewSettings()]
];
let formDirty = false;
async function render() {
  if (!S) return;
  const h = (location.hash || '#/').split('?')[0];
  for (const [re, fn] of routes) {
    const m = h.match(re);
    if (m) { formDirty = false; fn(m); window.scrollTo(0, 0); return; }
  }
  go('#/');
}
window.addEventListener('hashchange', render);
const mount = (active, html) => { root.innerHTML = shell(active, html); return $('#view'); };

// ---------- home ----------
function viewHome() {
  const T = S.totals;
  const total = T.laundry.due + T.dry.due;
  const ready = S.batches.filter((b) => b.service === 'dry' && b.status === 'ready');
  const overdue = S.batches.filter((b) => b.service === 'laundry' && b.overdue);
  const month = todayISO().slice(0, 7);
  const spent = { laundry: 0, dry: 0 };
  for (const p of S.payments) if (p.paid_on.slice(0, 7) === month) spent[p.service] += p.amount;
  const overMonth = S.batches.filter((b) => (b.returned_on || '').slice(0, 7) === month && b.diff > 0).reduce((s, b) => s + b.diff, 0);

  const alerts = [
    ...ready.map((b) => `<div class="card warn stack" style="gap:10px">
      <div class="row" style="align-items:flex-start">${icon('clock', 'var(--orange)', 20)}<div class="grow">
        <b>Dry cleaning ${b.waiting ? `ready ${plural(b.waiting, 'day')} ago` : 'ready today'}</b>
        <div class="small">${esc(itemsSummary(b))} · ${esc(b.shop || 'Dry cleaner')} · ${rs(b.due)} due</div></div></div>
      <div class="grid2"><button class="btn orange" data-share="${b.id}">Share pickup slip</button><a class="btn" href="#/b/${b.id}">Mark picked up</a></div></div>`),
    ...overdue.map((b) => `<a class="card warn row" href="#/b/${b.id}" style="color:inherit">${icon('clock', 'var(--orange)', 20)}
      <div class="grow"><b>Laundry not back after ${plural(b.daysOut, 'day')}</b><div class="small">${b.pieces} pcs given ${fd(b.given_on)} · tap when it comes back</div></div></a>`)
  ].join('');

  const events = [];
  for (const b of S.batches) {
    events.push({ d: b.given_on, k: b.created_at, dot: SVC[b.service].color, t: `${b.service === 'dry' ? `Dry cleaning given${b.shop ? ' · ' + b.shop : ''}` : 'Laundry given'} · ${b.pieces} pcs`,
      s: `${fd(b.given_on)}${b.created_by ? ' · by ' + byWho(b.created_by) : ''} · expected ${rs(b.predicted)}`, href: `#/b/${b.id}`, pill: b.returned_on ? '' : statusPill(b) });
    if (b.returned_on) events.push({ d: b.returned_on, k: b.returned_on + 'z', dot: SVC[b.service].color,
      t: `${b.service === 'dry' ? 'Dry cleaning picked up' : 'Laundry returned'} · ${b.pieces_returned ?? b.pieces} pcs`,
      s: `${fd(b.returned_on)}${b.asked_amount != null ? ` · asked ${rs(b.asked_amount)}, expected ${rs(b.predicted)}` : ''}`, href: `#/b/${b.id}`,
      pill: b.diff > 0 ? `<span class="pill p-orange">+${rs(b.diff)}</span>` : '' });
  }
  const groups = {};
  for (const p of S.payments) (groups[p.group_id] ||= { ...p, amount: 0 }).amount += p.amount;
  for (const g of Object.values(groups)) events.push({ d: g.paid_on, k: g.created_at, dot: 'var(--green)', t: `Paid ${SVC[g.service].name.toLowerCase()} ${rs(g.amount)}`,
    s: `${fd(g.paid_on)} · ${esc(g.method || 'cash')}${g.created_by ? ' · by ' + byWho(g.created_by) : ''}`, href: `#/${g.service}?f=payments`, pill: '<span class="pill p-green">Paid</span>' });
  events.sort((a, b) => (b.d + b.k).localeCompare(a.d + a.k));

  const v = mount('home', `<div class="stack">
    <div class="between"><div><div class="small muted">${fd(todayISO(), true)}</div><h1>Home dues</h1></div>
      <a class="iconbtn" href="#/settings" aria-label="Family and reminders">${icon('gear', 'currentColor', 20)}</a></div>
    <div class="home-grid"><div class="stack">
      <div class="card dark stack" style="gap:12px"><div class="small muted">Total to pay</div><div class="big num">${rs(total)}</div>
        <div class="grid2">
          <a class="sub" href="#/laundry" style="color:#fff"><div class="xs muted">Laundry · ${T.laundry.unpaidCount} unpaid</div><div class="mid num">${rs(T.laundry.due)}</div></a>
          <a class="sub" href="#/dry" style="color:#fff"><div class="xs muted">Dry clean · ${T.dry.unpaidCount} unpaid</div><div class="mid num">${rs(T.dry.due)}</div></a>
        </div></div>
      ${alerts}
      <div class="grid2">
        <a class="card stack" href="#/laundry/new" style="gap:8px;color:inherit"><span class="iconbtn" style="width:38px;height:38px;border:none;background:var(--blue-bg);color:var(--blue)">${icon('plus', 'currentColor', 20)}</span>
          <b class="small">Give laundry</b><span class="xs muted">${T.laundry.outCount ? `${plural(T.laundry.outCount, 'batch')} out now`.replace('batchs', 'batches') : 'Nothing with him'}</span></a>
        <a class="card stack" href="#/dry/new" style="gap:8px;color:inherit"><span class="iconbtn" style="width:38px;height:38px;border:none;background:#FFEDE1;color:var(--orange)">${icon('plus', 'currentColor', 20)}</span>
          <b class="small">Give dry cleaning</b><span class="xs muted">${T.dry.outCount ? `${plural(T.dry.outCount, 'order')} at shop` : 'Nothing at the shop'}</span></a>
      </div>
      <div class="card"><h2 style="margin-bottom:8px">This month</h2>
        <div class="kv"><span class="muted">Paid for laundry</span><b class="num">${rs(spent.laundry)}</b></div>
        <div class="kv"><span class="muted">Paid for dry cleaning</span><b class="num">${rs(spent.dry)}</b></div>
        <div class="kv"><span class="muted">Charged above price list</span><b class="num ${overMonth > 0 ? 'over' : ''}">${rs(overMonth)}</b></div></div>
    </div>
    <div class="stack" style="gap:8px"><div class="between"><h2>Recent</h2></div>
      <div class="card flush list">${events.slice(0, 8).map((e) => `<a class="li" href="${e.href}"><span class="dot" style="background:${e.dot}"></span>
        <div class="grow"><div class="small bold">${esc(e.t)}</div><div class="xs muted">${e.s}</div></div>${e.pill}</a>`).join('') ||
        '<div class="empty">Nothing yet. Start with <a href="#/laundry/new">Give laundry</a>.</div>'}</div></div>
    </div></div>`);
  bindShare(v);
}

// ---------- list (ledger) ----------
function viewList(svc) {
  const params = new URLSearchParams((location.hash.split('?')[1]) || '');
  const T = S.totals[svc];
  const all = S.batches.filter((b) => b.service === svc);
  const overTotal = all.filter((b) => b.diff > 0).reduce((s, b) => s + b.diff, 0);
  const filters = [['all', 'All'], ['unpaid', 'Unpaid'], ['out', SVC[svc].out], ['paid', 'Paid'], ['payments', 'Payments']];
  let f = sessionStorage.getItem('f-' + svc) || 'all';
  if (params.get('f')) f = params.get('f');

  const draw = () => {
    sessionStorage.setItem('f-' + svc, f);
    const list = all.filter((b) => f === 'all' || (f === 'unpaid' && b.due > 0) || (f === 'out' && !b.returned_on) || (f === 'paid' && b.status === 'paid'));
    let body;
    if (f === 'payments') {
      const groups = {};
      for (const p of S.payments.filter((p) => p.service === svc)) {
        const g = (groups[p.group_id] ||= { ...p, amount: 0, n: 0 });
        g.amount += p.amount; g.n++;
      }
      const gs = Object.values(groups);
      body = gs.length ? `<div class="card flush list">${gs.map((g) => `<div class="li"><span class="dot" style="background:var(--green)"></span>
        <div class="grow"><div class="small bold">${rs(g.amount)} · ${esc(g.method || 'cash')}</div>
        <div class="xs muted">${fd(g.paid_on)}${g.created_by ? ' · by ' + esc(byWho(g.created_by)) : ''}${g.n > 1 ? ` · split over ${g.n} batches` : ''}${g.note ? ' · ' + esc(g.note) : ''}</div></div>
        <button class="btn sm danger" data-undo="${g.group_id}">Undo</button></div>`).join('')}</div>` : '<div class="card empty">No payments yet.</div>';
    } else if (!list.length) {
      body = `<div class="card empty">Nothing here.${f === 'all' ? ` <a href="#/${svc}/new">Add the first one</a>.` : ''}</div>`;
    } else {
      const cards = list.map((b) => `<a class="card bcard" href="#/b/${b.id}">
        <div class="between"><b>${svc === 'dry' ? esc(b.shop || 'Dry cleaner') + ' · ' : ''}${b.pieces} pieces</b>${statusPill(b)}</div>
        <div class="small muted">${b.returned_on ? `Given ${fd(b.given_on)} → ${svc === 'dry' ? 'picked up' : 'back'} ${fd(b.returned_on)} (${plural(b.daysOut, 'day')})`
          : `Given ${fd(b.given_on)}${svc === 'dry' && b.ready_on ? ` · ready ${fd(b.ready_on)}` : ''} · ${esc(itemsSummary(b))}`}</div>
        <div class="between small"><span class="muted">${b.asked_amount != null ? `Expected ${rs(b.predicted)} · ${svc === 'dry' ? 'bill' : 'he asked'}` : 'Expected'}</span>
          <span class="bold num">${b.asked_amount != null ? rs(b.asked_amount) : rs(b.predicted)} ${diffText(b)}</span></div>
        ${b.status === 'part' ? `<div class="between small"><span class="muted">Paid ${rs(b.paid)}</span><span class="bold num">Balance ${rs(b.due)}</span></div>` : ''}</a>`).join('');
      const rows = list.map((b) => `<tr class="click" data-href="#/b/${b.id}"><td>${fd(b.given_on)}</td>${svc === 'dry' ? `<td>${esc(b.shop || '')}</td><td>${fd(b.ready_on)}</td>` : ''}
        <td>${b.returned_on ? fd(b.returned_on) : '<span class="muted">—</span>'}</td><td class="num">${b.pieces}</td><td class="num">${rs(b.predicted)}</td>
        <td class="num">${b.asked_amount != null ? rs(b.asked_amount) : '<span class="muted">—</span>'}</td>
        <td class="num">${b.asked_amount != null && Math.abs(b.diff) >= 1 ? `<span class="${b.diff > 0 ? 'over' : ''}">${b.diff > 0 ? '+' : '−'}${rs(Math.abs(b.diff))}</span>` : '<span class="muted">0</span>'}</td>
        <td class="num">${b.due ? rs(b.due) : '<span class="muted">—</span>'}</td><td>${statusPill(b)}</td></tr>`).join('');
      body = `<div class="bcards has-table">${cards}</div>
        <div class="card flush tablebox"><table class="ledger"><thead><tr><th>Given</th>${svc === 'dry' ? '<th>Shop</th><th>Ready</th>' : ''}
        <th>${svc === 'dry' ? 'Picked up' : 'Returned'}</th><th>Pieces</th><th>Predicted</th><th>${svc === 'dry' ? 'Bill' : 'He asked'}</th><th>Difference</th><th>Balance</th><th>Status</th></tr></thead>
        <tbody>${rows}</tbody></table></div>`;
    }
    $('#chips', v).innerHTML = filters.map(([k, l]) => `<button class="chip ${f === k ? 'on' : ''}" data-f="${k}">${l}</button>`).join('');
    $('#body', v).innerHTML = body;
  };

  const v = mount(svc, `<div class="stack">
    <div class="between"><h1>${SVC[svc].name}</h1><a class="btn ${svc === 'dry' ? 'orange' : 'primary'}" href="#/${svc}/new">${icon('plus', '#fff', 16)}${svc === 'dry' ? 'Give clothes' : 'Give clothes'}</a></div>
    <div class="card stack" style="gap:12px">
      <div class="grid3"><div><div class="xs muted">To pay</div><div class="mid num">${rs(T.due)}</div></div>
        <div><div class="xs muted">${SVC[svc].out}</div><div class="mid num">${T.piecesOut} pcs</div></div>
        <div><div class="xs muted">Charged extra (all)</div><div class="mid num ${overTotal > 0 ? 'over' : ''}">${rs(overTotal)}</div></div></div>
      ${T.credit > 0 ? `<div class="small" style="color:var(--green)">You have ${rs(T.credit)} paid in advance. It is used for the next bill.</div>` : ''}
      ${T.due > 0 ? `<a class="btn soft" href="#/pay/${svc}">Pay &amp; settle ${rs(T.due)}</a>` : ''}
    </div>
    <div class="chips" id="chips"></div><div id="body"></div></div>`);
  v.addEventListener('click', async (e) => {
    const chip = e.target.closest('[data-f]');
    if (chip) { f = chip.dataset.f; draw(); return; }
    const tr = e.target.closest('tr[data-href]');
    if (tr) { go(tr.dataset.href); return; }
    const undo = e.target.closest('[data-undo]');
    if (undo && confirm('Remove this payment? The amount will show as unpaid again.')) {
      await api('/api/payments/' + undo.dataset.undo, { method: 'DELETE' });
      await refresh(); toast('Payment removed'); viewList(svc);
    }
  });
  draw();
}

// ---------- give clothes / edit form ----------
function viewForm(svcArg, editId) {
  const ex = editId ? S.batches.find((b) => b.id === editId) : null;
  if (editId && !ex) return go('#/');
  const svc = ex ? ex.service : svcArg;
  const dry = svc === 'dry';
  const price = S.items.filter((i) => i.service === svc);
  // rows: price list items, plus any items saved in this batch that are no longer in the list
  const rows = price.map((i) => ({ name: i.name, unit_price: i.price, qty: 0, fixed: true }));
  if (ex) for (const it of ex.items) {
    const r = rows.find((x) => x.name === it.name && x.unit_price === it.unit_price);
    if (r) r.qty = it.qty; else rows.push({ name: it.name, unit_price: it.unit_price, qty: it.qty, fixed: false });
  }
  let photo; // undefined = unchanged, '' = removed, data URL = new
  const today = todayISO();
  const d = {
    given_on: ex?.given_on || today,
    remind_days: ex?.remind_days ?? S.settings.laundry_remind_days,
    ready_on: ex?.ready_on || addDays(today, 4)
  };
  const accent = dry ? 'orange' : 'primary';
  const v = mount(svc, `<form class="stack" id="f" autocomplete="off">
    ${topbar(ex ? 'Edit' : dry ? 'Give dry cleaning' : 'Give laundry', ex ? `#/b/${ex.id}` : `#/${svc}`)}
    ${dry ? `<div class="grid2"><label class="f">Shop<input class="in" name="shop" list="shops" required value="${esc(ex?.shop || S.shops[0] || '')}" placeholder="Shop name">
        <datalist id="shops">${S.shops.map((s) => `<option value="${esc(s)}">`).join('')}</datalist></label>
      <label class="f">Bill / token no.<input class="in" name="bill_no" value="${esc(ex?.bill_no || '')}" placeholder="Optional"></label></div>` : ''}
    <div class="grid2"><label class="f">Given on<input class="in" type="date" name="given_on" required value="${d.given_on}"></label>
      ${dry ? `<label class="f">Ready on<input class="in" type="date" name="ready_on" value="${d.ready_on}"></label>`
        : `<label class="f">Remind if not back in<select class="in" name="remind_days">${[1, 2, 3, 4, 5, 6, 7, 10, 14].map((n) => `<option value="${n}" ${n === Number(d.remind_days) ? 'selected' : ''}>${plural(n, 'day')}</option>`).join('')}<option value="" ${d.remind_days == null ? 'selected' : ''}>No reminder</option></select></label>`}</div>
    ${ex?.returned_on ? `<div class="grid2"><label class="f">${dry ? 'Picked up on' : 'Returned on'}<input class="in" type="date" name="returned_on" value="${ex.returned_on}"></label>
      <label class="f">${dry ? 'Bill amount (₹)' : 'Amount he asked (₹)'}<input class="in" inputmode="decimal" name="asked_amount" value="${ex.asked_amount ?? ''}"></label></div>` : ''}
    <div class="between"><div class="small bold muted">Count the clothes</div><a class="small bold" href="#/prices">Edit prices</a></div>
    <div class="card flush list" id="rows"></div>
    ${dry && !ex?.returned_on ? `<label class="f">Bill amount (₹) — leave empty to use the predicted amount
      <input class="in amount" inputmode="decimal" name="asked_amount" value="${ex?.asked_amount ?? ''}" placeholder="₹"></label><div id="cmp" class="small"></div>` : ''}
    <div class="row" style="align-items:flex-start">
      <div id="ph"></div>
      <label class="f grow">Note<textarea class="in" name="note" placeholder="${dry ? 'e.g. stain on left sleeve' : 'e.g. 2 shirts need starch'}">${esc(ex?.note || '')}</textarea></label>
    </div>
    <input type="file" accept="image/*" id="file" class="hidden">
    <div class="actionbar"><div class="between"><div><div class="xs muted"><span id="pcs">0</span> pieces · predicted</div>
      <div class="big num" style="font-size:26px" id="tot">₹0</div></div></div>
      <button class="btn lg ${accent}" type="submit">${ex ? 'Save changes' : dry ? 'Save — given to shop' : 'Save — clothes given'}</button></div>
  </form>`);
  const form = $('#f', v);

  const drawRows = () => {
    $('#rows', v).innerHTML = rows.map((r, i) => `<div class="stepper">
      <div class="grow">${r.fixed ? `<div style="font-weight:500">${esc(r.name)}</div><div class="xs muted">${rs(r.unit_price)} each</div>`
        : `<div class="row" style="gap:6px"><input class="in" style="height:38px;font-size:15px" data-name="${i}" value="${esc(r.name)}" placeholder="Item">
           <input class="in" style="height:38px;width:76px;font-size:15px" inputmode="decimal" data-price="${i}" value="${r.unit_price || ''}" placeholder="₹"></div>`}</div>
      <button type="button" class="round" data-dec="${i}" aria-label="Remove one ${esc(r.name)}">−</button>
      <div class="q num" id="q${i}">${r.qty}</div>
      <button type="button" class="round plus ${dry ? 'o' : ''}" data-inc="${i}" aria-label="Add one ${esc(r.name)}">+</button></div>`).join('') +
      `<button type="button" class="btn block" style="border:none;border-radius:0 0 14px 14px;color:var(--${dry ? 'orange' : 'blue'})" id="addrow">+ Add other item</button>`;
  };
  const totals = () => {
    const pcs = rows.reduce((s, r) => s + r.qty, 0);
    const tot = rows.reduce((s, r) => s + r.qty * (Number(r.unit_price) || 0), 0);
    $('#pcs', v).textContent = pcs;
    $('#tot', v).textContent = rs(tot);
    const cmp = $('#cmp', v);
    if (cmp) {
      const asked = Number(form.asked_amount.value);
      cmp.innerHTML = form.asked_amount.value && tot ? (Math.abs(asked - tot) < 1 ? '<span style="color:var(--green)">Matches your price list.</span>'
        : `<span class="over">${rs(Math.abs(asked - tot))} ${asked > tot ? 'more' : 'less'} than your price list (${rs(tot)}).</span>`) : '';
    }
  };
  const drawPhoto = () => {
    const src = photo === undefined ? (ex?.has_photo ? `/api/batches/${ex.id}/photo` : '') : photo;
    $('#ph', v).innerHTML = src
      ? `<div class="stack" style="gap:4px;align-items:center"><img class="thumb" src="${esc(src)}" alt="${dry ? 'Bill' : 'Clothes'} photo"><button type="button" class="btn sm" id="rmph">Remove</button></div>`
      : `<button type="button" class="photo-slot" id="addph">${icon('camera', 'currentColor', 22)}<br>${dry ? 'Bill photo' : 'Photo of pile'}</button>`;
  };
  drawRows(); totals(); drawPhoto();

  v.addEventListener('click', (e) => {
    const inc = e.target.closest('[data-inc]'), dec = e.target.closest('[data-dec]');
    if (inc || dec) {
      const i = Number((inc || dec).dataset[inc ? 'inc' : 'dec']);
      rows[i].qty = Math.max(0, rows[i].qty + (inc ? 1 : -1));
      $('#q' + i, v).textContent = rows[i].qty; totals(); formDirty = true; return;
    }
    if (e.target.closest('#addrow')) { rows.push({ name: '', unit_price: 0, qty: 1, fixed: false }); drawRows(); totals(); $(`[data-name="${rows.length - 1}"]`, v)?.focus(); return; }
    if (e.target.closest('#addph')) { $('#file', v).click(); return; }
    if (e.target.closest('#rmph')) { photo = ''; drawPhoto(); }
  });
  v.addEventListener('input', (e) => {
    formDirty = true;
    if (e.target.dataset.name != null) rows[Number(e.target.dataset.name)].name = e.target.value;
    if (e.target.dataset.price != null) { rows[Number(e.target.dataset.price)].unit_price = Number(e.target.value) || 0; totals(); }
    if (e.target.name === 'asked_amount') totals();
  });
  $('#file', v).addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try { photo = await shrinkImage(file); drawPhoto(); } catch { toast('Could not read that photo'); }
    e.target.value = '';
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd2 = new FormData(form);
    const body = {
      service: svc, given_on: fd2.get('given_on'), shop: fd2.get('shop') || null, bill_no: fd2.get('bill_no') || null,
      ready_on: fd2.get('ready_on') || null, remind_days: dry ? null : (fd2.get('remind_days') || null),
      asked_amount: fd2.get('asked_amount') ?? (ex ? ex.asked_amount : null), note: fd2.get('note') || null,
      items: rows.filter((r) => r.qty > 0 && r.name.trim()).map((r) => ({ name: r.name, unit_price: r.unit_price, qty: r.qty }))
    };
    if (!body.items.length) return toast('Add at least one piece of clothing');
    if (photo !== undefined) body.photo = photo;
    const btn = $('button[type=submit]', form); btn.disabled = true;
    try {
      if (ex) {
        Object.assign(body, { returned_on: fd2.get('returned_on') || ex.returned_on, pieces_returned: ex.pieces_returned });
        await api('/api/batches/' + ex.id, { method: 'PUT', body });
        await refresh(); formDirty = false; toast('Saved'); go('#/b/' + ex.id);
      } else {
        const r = await api('/api/batches', { method: 'POST', body });
        await refresh(); formDirty = false; toast('Saved'); go('#/b/' + r.id);
      }
    } catch (err) { toast(err.message); btn.disabled = false; }
  });
}

// Make phone photos small enough to store (max 1600px, JPEG)
function shrinkImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const max = 1600;
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      let q = 0.75, out = c.toDataURL('image/jpeg', q);
      while (out.length > 1_200_000 && q > 0.3) { q -= 0.15; out = c.toDataURL('image/jpeg', q); }
      resolve(out);
    };
    img.onerror = reject;
    img.src = url;
  });
}

// ---------- one batch ----------
function viewBatch(id) {
  const b = S.batches.find((x) => x.id === id);
  if (!b) return go('#/');
  const dry = b.service === 'dry';
  const accent = dry ? 'orange' : 'primary';
  const pays = S.payments.filter((p) => p.batch_id === b.id);
  const title = dry ? (b.shop || 'Dry cleaner') : `Laundry · ${b.pieces} pcs`;
  const sub = `${dry && b.bill_no ? 'Bill ' + esc(b.bill_no) + ' · ' : ''}Given ${fd(b.given_on)}${b.created_by ? ' by ' + esc(byWho(b.created_by)) : ''}`;

  const itemsCard = `<div class="card"><div class="between" style="margin-bottom:6px"><h2>Items</h2><span class="xs muted">at prices on the day given</span></div>
    ${b.items.map((i) => `<div class="kv"><span>${i.qty} × ${esc(i.name)} <span class="muted">@ ${rs(i.unit_price)}</span></span><span class="num">${rs(i.qty * i.unit_price)}</span></div>`).join('')}
    <div class="kv bold" style="border-top:1px solid var(--line);margin-top:6px;padding-top:8px"><span>Predicted · ${b.pieces} pcs</span><span class="num">${rs(b.predicted)}</span></div>
    ${b.asked_amount != null ? `<div class="kv bold"><span>${dry ? 'Bill amount' : 'He asked'}</span><span class="num">${rs(b.asked_amount)} ${diffText(b)}</span></div>` : ''}
    ${b.note ? `<div class="small muted" style="margin-top:6px">Note: ${esc(b.note)}</div>` : ''}</div>`;

  const datesCard = `<div class="card" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(78px,1fr));gap:8px">
    <div><div class="xs muted">Given</div><div class="bold small">${fd(b.given_on)}</div></div>
    ${dry ? `<div><div class="xs muted">Ready on</div><div class="bold small">${fd(b.ready_on)}</div></div>` : ''}
    <div><div class="xs muted">${dry ? 'Picked up' : 'Returned'}</div><div class="bold small">${b.returned_on ? fd(b.returned_on) : '—'}</div></div>
    <div><div class="xs muted">${b.returned_on ? 'Took' : dry && b.status === 'ready' ? 'Waiting' : 'Out for'}</div>
      <div class="bold small ${b.overdue || b.waiting ? 'over' : ''}">${dry && b.status === 'ready' ? plural(b.waiting, 'day') : plural(b.daysOut, 'day')}</div></div></div>`;

  const photoCard = b.has_photo ? `<div class="card"><div class="xs muted" style="margin-bottom:8px">${dry ? 'Bill photo' : 'Photo'}</div>
    <a href="/api/batches/${b.id}/photo" target="_blank" rel="noopener"><img class="photo" src="/api/batches/${b.id}/photo" alt="${dry ? 'Bill' : 'Clothes'} photo"></a></div>` : '';

  const payRow = `<div class="grid2"><label class="f">Amount (₹)<input class="in" inputmode="decimal" name="pay_amount" value="${Math.round(b.due) || ''}"></label>
    <label class="f">Paid by<select class="in" name="method"><option>cash</option><option>UPI</option><option>card</option></select></label></div>`;

  let action = '';
  if (!dry && !b.returned_on) {
    action = `<form class="stack" id="ret"><h2>Clothes came back</h2>
      <div class="grid2"><label class="f">Returned on<input class="in" type="date" name="returned_on" value="${todayISO()}" required></label>
        <label class="f">Pieces received<input class="in" inputmode="numeric" name="pieces_returned" value="${b.pieces}"></label></div>
      <div id="miss" class="small"></div>
      <label class="f">Amount he asked for (₹)<input class="in amount" inputmode="decimal" name="asked_amount" placeholder="₹" required></label>
      <div id="cmp"></div>
      <div class="small bold muted">Payment</div>
      <div class="seg" id="paymode"><button type="button" data-m="now" class="on">Paid now</button><button type="button" data-m="part">Part paid</button><button type="button" data-m="later">Pay later</button></div>
      <div id="payfields">${payRow}</div>
      <div class="actionbar"><button class="btn lg primary" type="submit">Save</button></div></form>`;
  } else if (dry && !b.returned_on) {
    action = `<div class="card" style="background:var(--ink);color:#fff;border:none"><div class="stack" style="gap:10px">
        <b>Pickup slip for anyone</b><div class="small" style="color:#C9CED8">Shop, bill no., items, ${rs(b.due)} and the bill photo in one link. Send it on WhatsApp to whoever is going.</div>
        <button class="btn" data-share="${b.id}">Share pickup slip</button></div></div>
      <div class="card small muted">${icon('clock', 'var(--orange)', 16)} Reminders go to everyone on ${b.ready_on ? fd(b.ready_on) : 'the ready day'}, then every ${plural(S.settings.dry_repeat_days, 'day')} until it is picked up.</div>
      <form class="stack" id="pick"><h2>Picked up</h2>
        <div class="grid2"><label class="f">Picked up on<input class="in" type="date" name="returned_on" value="${todayISO()}" required></label>
          <label class="f">Pieces received<input class="in" inputmode="numeric" name="pieces_returned" value="${b.pieces}"></label></div>
        <div class="seg" id="paymode"><button type="button" data-m="now" class="on">Paid now</button><button type="button" data-m="part">Part paid</button><button type="button" data-m="later">Pay later</button></div>
        <div id="payfields">${payRow}</div>
        <div class="actionbar"><button class="btn lg orange" type="submit">Picked up</button></div></form>`;
  } else {
    action = `<div class="card stack" style="gap:8px"><div class="between"><h2>Payment</h2>${statusPill(b)}</div>
      <div class="kv"><span class="muted">To pay</span><b class="num">${rs(b.amount)}</b></div>
      <div class="kv"><span class="muted">Paid</span><b class="num">${rs(b.paid)}</b></div>
      <div class="kv"><span class="muted">Balance</span><b class="num">${rs(b.due)}</b></div>
      ${b.fromCredit ? `<div class="xs muted">${rs(b.fromCredit)} covered by money paid in advance</div>` : ''}
      ${pays.map((p) => `<div class="xs muted">${rs(p.amount)} paid ${fd(p.paid_on)} · ${esc(p.method || 'cash')}${p.created_by ? ' · by ' + esc(byWho(p.created_by)) : ''}</div>`).join('')}
      ${b.returned_on && b.pieces_returned != null && b.pieces_returned < b.pieces ? `<div class="small over">Only ${b.pieces_returned} of ${b.pieces} pieces came back.</div>` : ''}
      ${b.returned_by ? `<div class="xs muted">${dry ? 'Picked up' : 'Received'} by ${esc(byWho(b.returned_by))}</div>` : ''}</div>
      ${b.due > 0 ? `<form class="card stack" id="pay"><h2>Record a payment</h2>${payRow}<div class="grid2">
        <label class="f">Date<input class="in" type="date" name="paid_on" value="${todayISO()}"></label><div></div></div>
        <button class="btn ${accent}" type="submit">Save payment</button></form>` : ''}`;
  }

  const v = mount(b.service, `<div class="stack">
    ${topbar(title, `#/${b.service}`, `<a class="iconbtn" href="#/b/${b.id}/edit" aria-label="Edit">${icon('edit', 'currentColor', 18)}</a>`, sub)}
    <div class="row">${statusPill(b)}${b.due > 0 && b.returned_on ? `<span class="small muted">${rs(b.due)} to pay</span>` : ''}</div>
    <div class="two-col"><div class="stack">${datesCard}${itemsCard}${photoCard}</div><div class="stack">${action}
      <div class="row wrap">${b.returned_on ? `<button class="btn sm" id="unret">Undo ${dry ? 'pickup' : 'return'}</button>` : ''}
        <button class="btn sm danger" id="del">Delete</button></div></div></div></div>`);

  bindShare(v);
  let mode = 'now';
  const pm = $('#paymode', v);
  if (pm) pm.addEventListener('click', (e) => {
    const bt = e.target.closest('[data-m]'); if (!bt) return;
    mode = bt.dataset.m;
    $$('button', pm).forEach((x) => x.classList.toggle('on', x === bt));
    $('#payfields', v).classList.toggle('hidden', mode === 'later');
    const amt = $('[name=pay_amount]', v);
    if (mode === 'part') { amt.value = ''; amt.focus(); }
    if (mode === 'now') amt.value = Math.round(dry ? b.due : (Number($('[name=asked_amount]', v)?.value) || b.predicted)) || '';
  });

  const ret = $('#ret', v);
  if (ret) {
    const upd = () => {
      const asked = Number(ret.asked_amount.value);
      const pr = Number(ret.pieces_returned.value);
      $('#miss', v).innerHTML = ret.pieces_returned.value && pr < b.pieces ? `<span class="over">${b.pieces - pr} piece${b.pieces - pr > 1 ? 's' : ''} missing — check before you pay.</span>` : '';
      if (mode === 'now') ret.pay_amount.value = ret.asked_amount.value;
      if (!ret.asked_amount.value) { $('#cmp', v).innerHTML = `<div class="small muted">Your price list says ${rs(b.predicted)}.</div>`; return; }
      const diff = asked - b.predicted;
      $('#cmp', v).innerHTML = Math.abs(diff) < 1
        ? `<div class="card small" style="background:var(--green-bg);border-color:#BFE3CD;color:var(--green)"><b>Matches your price list (${rs(b.predicted)}).</b></div>`
        : `<div class="card warn stack" style="gap:6px"><div class="between"><b>${rs(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than your price list</b></div>
          ${b.items.map((i) => `<div class="kv small" style="padding:0"><span>${i.qty} × ${esc(i.name)} @ ${rs(i.unit_price)}</span><span>${rs(i.qty * i.unit_price)}</span></div>`).join('')}
          <div class="kv small bold" style="border-top:1px solid var(--orange-line);padding-top:6px"><span>Predicted</span><span>${rs(b.predicted)}</span></div>
          <div class="xs">Ask him about the difference, or add a note (e.g. "starch extra") with Edit later.</div></div>`;
    };
    ret.addEventListener('input', upd); upd();
    ret.addEventListener('submit', async (e) => {
      e.preventDefault();
      const body = { returned_on: ret.returned_on.value, pieces_returned: ret.pieces_returned.value, asked_amount: ret.asked_amount.value,
        pay_amount: mode === 'later' ? null : ret.pay_amount.value, method: ret.method.value };
      await submit(ret, () => api(`/api/batches/${b.id}/return`, { method: 'POST', body }), 'Saved');
    });
  }
  const pick = $('#pick', v);
  if (pick) pick.addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = { returned_on: pick.returned_on.value, pieces_returned: pick.pieces_returned.value,
      pay_amount: mode === 'later' ? null : pick.pay_amount.value, method: pick.method.value };
    await submit(pick, () => api(`/api/batches/${b.id}/return`, { method: 'POST', body }), 'Marked as picked up');
  });
  const pay = $('#pay', v);
  if (pay) pay.addEventListener('submit', async (e) => {
    e.preventDefault();
    const body = { service: b.service, batch_id: b.id, amount: pay.pay_amount.value, method: pay.method.value, paid_on: pay.paid_on.value };
    await submit(pay, () => api('/api/payments', { method: 'POST', body }), 'Payment saved');
  });
  $('#unret', v)?.addEventListener('click', async () => {
    if (!confirm(`Mark this as not ${dry ? 'picked up' : 'returned'} yet? Payments stay as they are.`)) return;
    await api(`/api/batches/${b.id}/undo-return`, { method: 'POST' }); await refresh(); viewBatch(b.id);
  });
  $('#del', v).addEventListener('click', async () => {
    if (!confirm('Delete this entry? Any money already paid for it will be kept as advance credit.')) return;
    await api('/api/batches/' + b.id, { method: 'DELETE' }); await refresh(); toast('Deleted'); go('#/' + b.service);
  });

  async function submit(form, call, msg) {
    const btn = $('button[type=submit]', form); btn.disabled = true;
    try { await call(); await refresh(); toast(msg); viewBatch(b.id); } catch (err) { toast(err.message); btn.disabled = false; }
  }
}

// ---------- pay & settle ----------
function viewSettle(svc) {
  const T = S.totals[svc];
  const due = S.batches.filter((b) => b.service === svc && b.due > 0).sort((a, b) => (a.given_on + a.id).localeCompare(b.given_on + b.id));
  const v = mount(svc, `<form class="stack" id="f">${topbar('Pay & settle', `#/${svc}`, '', SVC[svc].name)}
    <div class="card dark"><div class="small muted">Total to pay</div><div class="big num">${rs(T.due)}</div></div>
    <label class="f">Amount you are paying (₹)<input class="in amount" inputmode="decimal" name="amount" value="${Math.round(T.due)}" required></label>
    <div class="grid2"><label class="f">Date<input class="in" type="date" name="paid_on" value="${todayISO()}"></label>
      <label class="f">Paid by<select class="in" name="method"><option>cash</option><option>UPI</option><option>card</option></select></label></div>
    <label class="f">Note<input class="in" name="note" placeholder="Optional"></label>
    <div class="card"><h2 style="margin-bottom:6px">How it will be split</h2><div id="split"></div><div class="xs muted" style="margin-top:6px">Oldest bills are cleared first.</div></div>
    <div class="actionbar"><button class="btn lg ${svc === 'dry' ? 'orange' : 'primary'}" type="submit">Save payment</button></div></form>`);
  const f = $('#f', v);
  const upd = () => {
    let left = Number(f.amount.value) || 0;
    const lines = due.map((b) => { const t = Math.min(left, b.due); left -= t; return { b, t }; });
    $('#split', v).innerHTML = lines.map(({ b, t }) => `<div class="kv small"><span>Given ${fd(b.given_on)}${b.shop ? ' · ' + esc(b.shop) : ''} <span class="muted">(${rs(b.due)} due)</span></span>
      <span class="num ${t >= b.due ? '' : 'muted'}">${t ? rs(t) : '—'}${t >= b.due - 0.01 && t ? ' ✓' : ''}</span></div>`).join('') +
      (left > 0.01 ? `<div class="kv small" style="color:var(--green)"><span>Advance (used for the next bill)</span><span class="num">${rs(left)}</span></div>` : '');
  };
  f.addEventListener('input', upd); upd();
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('button[type=submit]', f); btn.disabled = true;
    try {
      await api('/api/payments', { method: 'POST', body: { service: svc, amount: f.amount.value, paid_on: f.paid_on.value, method: f.method.value, note: f.note.value } });
      await refresh(); toast('Payment saved'); go('#/' + svc);
    } catch (err) { toast(err.message); btn.disabled = false; }
  });
}

// ---------- price list ----------
function viewPrices() {
  let svc = sessionStorage.getItem('prices-tab') || 'laundry';
  let rows;
  const load = () => { rows = S.items.filter((i) => i.service === svc).map((i) => ({ id: i.id, name: i.name, price: i.price })); };
  const v = mount('prices', `<div class="stack"><h1>Price list</h1>
    <div class="seg" id="seg"><button data-s="laundry">Laundry</button><button data-s="dry">Dry cleaning</button></div>
    <div class="small muted" id="hint"></div><div class="card flush list" id="rows"></div>
    <div class="xs muted">Changing a price only affects new entries. Old entries keep the rate they were given at.</div>
    <div class="actionbar"><button class="btn lg primary" id="save">Save prices</button></div></div>`);
  const draw = () => {
    $$('#seg button', v).forEach((b) => b.classList.toggle('on', b.dataset.s === svc));
    $('#hint', v).textContent = svc === 'laundry' ? 'Used to predict what the laundry person should ask.' : 'Used to check the dry cleaner’s bill.';
    $('#rows', v).innerHTML = rows.map((r, i) => `<div class="stepper" style="padding:6px 8px 6px 14px">
      <input class="in grow" style="height:42px;border:none;padding:0;font-size:15px" data-n="${i}" value="${esc(r.name)}" placeholder="Clothing type" aria-label="Clothing type">
      <label class="row" style="gap:4px;border:1px solid var(--line);border-radius:10px;padding:0 10px;height:42px;width:100px;color:var(--muted)">₹
        <input style="border:none;outline:none;width:56px;font-weight:600;font-size:15px;background:none" inputmode="decimal" data-p="${i}" value="${r.price}" aria-label="Price"></label>
      <button class="iconbtn" style="width:40px;height:40px;border:none" data-x="${i}" aria-label="Remove ${esc(r.name)}">×</button></div>`).join('') +
      '<button class="btn block" style="border:none;border-radius:0 0 14px 14px;color:var(--blue)" id="add">+ Add clothing type</button>';
  };
  load(); draw();
  v.addEventListener('click', async (e) => {
    const s = e.target.closest('[data-s]');
    if (s) { svc = s.dataset.s; sessionStorage.setItem('prices-tab', svc); load(); draw(); return; }
    const x = e.target.closest('[data-x]');
    if (x) { rows.splice(Number(x.dataset.x), 1); draw(); return; }
    if (e.target.closest('#add')) { rows.push({ name: '', price: 0 }); draw(); $(`[data-n="${rows.length - 1}"]`, v).focus(); return; }
    if (e.target.closest('#save')) {
      try { await api('/api/items/' + svc, { method: 'PUT', body: { items: rows } }); await refresh(); load(); draw(); toast('Prices saved'); } catch (err) { toast(err.message); }
    }
  });
  v.addEventListener('input', (e) => {
    if (e.target.dataset.n != null) rows[Number(e.target.dataset.n)].name = e.target.value;
    if (e.target.dataset.p != null) rows[Number(e.target.dataset.p)].price = e.target.value;
  });
}

// ---------- family & reminders ----------
async function viewSettings() {
  const st = S.settings;
  const pushOK = 'serviceWorker' in navigator && 'PushManager' in window && window.isSecureContext;
  const isiOS = /iPhone|iPad/.test(navigator.userAgent);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const hours = Array.from({ length: 24 }, (_, h) => `<option value="${h}" ${h === st.reminder_hour ? 'selected' : ''}>${((h + 11) % 12) + 1}:00 ${h < 12 ? 'AM' : 'PM'}</option>`).join('');
  const v = mount('settings', `<div class="stack">${topbar('Family & reminders', '#/')}
    <div class="two-col"><div class="stack">
      <div class="card stack" style="gap:10px"><h2>Phone notifications on this device</h2>
        <div class="small muted" id="pushState"></div>
        <div class="row wrap"><button class="btn primary" id="pushOn">Turn on</button><button class="btn hidden" id="pushOff">Turn off</button></div>
        ${!pushOK ? `<div class="xs muted">${window.isSecureContext ? 'This browser does not support notifications.' : 'Phone notifications need the app to be opened over https (the Cloudflare version). Email reminders still work.'}</div>` : ''}
        ${pushOK && isiOS && !standalone ? '<div class="xs muted">On iPhone: tap Share → “Add to Home Screen”, open Home dues from there, then turn notifications on.</div>' : ''}</div>
      <div class="card stack" style="gap:10px"><h2>Reminder schedule</h2>
        <form class="stack" id="sched" style="gap:10px">
        <label class="f">Send reminders each day at<select class="in" name="reminder_hour">${hours}</select></label>
        <label class="f">Laundry: default “remind if not back in”<select class="in" name="laundry_remind_days">${[1, 2, 3, 4, 5, 6, 7, 10, 14].map((n) => `<option value="${n}" ${n === st.laundry_remind_days ? 'selected' : ''}>${plural(n, 'day')}</option>`).join('')}</select></label>
        <label class="f">Dry cleaning: once ready, remind every<select class="in" name="dry_repeat_days">${[1, 2, 3, 4, 5, 7].map((n) => `<option value="${n}" ${n === st.dry_repeat_days ? 'selected' : ''}>${plural(n, 'day')}</option>`).join('')}</select></label>
        <label class="f">Weekly “total to pay” reminder on<select class="in" name="unpaid_day">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => `<option ${d === st.unpaid_day ? 'selected' : ''}>${d}</option>`).join('')}</select></label>
        <button class="btn primary" type="submit">Save schedule</button></form>
        <button class="btn" id="test">Send me a test reminder now</button>
        <div class="xs muted">Gmail reminders: ${st.gmail ? '<span style="color:var(--green)">set up</span>' : 'not set up yet — see the README to connect a Gmail account'}.</div></div>
    </div><div class="stack">
      <div class="card stack" style="gap:10px"><h2>Family</h2><div class="small muted">Everyone signs in with the home passcode and picks their name.</div>
        <div class="list" id="fam"></div><button class="btn" id="addm">+ Add family member</button></div>
      <form class="card stack" id="pass" style="gap:10px"><h2>Home passcode</h2>
        <label class="f">New passcode<input class="in" type="password" name="new_passcode" minlength="4" autocomplete="new-password" required></label>
        <button class="btn" type="submit">Change passcode</button></form>
      <div class="card stack" style="gap:10px"><h2>You</h2><div class="small">Signed in as <b>${esc(S.me.name)}</b></div>
        <div class="row wrap"><a class="btn" href="/api/export.csv">Download all entries (CSV)</a><button class="btn danger" id="out">Sign out / switch person</button></div></div>
    </div></div></div>`);

  const fam = () => {
    $('#fam', v).innerHTML = S.members.map((m) => `<form class="stack" data-m="${m.id}" style="gap:8px;padding:10px 0">
      <div class="grid2"><input class="in" name="name" value="${esc(m.name)}" aria-label="Name" required><input class="in" name="email" type="email" value="${esc(m.email || '')}" placeholder="Gmail address" aria-label="Email"></div>
      <div class="between wrap"><label class="check"><input type="checkbox" name="email_reminders" ${m.email_reminders ? 'checked' : ''}> Email reminders</label>
        <label class="check"><input type="checkbox" name="active" ${m.active ? 'checked' : ''}> Can use the app</label>
        <button class="btn sm" type="submit">Save</button></div></form>`).join('');
  };
  fam();
  v.addEventListener('submit', async (e) => {
    const f = e.target;
    e.preventDefault();
    try {
      if (f.dataset.m) {
        const body = { name: f.name.value, email: f.email.value, email_reminders: f.email_reminders.checked, active: f.active.checked };
        if (f.dataset.m === 'new') await api('/api/members', { method: 'POST', body });
        else await api('/api/members/' + f.dataset.m, { method: 'PUT', body });
        await refresh(); fam(); toast('Saved');
      } else if (f.id === 'sched') {
        await api('/api/settings', { method: 'PUT', body: Object.fromEntries(new FormData(f)) }); await refresh(); toast('Schedule saved');
      } else if (f.id === 'pass') {
        await api('/api/settings', { method: 'PUT', body: { new_passcode: f.new_passcode.value } }); f.reset(); toast('Passcode changed — tell the family');
      }
    } catch (err) { toast(err.message); }
  });
  $('#addm', v).addEventListener('click', () => {
    $('#fam', v).insertAdjacentHTML('beforeend', `<form class="stack" data-m="new" style="gap:8px;padding:10px 0">
      <div class="grid2"><input class="in" name="name" placeholder="Name" required><input class="in" name="email" type="email" placeholder="Gmail address"></div>
      <div class="between"><label class="check"><input type="checkbox" name="email_reminders" checked> Email reminders</label><input type="checkbox" name="active" checked class="hidden">
        <button class="btn sm primary" type="submit">Add</button></div></form>`);
    $('[data-m=new] [name=name]', v).focus();
  });
  $('#test', v).addEventListener('click', async (e) => {
    e.target.disabled = true;
    try {
      const r = await api('/api/reminders/test', { method: 'POST' });
      toast(r.emails || r.pushes ? `Sent: ${r.emails} email, ${r.pushes} notification` : (r.errors[0] || 'Nothing to send to — turn on notifications or add your Gmail address'));
    } catch (err) { toast(err.message); }
    e.target.disabled = false;
  });
  $('#out', v).addEventListener('click', async () => { await api('/api/logout', { method: 'POST' }); S = null; showLogin(); });

  // push on/off
  const state = async () => {
    const el = $('#pushState', v);
    if (!pushOK) { el.textContent = 'Not available here.'; $('#pushOn', v).classList.add('hidden'); return; }
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    el.textContent = sub ? 'On — this device will get reminders.' : Notification.permission === 'denied' ? 'Blocked in your browser settings for this site.' : 'Off.';
    $('#pushOn', v).classList.toggle('hidden', !!sub);
    $('#pushOff', v).classList.toggle('hidden', !sub);
  };
  $('#pushOn', v).addEventListener('click', async () => {
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { toast('Notifications were not allowed'); return state(); }
      const reg = await navigator.serviceWorker.ready;
      const key = Uint8Array.from(atob(S.vapidKey.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
      await api('/api/push/subscribe', { method: 'POST', body: { endpoint: sub.endpoint } });
      toast('Notifications on');
    } catch (err) { toast('Could not turn on notifications: ' + err.message); }
    state();
  });
  $('#pushOff', v).addEventListener('click', async () => {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) { await api('/api/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } }); await sub.unsubscribe(); }
    toast('Notifications off'); state();
  });
  state();
}

// ---------- pickup slip sharing ----------
function bindShare(v) {
  v.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-share]');
    if (!btn) return;
    const b = S.batches.find((x) => x.id === Number(btn.dataset.share));
    const url = `${location.origin}/s/${b.share_token}`;
    const text = `Please pick up dry cleaning from ${b.shop || 'the dry cleaner'}${b.bill_no ? ` (bill ${b.bill_no})` : ''}: ${itemsSummary(b, 5)}. Pay ${rs(b.due)}.`;
    if (navigator.share) {
      try { await navigator.share({ title: 'Pickup slip', text, url }); } catch { /* cancelled */ }
    } else {
      window.open(`https://wa.me/?text=${encodeURIComponent(text + '\n' + url)}`, '_blank', 'noopener');
    }
  });
}

// ---------- sign in / first-time setup ----------
function showSetup() {
  root.innerHTML = `<div class="center-screen"><form class="card stack" id="f"><div><h1>Welcome to Home dues</h1>
    <div class="small muted">Track laundry and dry cleaning for the whole home. Set this up once.</div></div>
    <label class="f">Home passcode (everyone in the home will use it)<input class="in" type="password" name="passcode" minlength="4" required autocomplete="new-password"></label>
    <div class="small bold muted">Family members (you first)</div><div id="mem" class="stack" style="gap:8px"></div>
    <button type="button" class="btn" id="add">+ Add another person</button>
    <div class="xs muted">Gmail addresses are only used for reminders. You can add or change them later.</div>
    <button class="btn lg primary" type="submit">Start</button></form></div>`;
  const add = () => $('#mem').insertAdjacentHTML('beforeend', `<div class="grid2"><input class="in" name="n" placeholder="Name"><input class="in" name="e" type="email" placeholder="Gmail (optional)"></div>`);
  add(); add();
  $('#add').onclick = add;
  $('#f').onsubmit = async (e) => {
    e.preventDefault();
    const members = $$('#mem .grid2').map((r) => ({ name: $('[name=n]', r).value, email: $('[name=e]', r).value }));
    try { await api('/api/setup', { method: 'POST', body: { passcode: e.target.passcode.value, members } }); await start(); } catch (err) { toast(err.message); }
  };
}

function showLogin() {
  root.innerHTML = `<div class="center-screen"><form class="card stack" id="f"><div><h1>Home dues</h1><div class="small muted">Enter the home passcode.</div></div>
    <label class="f">Passcode<input class="in" type="password" name="passcode" required autocomplete="current-password"></label>
    <div id="who" class="stack" style="gap:8px"></div><button class="btn lg primary" type="submit" id="go">Next</button></form></div>`;
  const f = $('#f');
  f.passcode.focus();
  f.onsubmit = async (e) => {
    e.preventDefault();
    try {
      const r = await api('/api/login', { method: 'POST', body: { passcode: f.passcode.value } });
      $('#go').classList.add('hidden');
      $('#who').innerHTML = '<div class="small bold muted">Who are you?</div>' + r.members.map((m) => `<button type="button" class="btn lg" data-id="${m.id}">${esc(m.name)}</button>`).join('');
      $('#who').onclick = async (ev) => {
        const b = ev.target.closest('[data-id]'); if (!b) return;
        try { await api('/api/login', { method: 'POST', body: { passcode: f.passcode.value, member_id: Number(b.dataset.id) } }); await start(); } catch (err) { toast(err.message); }
      };
    } catch (err) { toast(err.message); }
  };
}

async function start() {
  try {
    const st = await api('/api/status');
    if (st.setup) return showSetup();
    await refresh();
    render();
  } catch (err) {
    if (!S && !$('#f')) root.innerHTML = `<div class="center-screen"><div class="card stack"><h1>Can't reach Home dues</h1><div class="small muted">${esc(err.message)}</div><button class="btn primary" onclick="location.reload()">Try again</button></div></div>`;
  }
}

window.addEventListener('beforeunload', (e) => { if (formDirty) { e.preventDefault(); e.returnValue = ''; } });
// Refresh numbers when the app comes back to the front (someone else may have added something)
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState === 'visible' && S && !formDirty && !/new|edit/.test(location.hash) && !document.activeElement?.matches('input,textarea,select')) {
    try { await refresh(); render(); } catch { /* ignore */ }
  }
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
start();
