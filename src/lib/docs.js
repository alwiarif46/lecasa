// Proformas, credit notes, delivery challans and advances: numbering and the money rules.
import { computeTotals, invoiceBalance, lineAmount } from "./invoice.js";

const n = (v) => Number(v) || 0;
const r2 = (v) => Math.round(n(v) * 100) / 100;

export const DOC_PREFIX = { proforma: "PI", credit: "CN", challan: "DC" };

/** Highest existing number for this prefix and year, plus one (PI-2027-0001). */
export function nextDocNumber(prefix, numbers, date = new Date()) {
  const head = `${prefix}-${date.getFullYear()}-`;
  const top = numbers.reduce((m, x) => (String(x || "").startsWith(head) ? Math.max(m, Number(String(x).slice(head.length)) || 0) : m), 0);
  return `${head}${String(top + 1).padStart(4, "0")}`;
}

/* ---------- Credit notes ---------- */

export const CREDIT_REASONS = [
  { value: "return", label: "Goods returned" },
  { value: "damage", label: "Damaged or defective" },
  { value: "rate", label: "Rate charged too high" },
  { value: "short", label: "Short supply" },
  { value: "discount", label: "Discount after sale" },
  { value: "other", label: "Other" },
];
export const creditReasonLabel = (v) => CREDIT_REASONS.find((r) => r.value === v)?.label || v || "—";

/** How much of each invoice line can still be credited, after earlier active credit notes. */
export function creditableLines(invoice, creditNotes = []) {
  const used = {};
  creditNotes
    .filter((c) => c.invoice_id === invoice.id && c.status !== "cancelled")
    .forEach((c) => (c.items || []).forEach((l) => (used[l.line] = r2((used[l.line] || 0) + n(l.qty)))));
  return (invoice.items || []).map((l, line) => ({ ...l, line, invoiced_qty: n(l.qty), credited_qty: used[line] || 0, max_qty: r2(n(l.qty) - (used[line] || 0)) }));
}

/** Credit already given on an invoice by active credit notes. */
export const creditedSoFar = (invoice, creditNotes = []) =>
  r2(creditNotes.filter((c) => c.invoice_id === invoice.id && c.status !== "cancelled").reduce((s, c) => s + n(c.total), 0));

/**
 * Totals for a credit note. Lines use the invoice's own rates, and the invoice-level discount
 * is carried in the same proportion, so the tax reversed matches the tax charged.
 */
export function creditNoteTotals(invoice, lines) {
  const sub = n(invoice.subtotal);
  const factor = sub > 0 ? n(invoice.taxable_value ?? sub) / sub : 1;
  const items = lines.filter((l) => n(l.qty) > 0).map((l) => ({ ...l, amount: lineAmount(l) }));
  const subtotal = items.reduce((s, l) => s + l.amount, 0);
  const discount = r2(subtotal * (1 - factor));
  return { items, ...computeTotals(items, discount, invoice.tax_mode), discount };
}

/**
 * Credit on a paid invoice cannot reduce below zero: the part beyond what is still owed
 * becomes an advance the party can use on its next invoice.
 */
export function splitCredit(invoice, amount) {
  const owed = invoiceBalance(invoice);
  const onInvoice = r2(Math.min(owed, n(amount)));
  return { onInvoice, overflow: r2(n(amount) - onInvoice) };
}

/* ---------- Advances ---------- */

export const advanceLeft = (a) => (a.status === "cancelled" ? 0 : r2(n(a.amount) - n(a.applied_amount)));
/**
 * A payment on the party's account (source "account") is kept in the same register as advances, but it
 * settles the running balance. It is never offered as an unused advance, and goes on a bill only when someone picks the bill.
 */
export const isAccountPayment = (a) => a.source === "account";
export const advanceTotalLeft = (advances = []) => r2(advances.filter((a) => !isAccountPayment(a)).reduce((s, a) => s + advanceLeft(a), 0));
export const accountTotalLeft = (advances = []) => r2(advances.filter(isAccountPayment).reduce((s, a) => s + advanceLeft(a), 0));

/** Use open advances (oldest first) against open invoices (oldest first). account true uses payments on account instead; ids limits it to those invoices. */
export function planAdvanceUse(advances = [], invoices = [], { account = false, ids = null } = {}) {
  const pool = advances.filter((a) => isAccountPayment(a) === account && advanceLeft(a) >= 0.5).sort((a, b) => String(a.date).localeCompare(String(b.date))).map((a) => ({ a, left: advanceLeft(a) }));
  const open = invoices.filter((i) => i.status !== "cancelled" && invoiceBalance(i) >= 0.5 && (!ids || ids.includes(i.id))).sort((a, b) => String(a.invoice_date).localeCompare(String(b.invoice_date))).map((i) => ({ i, left: invoiceBalance(i) }));
  const moves = [];
  for (const inv of open) {
    for (const p of pool) {
      if (inv.left < 0.5) break;
      if (p.left < 0.5) continue;
      const take = r2(Math.min(inv.left, p.left));
      moves.push({ advance: p.a, invoice: inv.i, amount: take });
      inv.left = r2(inv.left - take);
      p.left = r2(p.left - take);
    }
  }
  return moves;
}

/* ---------- Proformas and challans ---------- */

export const PROFORMA_STATUS = ["draft", "sent", "accepted", "converted", "expired", "cancelled"];
export const CHALLAN_PURPOSE = [
  { value: "supply", label: "Supply to client" },
  { value: "site", label: "Material to site" },
  { value: "approval", label: "On approval" },
  { value: "job_work", label: "Job work" },
  { value: "return", label: "Return to us" },
  { value: "other", label: "Other" },
];
export const challanPurposeLabel = (v) => CHALLAN_PURPOSE.find((r) => r.value === v)?.label || v || "—";
export const CHALLAN_STATUS = ["dispatched", "delivered", "returned", "cancelled"];
