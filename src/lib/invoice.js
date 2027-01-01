const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export function lineAmount(item) {
  return round2((Number(item.qty) || 0) * (Number(item.rate) || 0));
}

export function computeTotals(items, discount, taxMode) {
  const subtotal = round2(items.reduce((sum, i) => sum + lineAmount(i), 0));
  const disc = Math.min(Number(discount) || 0, subtotal);
  const taxable = round2(subtotal - disc);
  const grossTax = items.reduce((sum, i) => sum + lineAmount(i) * ((Number(i.gst_rate) || 0) / 100), 0);
  const factor = subtotal > 0 ? taxable / subtotal : 0;
  const tax = round2(grossTax * factor);
  const intra = taxMode !== "inter";
  return {
    subtotal,
    taxable,
    cgst: intra ? round2(tax / 2) : 0,
    sgst: intra ? round2(tax / 2) : 0,
    igst: intra ? 0 : tax,
    total: Math.round(taxable + tax),
  };
}

// Highest existing number + 1, so a deleted invoice never causes a duplicate.
export function nextInvoiceNumber(numbers, date = new Date()) {
  const prefix = `INV-${date.getFullYear()}-`;
  const highest = numbers.reduce(
    (max, n) => (String(n || "").startsWith(prefix) ? Math.max(max, Number(n.slice(prefix.length)) || 0) : max),
    0
  );
  return `${prefix}${String(highest + 1).padStart(4, "0")}`;
}

/** What the client still owes: total less money received, settlement discount and credit notes. */
export function invoiceBalance(inv) {
  if (!inv || inv.status === "cancelled") return 0;
  return Math.max(0, round2((Number(inv.total) || 0) - (Number(inv.paid_amount) || 0) - (Number(inv.settled_discount) || 0) - (Number(inv.credited_amount) || 0)));
}

export function paymentStatus(inv, paid, settled = Number(inv.settled_discount) || 0, credited = Number(inv.credited_amount) || 0) {
  const total = Number(inv.total) || 0;
  if (paid + settled + credited >= total - 0.5) return "paid";
  return paid + credited > 0 ? "partial" : "unpaid";
}
