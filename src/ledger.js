// Works out, for every batch: predicted amount, amount to pay, paid, balance and status.
import { daysBetween } from './util.js';

export function buildLedger({ batches, batchItems, payments, today }) {
  const itemsBy = {};
  for (const it of batchItems) (itemsBy[it.batch_id] ||= []).push(it);
  const paidBy = {};
  const credit = { laundry: 0, dry: 0 };
  for (const p of payments) {
    if (p.batch_id) paidBy[p.batch_id] = (paidBy[p.batch_id] || 0) + p.amount;
    else credit[p.service] = (credit[p.service] || 0) + p.amount;
  }
  const out = batches.map((b) => {
    const items = itemsBy[b.id] || [];
    const pieces = items.reduce((s, i) => s + i.qty, 0);
    const predicted = items.reduce((s, i) => s + i.qty * i.unit_price, 0);
    const amount = b.asked_amount != null ? b.asked_amount : predicted;
    const paid = paidBy[b.id] || 0;
    const billed = b.service === 'dry' || !!b.returned_on; // laundry is only payable once returned
    const due = billed ? Math.max(0, amount - paid) : 0;
    const diff = b.asked_amount != null ? b.asked_amount - predicted : 0;
    let status;
    if (!b.returned_on) {
      if (b.service === 'laundry') status = 'out';
      else status = b.ready_on && b.ready_on <= today ? 'ready' : 'at_shop';
    } else status = paid >= amount - 0.01 ? 'paid' : paid > 0 ? 'part' : 'unpaid';
    const daysOut = b.returned_on ? daysBetween(b.given_on, b.returned_on) : daysBetween(b.given_on, today);
    const overdue = b.service === 'laundry' && !b.returned_on && b.remind_days && daysOut >= b.remind_days;
    const waiting = b.service === 'dry' && status === 'ready' ? daysBetween(b.ready_on, today) : 0;
    const { photo, ...rest } = b;
    return { ...rest, has_photo: !!photo, items, pieces, predicted, amount, paid, due, diff, status, daysOut, overdue, waiting };
  });
  // Money paid in advance (more than was owed) clears the oldest bills first
  for (const s of ['laundry', 'dry']) {
    const owing = out.filter((b) => b.service === s && b.due > 0).sort((a, b) => (a.given_on + a.id).localeCompare(b.given_on + b.id));
    for (const b of owing) {
      if (credit[s] <= 0.001) break;
      const take = Math.min(credit[s], b.due);
      credit[s] -= take; b.paid += take; b.due -= take; b.fromCredit = take;
      if (b.returned_on) b.status = b.due <= 0.01 ? 'paid' : 'part';
    }
  }
  const totals = {};
  for (const s of ['laundry', 'dry']) {
    const bs = out.filter((b) => b.service === s);
    totals[s] = {
      due: bs.reduce((t, b) => t + b.due, 0),
      credit: Math.max(0, credit[s]),
      unpaidCount: bs.filter((b) => b.due > 0).length,
      outCount: bs.filter((b) => !b.returned_on).length,
      piecesOut: bs.filter((b) => !b.returned_on).reduce((t, b) => t + b.pieces, 0)
    };
  }
  return { batches: out, totals };
}

// Splits a payment across unpaid batches, oldest first. Leftover becomes credit (batch_id null).
export function allocate(ledgerBatches, service, amount) {
  const rows = [];
  let left = amount;
  const due = ledgerBatches.filter((b) => b.service === service && b.due > 0)
    .sort((a, b) => (a.given_on + a.id).localeCompare(b.given_on + b.id));
  for (const b of due) {
    if (left <= 0) break;
    const take = Math.min(left, b.due);
    rows.push({ batch_id: b.id, amount: take });
    left -= take;
  }
  if (left > 0.001) rows.push({ batch_id: null, amount: left });
  return rows;
}
