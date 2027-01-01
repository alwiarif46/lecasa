// Commission owed to whoever brought an order (usually a contractor).
// Terms live on the order and are copied to a Commission record when the invoice is made.
// Amounts are worked out live from the invoice, so payments and cancellations flow through.

export const COMMISSION_BASIS = [
  { value: "pct_taxable", label: "% of value before GST" },
  { value: "pct_total", label: "% of invoice total" },
  { value: "fixed", label: "Fixed amount" },
];
export const COMMISSION_DUE_ON = [
  { value: "payment", label: "As the client pays" },
  { value: "invoice", label: "When the invoice is made" },
];
export const basisLabel = (v) => COMMISSION_BASIS.find((b) => b.value === v)?.label || v;

const n = (v) => Number(v) || 0;
const r2 = (v) => Math.round(v * 100) / 100;

export function termsText(c) {
  if (!c?.commission_basis) return "";
  return c.commission_basis === "fixed" ? `₹${n(c.commission_rate).toLocaleString("en-IN")} fixed` : `${n(c.commission_rate)}% of ${c.commission_basis === "pct_total" ? "total" : "value before GST"}`;
}

/** Full commission on an invoice, what is earned so far, paid, and due. */
export function commissionFor(c, invoice, payments = []) {
  const paid = r2(payments.filter((p) => p.commission_id === c.id).reduce((s, p) => s + n(p.amount), 0));
  if (!invoice || invoice.status === "cancelled" || c.status === "cancelled") {
    return { base: 0, full: 0, earned: 0, paid, due: r2(-paid), state: "cancelled" };
  }
  const base = c.commission_basis === "pct_total" ? n(invoice.total) : n(invoice.taxable_value);
  const full = c.commission_basis === "fixed" ? n(c.commission_rate) : r2((base * n(c.commission_rate)) / 100);
  const share = c.commission_due_on === "invoice" ? 1 : n(invoice.total) > 0 ? Math.min(1, n(invoice.paid_amount) / n(invoice.total)) : 0;
  const earned = r2(full * share);
  const due = r2(earned - paid);
  const state = paid >= full - 0.5 && full > 0 ? "paid" : due > 0.5 ? "due" : earned < full - 0.5 ? "waiting" : "paid";
  return { base, full, earned, paid, due, state };
}

export const COMMISSION_STATE = {
  due: { label: "Due", tone: "amber" },
  waiting: { label: "Waiting for client", tone: "blue" },
  paid: { label: "Paid", tone: "green" },
  cancelled: { label: "Cancelled", tone: "gray" },
};

/** Commission record to create when an order with terms becomes an invoice. */
export function commissionFromOrder(order, invoice) {
  if (!order?.commission_basis || !n(order.commission_rate) || !(order.commission_to_contractor_id || order.commission_to_name)) return null;
  return {
    order_id: order.id, order_number: order.order_number, invoice_id: invoice.id, invoice_number: invoice.invoice_number, party_name: invoice.party_name,
    contractor_id: order.commission_to_contractor_id || "", referrer_name: order.commission_to_name || "", referrer_phone: order.commission_to_phone || "",
    commission_basis: order.commission_basis, commission_rate: n(order.commission_rate), commission_due_on: order.commission_due_on || "payment", status: "active",
  };
}
