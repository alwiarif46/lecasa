// Discounts: given on the invoice, or at settlement when the client pays less than the bill.
export const DISCOUNT_REASONS = [
  { value: "negotiation", label: "Negotiated price" },
  { value: "bulk", label: "Large order" },
  { value: "regular", label: "Regular client" },
  { value: "festival", label: "Festival or offer" },
  { value: "referral", label: "Referral" },
  { value: "delay", label: "Delay on our side" },
  { value: "defect", label: "Damage or defect" },
  { value: "rounding", label: "Rounding off" },
  { value: "settlement", label: "Client paid less to close the account" },
  { value: "other", label: "Other" },
];
export const reasonLabel = (v) => DISCOUNT_REASONS.find((r) => r.value === v)?.label || v || "—";
export const KIND_LABEL = { invoice: "On the invoice", settlement: "At settlement" };

const n = (v) => Number(v) || 0;
/** Discount amount from a ₹ or % entry, capped at the base. */
export function discountAmount(type, value, base) {
  const v = n(value);
  if (v <= 0) return 0;
  const amt = type === "pct" ? (n(base) * Math.min(v, 100)) / 100 : v;
  return Math.round(Math.min(amt, n(base)) * 100) / 100;
}
export const pctOf = (amount, base) => (n(base) > 0 ? Math.round((n(amount) / n(base)) * 1000) / 10 : 0);

/** Discount rows that still count (invoice not cancelled, not undone). */
export const activeDiscounts = (rows, invOf) => rows.filter((d) => d.status !== "cancelled" && invOf[d.invoice_id]?.status !== "cancelled");

export function groupSum(rows, key) {
  const out = {};
  rows.forEach((d) => {
    const k = key(d) || "—";
    out[k] = (out[k] || 0) + n(d.amount);
  });
  return Object.entries(out).sort((a, b) => b[1] - a[1]);
}
