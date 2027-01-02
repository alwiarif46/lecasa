// Party ledger: one running account per party, built from invoices, payments and settlement discounts.
// Payments are matched by invoice id (not party name), so renaming a party keeps its history.
import { invoiceBalance } from "./invoice.js";
import { accountTotalLeft, advanceTotalLeft, isAccountPayment } from "./docs.js";

const n = (v) => Number(v) || 0;
const r2 = (v) => Math.round(n(v) * 100) / 100;
const day = (d) => String(d || "").slice(0, 10);

/** Whole days from date a to date b (ISO yyyy-mm-dd). */
export function daysBetween(a, b) {
  const x = Date.parse(`${day(a)}T00:00:00Z`);
  const y = Date.parse(`${day(b)}T00:00:00Z`);
  if (Number.isNaN(x) || Number.isNaN(y)) return 0;
  return Math.round((y - x) / 86400000);
}

/**
 * All ledger entries for a party, oldest first.
 * Debit raises what the party owes (invoice); credit lowers it (payment, settlement discount).
 */
// Money that moved: payments made from an advance are not new money (the advance was counted
// when it came in), and an advance created from a credit note is already in the credit note row.
const realPayment = (p) => !p.advance_id;
const receiptAdvance = (a) => a.status !== "cancelled" && ["receipt", "account"].includes(a.source || "receipt");

export function ledgerEntries({ invoices = [], payments = [], discounts = [], advances = [], creditNotes = [] }) {
  const live = invoices.filter((i) => i.status !== "cancelled");
  const ids = new Set(live.map((i) => i.id));
  const rows = [];
  advances.filter(receiptAdvance).forEach((a) =>
    rows.push({ key: `adv-${a.id}`, date: day(a.date), kind: isAccountPayment(a) ? "payment" : "advance", label: `${isAccountPayment(a) ? "Payment" : "Advance received"}${a.mode ? ` · ${a.mode.toUpperCase()}` : ""}`, ref: a.reference || "", note: a.notes || "", debit: 0, credit: n(a.amount) })
  );
  creditNotes.filter((c) => c.status !== "cancelled").forEach((c) =>
    rows.push({ key: `cn-${c.id}`, date: day(c.date), kind: "credit", label: "Credit note", ref: c.note_number, credit_note_id: c.id, note: c.invoice_number ? `against ${c.invoice_number}` : "", debit: 0, credit: n(c.total) })
  );
  live.forEach((i) =>
    rows.push({ key: `inv-${i.id}`, date: day(i.invoice_date), kind: "invoice", label: "Invoice", ref: i.invoice_number, invoice_id: i.id, debit: n(i.total), credit: 0 })
  );
  payments
    .filter((p) => ids.has(p.invoice_id) && realPayment(p))
    .forEach((p) =>
      rows.push({ key: `pay-${p.id}`, date: day(p.date), kind: "payment", label: `Payment${p.mode ? ` · ${p.mode.toUpperCase()}` : ""}`, ref: p.invoice_number, invoice_id: p.invoice_id, note: p.reference || "", debit: 0, credit: n(p.amount) })
    );
  discounts
    .filter((d) => d.kind === "settlement" && d.status !== "cancelled" && ids.has(d.invoice_id))
    .forEach((d) =>
      rows.push({ key: `disc-${d.id}`, date: day(d.date), kind: "discount", label: "Discount at settlement", ref: d.invoice_number, invoice_id: d.invoice_id, note: d.given_by ? `Agreed by ${d.given_by}` : "", debit: 0, credit: n(d.amount) })
    );
  // Same day: invoice before the money that settles it.
  const order = { invoice: 0, payment: 1, discount: 2, credit: 3, advance: 4 };
  return rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : order[a.kind] - order[b.kind]));
}

/**
 * The statement for a date range. Everything before `from` is carried in as the opening balance,
 * so the running balance is right whatever range is picked.
 */
export function partyLedger({ party = {}, invoices = [], payments = [], discounts = [], advances = [], creditNotes = [], from = "", to = "" }) {
  const all = ledgerEntries({ invoices, payments, discounts, advances, creditNotes });
  let opening = n(party.opening_balance);
  const inRange = [];
  all.forEach((e) => {
    if (from && e.date < from) opening += e.debit - e.credit;
    else if (!to || e.date <= to) inRange.push(e);
  });
  let bal = r2(opening);
  const rows = inRange.map((e) => {
    bal = r2(bal + e.debit - e.credit);
    return { ...e, balance: bal };
  });
  const debit = r2(inRange.reduce((s, e) => s + e.debit, 0));
  const credit = r2(inRange.reduce((s, e) => s + e.credit, 0));
  return { opening: r2(opening), rows, debit, credit, closing: r2(opening + debit - credit) };
}

/**
 * What is really owed on each open invoice, oldest first. Money paid on the account clears the opening
 * balance first, then the oldest invoices, so a party that has paid up is not shown as overdue.
 */
export function duesAfterAccount({ party = {}, invoices = [], advances = [] }) {
  let cover = Math.max(0, r2(accountTotalLeft(advances) - Math.max(0, n(party.opening_balance))));
  return invoices
    .filter((i) => i.status !== "cancelled" && invoiceBalance(i) >= 0.5)
    .sort((a, b) => day(a.invoice_date).localeCompare(day(b.invoice_date)))
    .map((invoice) => {
      const take = Math.min(cover, invoiceBalance(invoice));
      cover = r2(cover - take);
      return { invoice, due: r2(invoiceBalance(invoice) - take) };
    })
    .filter((x) => x.due >= 0.5);
}

/** Lifetime figures for the party header and the parties list. */
export function partySummary({ party = {}, invoices = [], payments = [], discounts = [], advances = [], creditNotes = [], today = "" }) {
  const live = invoices.filter((i) => i.status !== "cancelled");
  const ids = new Set(live.map((i) => i.id));
  const billed = r2(live.reduce((s, i) => s + n(i.total), 0));
  const received = r2(
    payments.filter((p) => ids.has(p.invoice_id) && realPayment(p)).reduce((s, p) => s + n(p.amount), 0) + advances.filter(receiptAdvance).reduce((s, a) => s + n(a.amount), 0)
  );
  const credited = r2(creditNotes.filter((c) => c.status !== "cancelled").reduce((s, c) => s + n(c.total), 0));
  const discounted = r2(
    discounts.filter((d) => d.kind === "settlement" && d.status !== "cancelled" && ids.has(d.invoice_id)).reduce((s, d) => s + n(d.amount), 0)
  );
  const balance = r2(n(party.opening_balance) + billed - received - discounted - credited);
  const open = live.filter((i) => invoiceBalance(i) >= 0.5);
  const dues = duesAfterAccount({ party, invoices, advances });
  const overdue = dues.filter(({ invoice: i }) => today && i.due_date && day(i.due_date) < today);
  const lastPayment = [...payments.filter((p) => ids.has(p.invoice_id) && realPayment(p)), ...advances.filter(receiptAdvance)].reduce((m, p) => (day(p.date) > m ? day(p.date) : m), "");
  const limit = n(party.credit_limit);
  return {
    billed,
    received,
    discounted,
    credited,
    balance,
    advance_left: advanceTotalLeft(advances),
    open_invoices: open.length,
    overdue_count: overdue.length,
    overdue_amount: r2(overdue.reduce((s, x) => s + x.due, 0)),
    account_left: accountTotalLeft(advances),
    dues,
    last_payment: lastPayment,
    credit_limit: limit,
    credit_used_pct: limit > 0 ? Math.round((Math.max(0, balance) / limit) * 100) : null,
    over_limit: limit > 0 && balance > limit,
  };
}

export const AGE_BUCKETS = [
  { key: "current", label: "Not yet due" },
  { key: "d30", label: "1–30 days" },
  { key: "d60", label: "31–60 days" },
  { key: "d90", label: "61–90 days" },
  { key: "d90p", label: "Over 90 days" },
];

/** How old the unpaid money is, by days past each invoice's due date (invoice date if none). Takes the dues from partySummary. */
export function agingBuckets(dues = [], today) {
  const out = { current: 0, d30: 0, d60: 0, d90: 0, d90p: 0 };
  dues.forEach(({ invoice: i, due }) => {
    const late = daysBetween(i.due_date || i.invoice_date, today);
    const k = late <= 0 ? "current" : late <= 30 ? "d30" : late <= 60 ? "d60" : late <= 90 ? "d90" : "d90p";
    out[k] = r2(out[k] + due);
  });
  return out;
}

/**
 * Split one receipt across open invoices, oldest first (or only the invoices given).
 * Returns [{invoice, amount}] and whatever could not be placed.
 */
export function allocatePayment(invoices = [], amount, onlyIds = null) {
  let left = r2(amount);
  const open = invoices
    .filter((i) => i.status !== "cancelled" && invoiceBalance(i) >= 0.5 && (!onlyIds || onlyIds.includes(i.id)))
    .sort((a, b) => (day(a.invoice_date) < day(b.invoice_date) ? -1 : day(a.invoice_date) > day(b.invoice_date) ? 1 : String(a.invoice_number).localeCompare(String(b.invoice_number))));
  const parts = [];
  for (const inv of open) {
    if (left < 0.5) break;
    const take = r2(Math.min(left, invoiceBalance(inv)));
    parts.push({ invoice: inv, amount: take });
    left = r2(left - take);
  }
  return { parts, unplaced: left };
}

/* ---------- GSTIN ---------- */

export const GST_STATES = {
  "01": "Jammu and Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand", "06": "Haryana",
  "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh", "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland",
  "14": "Manipur", "15": "Mizoram", "16": "Tripura", "17": "Meghalaya", "18": "Assam", "19": "West Bengal", "20": "Jharkhand",
  "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat", "26": "Dadra and Nagar Haveli and Daman and Diu",
  "27": "Maharashtra", "29": "Karnataka", "30": "Goa", "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry",
  "35": "Andaman and Nicobar Islands", "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh", "97": "Other Territory",
};

const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** Empty is fine (unregistered party). Otherwise checks shape, state code and the check digit. */
export function checkGstin(raw) {
  const g = String(raw || "").trim().toUpperCase();
  if (!g) return { ok: true, gstin: "" };
  if (!GSTIN_RE.test(g)) return { ok: false, gstin: g, error: "GSTIN should be 15 characters, like 24ABCDE1234F1Z5" };
  const state = GST_STATES[g.slice(0, 2)];
  if (!state) return { ok: false, gstin: g, error: `State code ${g.slice(0, 2)} is not a valid GST state` };
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const p = CHARS.indexOf(g[i]) * (i % 2 ? 2 : 1);
    sum += Math.floor(p / 36) + (p % 36);
  }
  const check = CHARS[(36 - (sum % 36)) % 36];
  if (check !== g[14]) return { ok: false, gstin: g, error: "This GSTIN has a typo (its last character does not match)" };
  return { ok: true, gstin: g, state, pan: g.slice(2, 12) };
}
