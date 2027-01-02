// Business operations with the same rules as the app. Used by the MCP server (owner rights).
import { entities as E, entityCounts } from "./store.js";
import { computeTotals, invoiceBalance, lineAmount, nextInvoiceNumber, paymentStatus } from "../src/lib/invoice.js";
import { DISCOUNT_REASONS, activeDiscounts, discountAmount, groupSum, pctOf, reasonLabel } from "../src/lib/discounts.js";
import { attendanceSummary, buildMonthlyLedger, monthlyEarning } from "../src/lib/payroll.js";
import { STAGES, PRIORITIES, PENDING_TYPES, SITE_ROLES, daysBetween, isOpenIssue, isOverdue, siteHealth } from "../src/lib/sites.js";
import { PAY_BASIS, jobProgress, ledger, logAmount, rateText } from "../src/lib/contractors.js";
import { dayStatus, distanceM, parseLocation, DEFAULT_RADIUS, DEFAULT_START } from "../src/lib/geo.js";
import { ROLES, hashPin, normalizePhone, validPin } from "../src/lib/auth.js";
import { currentMonth, todayISO } from "../src/lib/format.js";
import { agingBuckets, partyLedger, partySummary } from "../src/lib/ledger.js";
import { CHALLAN_PURPOSE, CREDIT_REASONS, advanceLeft, creditNoteTotals, creditableLines, nextDocNumber, planAdvanceUse, splitCredit } from "../src/lib/docs.js";
import { allocatePayment, checkGstin } from "../src/lib/ledger.js";
import { ORDER_STATUS, RECEIVED_VIA, SEND_VIA, OPEN_ORDER, nextOrderNumber, sendState } from "../src/lib/orders.js";
import { COMMISSION_BASIS, COMMISSION_DUE_ON, commissionFor, commissionFromOrder, termsText } from "../src/lib/commission.js";

const ALL = { limit: 10000 };
const n = (v) => Number(v) || 0;
const r2 = (v) => Math.round(n(v) * 100) / 100;
export class OpError extends Error {}
const fail = (msg) => {
  throw new OpError(msg);
};
const oneOf = (list, v, what) => {
  if (v == null || v === "") return undefined;
  const hit = list.find((x) => x.value === v || x.label.toLowerCase() === String(v).toLowerCase());
  if (!hit) fail(`${what} must be one of: ${list.map((x) => x.value).join(", ")}`);
  return hit.value;
};
const monthOk = (m) => (/^\d{4}-\d{2}$/.test(m || "") ? m : fail("Month must look like 2026-12"));
const dateOk = (d, what = "date") => {
  if (!d) return todayISO();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) fail(`${what} must look like 2026-12-31`);
  return d;
};
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

/** Find one record by id or name (case-insensitive, then partial). Errors list the choices. */
export async function resolve(entity, ref, { field = "name", label = entity, filter = {} } = {}) {
  if (ref == null || ref === "") fail(`Say which ${label}`);
  if (typeof ref === "object" && ref.id) ref = ref.id;
  const s = String(ref).trim();
  try {
    return await E[entity].get(s);
  } catch {
    /* not an id */
  }
  const rows = await E[entity].filter(filter, ALL);
  const low = s.toLowerCase();
  const exact = rows.filter((r) => String(r[field] || "").toLowerCase() === low);
  if (exact.length === 1) return exact[0];
  const part = exact.length ? exact : rows.filter((r) => String(r[field] || "").toLowerCase().includes(low));
  if (part.length === 1) return part[0];
  if (!part.length) fail(`No ${label} matches "${s}".`);
  fail(`"${s}" matches ${part.length} ${label} records: ${part.slice(0, 10).map((r) => `${r[field]} (id ${r.id})`).join("; ")}. Use the id.`);
}
const person = async (ref) => resolve("Staff", ref, { label: "staff member" });

/* ---------- Overview ---------- */

export async function overview() {
  const today = todayISO();
  const month = currentMonth();
  const [inv, products, staff, att, sites, pending, issues] = await Promise.all([
    E.Invoice.filter({}, ALL), E.Product.filter({}, ALL), E.Staff.filter({}, ALL), E.Attendance.filter({ date: today }, ALL),
    E.Site.filter({}, ALL), E.SitePending.filter({ done: false }, ALL), E.SiteIssue.filter({}, ALL),
  ]);
  const live = inv.filter((i) => i.status !== "cancelled");
  const due = live.filter((i) => i.status !== "paid");
  const attention = await attentionList();
  const field = await fieldStatus();
  const bal = await contractorBalances();
  return {
    today,
    sales_this_month: live.filter((i) => String(i.invoice_date).startsWith(month)).reduce((s, i) => s + n(i.total), 0),
    invoices_this_month: live.filter((i) => String(i.invoice_date).startsWith(month)).length,
    receivable: due.reduce((s, i) => s + invoiceBalance(i), 0),
    overdue_invoices: due.filter((i) => i.due_date && i.due_date < today).map((i) => ({ number: i.invoice_number, party: i.party_name, balance: invoiceBalance(i), due_date: i.due_date })),
    stock_value: Math.round(products.reduce((t, p) => t + n(p.stock_qty) * n(p.purchase_price), 0)),
    low_stock: products.filter((p) => p.status !== "inactive" && n(p.stock_qty) <= n(p.min_stock)).map((p) => ({ name: p.name, stock: n(p.stock_qty), min: n(p.min_stock), unit: p.unit })),
    staff_active: staff.filter((s) => s.status !== "inactive").length,
    attendance_marked_today: att.length,
    sites_active: sites.filter((s) => s.status === "active").length,
    open_issues: issues.filter(isOpenIssue).length,
    overdue_pending: pending.filter((p) => isOverdue(p, today)).length,
    needs_attention: attention.slice(0, 15),
    field_today: field.counts,
    contractor_due_total: bal.reduce((s, b) => s + Math.max(0, b.due), 0),
    commission_due_total: (await commissionRows()).reduce((t, x) => t + Math.max(0, x.calc.due), 0),
    invoices_not_sent: inv.filter((i) => sendState(i).key === "unsent").map((i) => ({ number: i.invoice_number, party: i.party_name, date: i.invoice_date, total: n(i.total) })),
    orders_open: (await E.Order.filter({}, ALL)).filter(OPEN_ORDER).length,
    orders_delivered_not_invoiced: (await E.Order.filter({ status: "delivered" }, ALL)).map((o) => ({ order: o.order_number, party: o.party_name, ordered_by: o.ordered_by_name, value: n(o.estimated_value) })),
  };
}

/* ---------- Parties ---------- */

export async function upsertParty(input) {
  const { id, ...f } = input;
  const data = clean({ ...f, credit_limit: f.credit_limit != null ? n(f.credit_limit) : undefined, opening_balance: f.opening_balance != null ? n(f.opening_balance) : undefined });
  if (f.gstin != null) {
    const g = checkGstin(f.gstin);
    if (!g.ok) fail(g.error);
    data.gstin = g.gstin;
    if (g.state && !f.state && !id) data.state = g.state;
  }
  if (id) return E.Party.update((await resolve("Party", id, { label: "party" })).id, data);
  if (!String(f.name || "").trim()) fail("Party name is required");
  const dup = (await E.Party.filter({}, ALL)).find((p) => p.name.toLowerCase() === f.name.trim().toLowerCase() || (f.gstin && p.gstin === f.gstin));
  if (dup) fail(`Party already exists: ${dup.name} (id ${dup.id}). Pass its id to update it.`);
  return E.Party.create({ status: "active", ...data, name: f.name.trim() });
}

/** Everything that moves a party's balance, with invoices matched by id or (older ones) by name. */
async function partyMoney(party) {
  const [byId, byName, advances, creditNotes] = await Promise.all([
    E.Invoice.filter({ party_id: party.id }, { ...ALL, sort: "invoice_date" }),
    E.Invoice.filter({ party_name: party.name }, { ...ALL, sort: "invoice_date" }),
    E.Advance.filter({ party_id: party.id }, { ...ALL, sort: "date" }),
    E.CreditNote.filter({ party_id: party.id }, { ...ALL, sort: "date" }),
  ]);
  const seen = new Set();
  const invoices = [...byId, ...byName.filter((i) => !i.party_id || i.party_id === party.id)].filter((i) => !seen.has(i.id) && seen.add(i.id)).sort((a, b) => String(a.invoice_date).localeCompare(String(b.invoice_date)));
  const ids = invoices.map((i) => i.id);
  const [payments, discounts] = ids.length ? await Promise.all([E.Payment.filter({ invoice_id: { $in: ids } }, { ...ALL, sort: "date" }), E.Discount.filter({ invoice_id: { $in: ids } }, ALL)]) : [[], []];
  return { party, invoices, payments, discounts, advances, creditNotes };
}

export async function partyStatement(ref, { from, to } = {}) {
  const party = await resolve("Party", ref, { label: "party" });
  const m = await partyMoney(party);
  const today = todayISO();
  const s = partySummary({ ...m, today });
  const l = partyLedger({ ...m, from, to });
  return {
    party, billed: s.billed, paid: s.received, settled_discount: s.discounted, credit_notes: s.credited, advance_unused: s.advance_left, payments_on_account: r2(m.advances.filter((a) => a.source === "account" && a.status !== "cancelled").reduce((t, a) => t + n(a.amount), 0)), opening_balance: n(party.opening_balance), balance: s.balance,
    overdue: s.overdue_amount, aging: agingBuckets(s.dues, today), over_credit_limit: s.over_limit,
    invoices: m.invoices.filter((i) => i.status !== "cancelled").map(invSummary),
    ledger: { from: from || "start", to: to || "today", brought_forward: l.opening, rows: l.rows.map(({ date, label, ref: r, debit, credit, balance }) => ({ date, label, ref: r, debit, credit, balance })), closing: l.closing },
    payments: m.payments,
  };
}

export async function recordAdvance({ party, amount, date, mode = "bank", reference = "", notes = "" }) {
  const p = await resolve("Party", party, { label: "party" });
  if (!(n(amount) > 0)) fail("Amount must be above zero");
  return E.Advance.create({ party_id: p.id, party_name: p.name, amount: r2(amount), applied_amount: 0, date: dateOk(date), mode, reference, notes, source: "receipt", status: "active" });
}

export async function useAdvance({ party, from_account = false, invoices: only, dry_run = false }) {
  const p = await resolve("Party", party, { label: "party" });
  const m = await partyMoney(p);
  if (from_account && !only?.length) fail("Name the invoices to put the account payments on.");
  const ids = only?.length ? (await Promise.all(only.map(findInvoice))).map((i) => (i.party_id && i.party_id !== p.id ? fail(`${i.invoice_number} belongs to ${i.party_name}`) : i.id)) : null;
  const moves = planAdvanceUse(m.advances, m.invoices, { account: from_account, ids });
  const plan = moves.map((x) => ({ invoice: x.invoice.invoice_number, amount: x.amount, advance_date: x.advance.date }));
  if (dry_run || !moves.length) return { dry_run: !!dry_run, plan, total: r2(moves.reduce((t, x) => t + x.amount, 0)), note: moves.length ? undefined : from_account ? "No payment on the account is free, or the invoices are already paid." : "No unused advance or no unpaid invoice." };
  for (const x of moves) {
    const [adv, inv] = await Promise.all([E.Advance.get(x.advance.id), E.Invoice.get(x.invoice.id)]);
    const amt = r2(Math.min(x.amount, advanceLeft(adv), invoiceBalance(inv)));
    if (amt < 0.5) continue;
    await E.Payment.create({ invoice_id: inv.id, invoice_number: inv.invoice_number, party_name: inv.party_name, amount: amt, date: todayISO(), mode: from_account ? "account" : "advance", advance_id: adv.id, reference: adv.reference || "", notes: `From ${from_account ? "payment" : "advance"} of ${adv.date}` });
    await E.Advance.update(adv.id, { applied_amount: r2(n(adv.applied_amount) + amt) });
    const paid = n(inv.paid_amount) + amt;
    await E.Invoice.update(inv.id, { paid_amount: paid, status: paymentStatus(inv, paid) });
  }
  return { plan, total: r2(moves.reduce((t, x) => t + x.amount, 0)) };
}

export async function listSalesDocuments({ party, kind, from, to } = {}) {
  const p = party ? await resolve("Party", party, { label: "party" }) : null;
  const q = p ? { party_id: p.id } : {};
  const inRange = (d) => (!from || String(d || "") >= from) && (!to || String(d || "") <= to);
  const want = (k) => !kind || kind === k;
  const [pf, cn, dc, adv] = await Promise.all([
    want("proforma") ? E.Proforma.filter(q, ALL) : [],
    want("credit_note") ? E.CreditNote.filter(q, ALL) : [],
    want("challan") ? E.DeliveryChallan.filter(q, ALL) : [],
    want("advance") ? E.Advance.filter(q, ALL) : [],
  ]);
  return {
    proformas: pf.filter((d) => inRange(d.proforma_date)).map((d) => ({ number: d.proforma_number, date: d.proforma_date, party: d.party_name, total: n(d.total), valid_until: d.valid_until, status: d.status, invoice: d.invoice_number || null })),
    credit_notes: cn.filter((d) => inRange(d.date)).map((d) => ({ number: d.note_number, date: d.date, party: d.party_name, invoice: d.invoice_number, reason: d.reason, taxable: n(d.taxable_value), cgst: n(d.cgst), sgst: n(d.sgst), igst: n(d.igst), total: n(d.total), status: d.status })),
    challans: dc.filter((d) => inRange(d.challan_date)).map((d) => ({ number: d.challan_number, date: d.challan_date, party: d.party_name, purpose: d.purpose, invoice: d.invoice_number || null, vehicle: d.vehicle_number, status: d.status, received_by: d.received_by || null })),
    advances: adv.filter((d) => inRange(d.date)).map((d) => ({ id: d.id, date: d.date, party: d.party_name, amount: n(d.amount), unused: advanceLeft(d), source: d.source || "receipt", reference: d.reference, status: d.status })),
  };
}

/* ---------- Products and stock ---------- */

export async function upsertProduct(input) {
  const { id, ...f } = input;
  const nums = ["gst_rate", "purchase_price", "selling_price", "stock_qty", "min_stock"];
  const data = clean(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, nums.includes(k) && v != null ? n(v) : v])));
  if (id) {
    const p = await resolve("Product", id, { label: "product" });
    if ("stock_qty" in data) fail("Change stock with adjust_stock, so the stock register stays correct.");
    return E.Product.update(p.id, data);
  }
  if (!String(f.name || "").trim()) fail("Product name is required");
  const created = await E.Product.create({ category: "Other", unit: "pcs", gst_rate: 18, status: "active", min_stock: 0, ...data, stock_qty: 0 });
  if (n(f.stock_qty)) await adjustStock({ product: created.id, type: "adjustment", quantity: n(f.stock_qty), reference: "Opening stock" });
  return E.Product.get(created.id);
}

export async function adjustStock({ product, type, quantity, reference = "", party_name = "", date, notes = "" }) {
  const p = await resolve("Product", product, { label: "product" });
  if (!["in", "out", "adjustment"].includes(type)) fail("type must be in, out or adjustment");
  const qty = n(quantity);
  if (type === "adjustment" ? qty < 0 : qty <= 0) fail("Enter a valid quantity");
  const cur = n(p.stock_qty);
  const next = type === "in" ? cur + qty : type === "out" ? cur - qty : qty;
  await E.StockMovement.create({ product_id: p.id, product_name: p.name, type, quantity: qty, unit: p.unit || "", reference, party_name, date: dateOk(date), notes });
  await E.Product.update(p.id, { stock_qty: r2(next) });
  return { product: p.name, before: cur, after: r2(next), unit: p.unit };
}

/* ---------- Invoices ---------- */

const invSummary = (i) => ({ id: i.id, number: i.invoice_number, date: i.invoice_date, due_date: i.due_date, party: i.party_name, ordered_by: i.ordered_by || undefined, order: i.order_number || undefined, total: n(i.total), paid: n(i.paid_amount), balance: invoiceBalance(i), ...(n(i.discount) ? { discount: n(i.discount) } : {}), ...(n(i.settled_discount) ? { settled_discount: n(i.settled_discount) } : {}), ...(n(i.credited_amount) ? { credit_notes: n(i.credited_amount) } : {}), ...(i.proforma_number ? { proforma: i.proforma_number } : {}), status: i.status, sent: sendState(i).label });

/** Item lines from {product | description, qty, rate?, unit?, hsn_code?, gst_rate?}; product by id or name. */
async function buildLines(items = []) {
  if (!items.length) fail("Add at least one item");
  const products = await E.Product.filter({}, ALL);
  const lines = [];
  for (const [i, it] of items.entries()) {
    let prod = null;
    if (it.product) {
      prod = products.find((x) => x.id === it.product) || products.find((x) => x.name.toLowerCase() === String(it.product).toLowerCase()) || null;
      if (!prod) {
        const part = products.filter((x) => x.name.toLowerCase().includes(String(it.product).toLowerCase()));
        if (part.length === 1) prod = part[0];
        else fail(`Item ${i + 1}: product "${it.product}" ${part.length ? `matches ${part.map((x) => x.name).join(", ")}` : "not found"}. Use a product id, or give description without product.`);
      }
    }
    const qty = n(it.qty);
    const rate = it.rate != null ? n(it.rate) : n(prod?.selling_price);
    if (qty <= 0 || rate <= 0) fail(`Item ${i + 1}: quantity and rate must be above zero`);
    lines.push({
      product_id: prod?.id || "", description: it.description || prod?.name || fail(`Item ${i + 1}: give a product or a description`),
      hsn_code: it.hsn_code ?? prod?.hsn_code ?? "", qty, unit: it.unit || prod?.unit || "pcs", rate,
      gst_rate: it.gst_rate != null ? n(it.gst_rate) : n(prod?.gst_rate ?? 18),
    });
  }
  return lines;
}

export async function createInvoice(input) {
  let { discount = 0 } = input;
  const { invoice_date, due_date, items = [], tax_mode, place_of_supply, notes = "", invoice_number, affect_stock = true, paid_amount = 0, payment_mode = "bank", payment_reference = "" } = input;
  let { party } = input;
  const date = dateOk(invoice_date, "invoice_date");
  const order = input.order ? await resolve("Order", input.order, { field: "order_number", label: "order" }) : null;
  if (order?.invoice_id) fail(`Order ${order.order_number} already has invoice ${order.invoice_number}`);
  if (order && !party) party = order.party_id;
  const p = party ? await resolve("Party", party, { label: "party" }) : null;
  if (order && p && order.party_id && order.party_id !== p.id) fail(`Order ${order.order_number} belongs to ${order.party_name}`);
  const lines = await buildLines(items);
  const gross = computeTotals(lines, 0, "intra").subtotal;
  let discType = "amount";
  let discValue = n(discount);
  if (input.discount_pct != null) {
    discType = "pct";
    discValue = n(input.discount_pct);
  } else if (!n(discount) && order && n(order.agreed_discount_value)) {
    discType = order.agreed_discount_type || "amount";
    discValue = n(order.agreed_discount_value);
  }
  discount = discountAmount(discType, discValue, gross);
  const discReason = discount > 0 ? oneOf(DISCOUNT_REASONS, input.discount_reason || order?.agreed_discount_reason || "negotiation", "discount_reason") : "";
  const mode = tax_mode || (p?.state && place_of_supply && p.state !== place_of_supply ? "inter" : "intra");
  if (!["intra", "inter"].includes(mode)) fail("tax_mode must be intra (CGST+SGST) or inter (IGST)");
  const t = computeTotals(lines, discount, mode);
  const all = await E.Invoice.filter({}, ALL);
  let number = invoice_number ? String(invoice_number).trim() : nextInvoiceNumber(all.map((x) => x.invoice_number), new Date(`${date}T12:00:00Z`));
  if (all.some((x) => x.invoice_number === number)) fail(`Invoice number ${number} already exists`);
  const paid = Math.min(n(paid_amount), t.total);
  const inv = await E.Invoice.create({
    invoice_number: number, party_id: p?.id || "", party_name: p?.name || "Walk-in customer", party_gstin: p?.gstin || "",
    party_address: [p?.billing_address, p?.city, p?.state, p?.pincode].filter(Boolean).join(", "),
    invoice_date: date, due_date: due_date ? dateOk(due_date, "due_date") : date, place_of_supply: place_of_supply || p?.state || "", tax_mode: mode,
    items: lines.map((l) => ({ ...l, amount: lineAmount(l) })),
    subtotal: t.subtotal, discount: n(discount),
    ...(discount > 0 ? { discount_type: discType, discount_value: discValue, discount_pct: pctOf(discount, t.subtotal), discount_reason: discReason, discount_by: input.discount_by || "Owner" } : {}), taxable_value: t.taxable, cgst: t.cgst, sgst: t.sgst, igst: t.igst, total: t.total,
    paid_amount: paid, status: paid >= t.total - 0.5 ? "paid" : paid > 0 ? "partial" : "unpaid", notes,
    ...(order ? { order_id: order.id, order_number: order.order_number, ordered_by: order.ordered_by_name || "", ordered_by_phone: order.ordered_by_phone || "", received_via: order.received_via || "" } : {}),
    ...(input.sent_via ? { sent_at: `${date}T12:00:00.000Z`, sent_via: input.sent_via, last_sent_at: `${date}T12:00:00.000Z`, sends: [{ at: `${date}T12:00:00.000Z`, via: input.sent_via, to: "" }] } : {}),
  });
  if (order) {
    await E.Order.update(order.id, { status: "invoiced", invoice_id: inv.id, invoice_number: number });
    const c = commissionFromOrder(order, inv);
    if (c) await E.Commission.create(c);
  }
  if (discount > 0) await E.Discount.create({ kind: "invoice", invoice_id: inv.id, invoice_number: number, party_id: inv.party_id, party_name: inv.party_name, date, amount: discount, base: t.subtotal, percent: pctOf(discount, t.subtotal), reason: discReason, given_by: input.discount_by || "Owner", status: "active" });
  if (paid > 0) await E.Payment.create({ invoice_id: inv.id, invoice_number: number, party_name: inv.party_name, amount: paid, date, mode: payment_mode, reference: payment_reference });
  const stock = [];
  if (affect_stock) {
    const grouped = {};
    lines.filter((l) => l.product_id).forEach((l) => {
      grouped[l.product_id] ||= { qty: 0, unit: l.unit };
      grouped[l.product_id].qty += l.qty;
    });
    for (const [pid, g] of Object.entries(grouped)) {
      const prod = await E.Product.get(pid);
      await E.Product.update(pid, { stock_qty: r2(n(prod.stock_qty) - g.qty) });
      await E.StockMovement.create({ product_id: pid, product_name: prod.name, type: "out", quantity: g.qty, unit: g.unit, reference: number, party_name: inv.party_name, date });
      stock.push({ product: prod.name, out: g.qty, left: r2(n(prod.stock_qty) - g.qty) });
    }
  }
  return { invoice: invSummary(inv), taxes: { subtotal: t.subtotal, taxable: t.taxable, cgst: t.cgst, sgst: t.sgst, igst: t.igst }, stock_updated: stock };
}

const findInvoice = (ref) => resolve("Invoice", ref, { field: "invoice_number", label: "invoice" });

export async function cancelInvoice(ref) {
  const inv = await findInvoice(ref);
  if (inv.status === "cancelled") return { already: true, invoice: invSummary(inv) };
  const liveNotes = (await E.CreditNote.filter({ invoice_id: inv.id }, ALL)).filter((c) => c.status !== "cancelled");
  if (liveNotes.length) fail(`Credit note ${liveNotes.map((c) => c.note_number).join(", ")} was made against ${inv.invoice_number}. Cancel it first with cancel_credit_note.`);
  await E.Invoice.update(inv.id, { status: "cancelled" });
  const returned = [];
  const grouped = {};
  (inv.items || []).filter((l) => l.product_id).forEach((l) => {
    grouped[l.product_id] ||= { qty: 0, unit: l.unit };
    grouped[l.product_id].qty += n(l.qty);
  });
  const moved = await E.StockMovement.filter({ reference: inv.invoice_number }, ALL);
  if (moved.length) {
    for (const [pid, g] of Object.entries(grouped)) {
      const prod = await E.Product.get(pid).catch(() => null);
      if (!prod) continue;
      await E.Product.update(pid, { stock_qty: r2(n(prod.stock_qty) + g.qty) });
      await E.StockMovement.create({ product_id: pid, product_name: prod.name, type: "in", quantity: g.qty, unit: g.unit, reference: `${inv.invoice_number} cancelled`, party_name: inv.party_name, date: todayISO() });
      returned.push({ product: prod.name, returned: g.qty });
    }
  }
  const notes = [];
  if (!moved.length) notes.push("This invoice never took stock out, so nothing was returned.");
  if (n(inv.paid_amount) > 0) notes.push(`₹${n(inv.paid_amount)} was received on this invoice. Refund it or adjust it against another invoice.`);
  return { invoice: invSummary({ ...inv, status: "cancelled" }), stock_returned: returned, notes };
}

export async function recordPayment({ invoice, amount, date, mode = "bank", reference = "", notes = "", settle_rest_as_discount = false, discount_reason = "settlement", discount_by = "Owner" }) {
  const inv = await findInvoice(invoice);
  if (inv.status === "cancelled") fail("That invoice is cancelled");
  const v = n(amount);
  if (v <= 0) fail("Amount must be above zero");
  const balance = invoiceBalance(inv);
  if (v > balance + 0.5) fail(`Amount ${v} is more than the balance ${balance} on ${inv.invoice_number}`);
  const d = dateOk(date);
  await E.Payment.create({ invoice_id: inv.id, invoice_number: inv.invoice_number, party_name: inv.party_name, amount: v, date: d, mode, reference, notes });
  const paid = n(inv.paid_amount) + v;
  const rest = r2(Math.max(0, balance - v));
  let settled = n(inv.settled_discount);
  if (settle_rest_as_discount && rest >= 0.5) {
    settled = r2(settled + rest);
    await E.Discount.create({ kind: "settlement", invoice_id: inv.id, invoice_number: inv.invoice_number, party_id: inv.party_id || "", party_name: inv.party_name, date: d, amount: rest, base: n(inv.total), percent: pctOf(rest, inv.total), reason: oneOf(DISCOUNT_REASONS, discount_reason, "discount_reason"), given_by: discount_by, status: "active", note: notes });
  }
  const upd = await E.Invoice.update(inv.id, { paid_amount: paid, settled_discount: settled, status: paymentStatus(inv, paid, settled) });
  return { ...invSummary(upd), ...(settle_rest_as_discount && rest >= 0.5 ? { discount_given: rest } : {}) };
}

export async function settleWithDiscount({ invoice, reason = "settlement", given_by = "Owner", note = "", date }) {
  const inv = await findInvoice(invoice);
  if (inv.status === "cancelled") fail("That invoice is cancelled");
  const rest = invoiceBalance(inv);
  if (rest < 0.5) fail("Nothing is left to settle on this invoice");
  await E.Discount.create({ kind: "settlement", invoice_id: inv.id, invoice_number: inv.invoice_number, party_id: inv.party_id || "", party_name: inv.party_name, date: dateOk(date), amount: rest, base: n(inv.total), percent: pctOf(rest, inv.total), reason: oneOf(DISCOUNT_REASONS, reason, "reason"), given_by, status: "active", note });
  const settled = r2(n(inv.settled_discount) + rest);
  return { ...invSummary(await E.Invoice.update(inv.id, { settled_discount: settled, status: paymentStatus(inv, n(inv.paid_amount), settled) })), discount_given: rest };
}

export async function undoSettlementDiscount({ discount_id }) {
  const d = await E.Discount.get(discount_id);
  if (d.kind !== "settlement") fail("Only settlement discounts can be undone. Invoice discounts change by cancelling and re-making the invoice.");
  if (d.status === "cancelled") fail("Already undone");
  const inv = await E.Invoice.get(d.invoice_id);
  const settled = Math.max(0, r2(n(inv.settled_discount) - n(d.amount)));
  await E.Discount.update(d.id, { status: "cancelled" });
  return invSummary(await E.Invoice.update(inv.id, { settled_discount: settled, status: paymentStatus(inv, n(inv.paid_amount), settled) }));
}

export async function listDiscounts({ from, to, group, party, kind } = {}) {
  const q = {};
  if (from || to) q.date = clean({ $gte: from, $lte: to });
  if (kind) q.kind = kind;
  if (party) q.party_id = (await resolve("Party", party, { label: "party" })).id;
  const [rows, inv] = await Promise.all([E.Discount.filter(q, { ...ALL, sort: "-date" }), E.Invoice.filter({}, ALL)]);
  const invOf = Object.fromEntries(inv.map((i) => [i.id, i]));
  const live = activeDiscounts(rows, invOf);
  const total = r2(live.reduce((s, d) => s + n(d.amount), 0));
  const billedBefore = inv.filter((i) => i.status !== "cancelled" && (!from || i.invoice_date >= from) && (!to || i.invoice_date <= to)).reduce((s, i) => s + n(i.subtotal), 0);
  const by = group ? Object.fromEntries(groupSum(live, group === "reason" ? (d) => reasonLabel(d.reason) : group === "given_by" ? (d) => d.given_by || "Owner" : group === "party" ? (d) => d.party_name : (d) => String(d.date).slice(0, 7))) : undefined;
  return {
    total, share_of_billing_pct: billedBefore ? Math.round((total / billedBefore) * 1000) / 10 : 0, on_invoices: r2(live.filter((d) => d.kind === "invoice").reduce((s, d) => s + n(d.amount), 0)), at_settlement: r2(live.filter((d) => d.kind === "settlement").reduce((s, d) => s + n(d.amount), 0)),
    ...(by ? { by } : {}),
    discounts: live.slice(0, 200).map((d) => ({ id: d.id, date: d.date, client: d.party_name, invoice: d.invoice_number, kind: d.kind, amount: n(d.amount), percent: d.percent, reason: reasonLabel(d.reason), given_by: d.given_by || "Owner", note: d.note || undefined })),
  };
}

export async function listInvoices({ status, party, from, to, limit = 50, sent } = {}) {
  const q = {};
  if (status && status !== "due") q.status = status;
  if (from || to) q.invoice_date = clean({ $gte: from, $lte: to });
  if (party) q.party_id = (await resolve("Party", party, { label: "party" })).id;
  let rows = await E.Invoice.filter(q, { sort: "-invoice_date", limit: 10000 });
  if (status === "due") rows = rows.filter((i) => i.status === "unpaid" || i.status === "partial");
  if (sent === false) rows = rows.filter((i) => sendState(i).key === "unsent");
  if (sent === true) rows = rows.filter((i) => sendState(i).key === "sent");
  const list = rows.map(invSummary);
  return { count: list.length, total: list.reduce((s, i) => s + (i.status === "cancelled" ? 0 : i.total), 0), balance: list.reduce((s, i) => s + i.balance, 0), invoices: list.slice(0, limit) };
}

export async function getInvoice(ref) {
  const inv = await findInvoice(ref);
  const [payments, credit_notes, challans] = await Promise.all([
    E.Payment.filter({ invoice_id: inv.id }, { ...ALL, sort: "date" }),
    E.CreditNote.filter({ invoice_id: inv.id }, { ...ALL, sort: "date" }),
    E.DeliveryChallan.filter({ invoice_id: inv.id }, { ...ALL, sort: "challan_date" }),
  ]);
  return {
    ...inv, balance: invoiceBalance(inv), payments,
    credit_notes: credit_notes.map((c) => ({ id: c.id, number: c.note_number, date: c.date, reason: c.reason, total: n(c.total), status: c.status })),
    challans: challans.map((d) => ({ id: d.id, number: d.challan_number, date: d.challan_date, status: d.status })),
  };
}

/* ---------- Staff, attendance, payroll ---------- */

export async function upsertStaff(input) {
  const { id, ...f } = input;
  const data = clean({ ...f, monthly_salary: f.monthly_salary != null ? n(f.monthly_salary) : undefined, daily_wage: f.daily_wage != null ? n(f.daily_wage) : undefined });
  if (id) return E.Staff.update((await person(id)).id, data);
  if (!String(f.name || "").trim()) fail("Name is required");
  if (!n(f.monthly_salary) && !n(f.daily_wage)) fail("Give monthly_salary or daily_wage");
  return E.Staff.create({ employment_type: n(f.monthly_salary) ? "full_time" : "contract", status: "active", monthly_salary: 0, daily_wage: 0, ...data, name: f.name.trim() });
}

const ATT = ["present", "absent", "half_day", "leave"];
export async function markAttendance({ date, entries = [], overwrite = true, everyone_else }) {
  const d = dateOk(date);
  if (everyone_else) {
    const named = new Set();
    for (const e of entries) named.add((await person(e.staff)).id);
    const rest = (await E.Staff.filter({}, ALL)).filter((s) => s.status !== "inactive" && !named.has(s.id) && (!s.join_date || s.join_date <= d));
    entries = [...entries, ...rest.map((s) => ({ staff: s.id, status: everyone_else }))];
  }
  if (!entries.length) fail("Give at least one entry");
  const existing = await E.Attendance.filter({ date: d }, ALL);
  const out = [];
  for (const e of entries) {
    const s = await person(e.staff);
    const status = String(e.status || "present").toLowerCase().replace(/\s+/g, "_").replace("half", "half_day").replace("half_day_day", "half_day");
    if (!ATT.includes(status)) fail(`Status for ${s.name} must be one of ${ATT.join(", ")}`);
    const row = clean({ status, check_in: e.check_in, check_out: e.check_out, overtime_hours: e.overtime_hours != null ? n(e.overtime_hours) : undefined, notes: e.notes });
    const ex = existing.find((a) => a.staff_id === s.id);
    if (ex && !overwrite) {
      out.push({ staff: s.name, kept: ex.status });
      continue;
    }
    if (ex) await E.Attendance.update(ex.id, row);
    else await E.Attendance.create({ staff_id: s.id, staff_name: s.name, date: d, overtime_hours: 0, ...row });
    out.push({ staff: s.name, status, [ex ? "updated" : "created"]: true });
  }
  return { date: d, results: out };
}

export async function attendanceReport({ month, staff } = {}) {
  const m = monthOk(month || currentMonth());
  const people = staff ? [await person(staff)] : (await E.Staff.filter({}, ALL)).filter((s) => s.status !== "inactive");
  const rows = await E.Attendance.filter({ date: { $gte: `${m}-01`, $lte: `${m}-31` } }, ALL);
  return people.map((s) => {
    const mine = rows.filter((r) => r.staff_id === s.id);
    return { staff: s.name, id: s.id, ...attendanceSummary(mine, m, s), earned_so_far: monthlyEarning(s, mine, m), not_marked_days: mine.length ? undefined : "none marked" };
  });
}

export async function payroll({ month, generate = false }) {
  const m = monthOk(month);
  const staff = (await E.Staff.filter({}, ALL)).filter((s) => s.status !== "inactive");
  const existing = await E.Payroll.filter({ month: m }, ALL);
  const rows = [];
  for (const s of staff) {
    const att = await E.Attendance.filter({ staff_id: s.id, date: { $gte: `${m}-01`, $lte: `${m}-31` } }, ALL);
    const adv = (await E.StaffPayment.filter({ staff_id: s.id, month: m, type: "advance" }, ALL)).reduce((t, p) => t + n(p.amount), 0);
    const sum = attendanceSummary(att, m, s);
    const basic = monthlyEarning(s, att, m);
    const ex = existing.find((p) => p.staff_id === s.id);
    const rec = { staff_id: s.id, staff_name: s.name, month: m, days_present: sum.days, days_payable: sum.payable, basic, allowances: 0, overtime_amount: 0, deductions: 0, advance: adv, net_pay: Math.max(0, basic - adv), status: "draft" };
    if (generate && !ex) await E.Payroll.create(rec);
    rows.push(ex ? { ...ex, existing: true } : { ...rec, created: !!generate });
  }
  return { month: m, total_net: rows.reduce((t, r) => t + n(r.net_pay), 0), rows };
}

export async function markPayrollPaid({ month, staff, paid_date }) {
  const m = monthOk(month);
  const s = await person(staff);
  const [rec] = await E.Payroll.filter({ month: m, staff_id: s.id }, { limit: 1 });
  if (!rec) fail(`No payroll for ${s.name} in ${m}. Run payroll with generate first.`);
  return E.Payroll.update(rec.id, { status: "paid", paid_date: dateOk(paid_date) });
}

/** Extra earnings (overtime, bonus): what is owed goes up, nothing is marked paid. */
export async function addStaffEarning({ staff, amount, type = "overtime", hours, rate, date, month, notes = "" }) {
  const s = await person(staff);
  const v = amount != null ? r2(amount) : r2(n(hours) * n(rate));
  if (v <= 0) fail("Give an amount, or hours and rate");
  const d = dateOk(date);
  return E.StaffEarning.create(clean({ staff_id: s.id, staff_name: s.name, type, amount: v, hours, rate, date: d, month: month ? monthOk(month) : d.slice(0, 7), notes }));
}

export async function staffPayment({ staff, amount, type = "salary", date, mode = "cash", month, reference = "", notes = "" }) {
  const s = await person(staff);
  if (n(amount) <= 0) fail("Amount must be above zero");
  if (!["salary", "advance", "bonus", "overtime", "reimbursement", "other"].includes(type)) fail("type must be salary, advance, bonus, overtime, reimbursement or other");
  const d = dateOk(date);
  return E.StaffPayment.create({ staff_id: s.id, staff_name: s.name, amount: n(amount), type, date: d, mode, month: month ? monthOk(month) : d.slice(0, 7), reference, notes });
}

/* ---------- Expenses ---------- */

export async function addExpenses({ rows = [] }) {
  if (!rows.length) fail("Give at least one expense");
  const cats = await E.ExpenseCategory.filter({}, ALL);
  const out = [];
  for (const [i, r] of rows.entries()) {
    if (n(r.amount) <= 0) fail(`Row ${i + 1}: amount must be above zero`);
    const name = String(r.category || "Other").trim();
    let c = cats.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (!c) {
      c = await E.ExpenseCategory.create({ name, status: "active" });
      cats.push(c);
    }
    out.push(await E.Expense.create({ date: dateOk(r.date), description: String(r.description || name), category_id: c.id, category_name: c.name, amount: n(r.amount), paid_to: r.paid_to || "", mode: r.mode || "cash", reference: r.reference || "", notes: r.notes || "" }));
  }
  return { added: out.length, total: out.reduce((s, e) => s + e.amount, 0), ids: out.map((e) => e.id) };
}

export async function expenseSummary({ from, to }) {
  const rows = await E.Expense.filter({ date: clean({ $gte: from, $lte: to }) }, { ...ALL, sort: "date" });
  const by = {};
  rows.forEach((e) => (by[e.category_name || "Other"] = (by[e.category_name || "Other"] || 0) + n(e.amount)));
  return { from, to, total: rows.reduce((s, e) => s + n(e.amount), 0), by_category: by, count: rows.length, rows: rows.slice(0, 200) };
}

/* ---------- Sites ---------- */

async function siteData() {
  const [sites, team, updates, issues, pending, jobs, logs] = await Promise.all([
    E.Site.filter({}, { ...ALL, sort: "name" }), E.SiteAssignment.filter({ active: true }, ALL), E.SiteUpdate.filter({}, { ...ALL, sort: "-date" }),
    E.SiteIssue.filter({}, ALL), E.SitePending.filter({}, ALL), E.ContractorJob.filter({}, ALL), E.ContractorLog.filter({}, { ...ALL, sort: "-date" }),
  ]);
  const today = todayISO();
  const by = (rows, id) => rows.filter((r) => r.site_id === id);
  return {
    today, logs,
    sites: sites.map((s) => {
      const d = { team: by(team, s.id), updates: by(updates, s.id), issues: by(issues, s.id), pending: by(pending, s.id) };
      const crews = by(jobs, s.id).filter((j) => j.status !== "done");
      return { ...s, ...d, crews, jobs: by(jobs, s.id), health: siteHealth(s, { ...d, team: [...d.team, ...crews] }, today) };
    }),
  };
}

const findSite = (ref) => resolve("Site", ref, { label: "site" });

export async function listSites({ status = "active" } = {}) {
  const { sites } = await siteData();
  return sites
    .filter((s) => status === "all" || s.status === status)
    .map((s) => ({
      id: s.id, name: s.name, client: s.party_name, city: s.city, status: s.status, stage: s.stage, progress: n(s.progress), target_date: s.target_date,
      health: s.health.label, reasons: s.health.reasons, last_update: s.updates[0]?.date || null,
      team: s.team.map((t) => `${t.staff_name} (${t.role})`), contractors: s.crews.map((j) => `${j.contractor_name} (${rateText(j)})`),
      open_issues: s.issues.filter(isOpenIssue).length, open_pending: s.pending.filter((p) => !p.done).length,
    }));
}

export async function siteDetail(ref) {
  const site = await findSite(ref);
  const { sites, logs } = await siteData();
  const s = sites.find((x) => x.id === site.id);
  const payments = await E.ContractorPayment.filter({ site_id: s.id }, ALL);
  const checkins = await E.SiteCheckin.filter({ site_id: s.id, date: todayISO() }, { ...ALL, sort: "at" });
  return {
    ...site, health: s.health,
    team: s.team.map((t) => ({ assignment_id: t.id, staff: t.staff_name, staff_id: t.staff_id, role: t.role, since: t.from_date })),
    contractors: s.jobs.map((j) => {
      const p = jobProgress(j, logs);
      const paid = payments.filter((x) => x.job_id === j.id).reduce((t, x) => t + n(x.amount), 0);
      return { job_id: j.id, contractor: j.contractor_name, basis: j.basis, rate: rateText(j), done: p.doneLabel, earned: p.earned, paid, due: p.earned - paid, status: j.status };
    }),
    open_issues: s.issues.filter(isOpenIssue),
    pending: s.pending.filter((p) => !p.done).map((p) => ({ ...p, overdue: isOverdue(p, todayISO()) })),
    recent_updates: s.updates.slice(0, 10).map((u) => ({ date: u.date, by: u.staff_name, progress: u.progress, note: u.note, photos: (u.photos || []).length })),
    checkins_today: checkins.map((c) => ({ person: c.person_name, kind: c.kind, time: c.time, distance_m: c.distance_m, within: c.within })),
  };
}

export async function upsertSite(input) {
  const { id, party, location, ...f } = input;
  const data = clean({
    ...f,
    stage: oneOf(STAGES, f.stage, "stage"),
    status: f.status ? oneOf([{ value: "active", label: "Active" }, { value: "on_hold", label: "On hold" }, { value: "completed", label: "Completed" }], f.status, "status") : undefined,
    value: f.value != null ? n(f.value) : undefined,
    progress: f.progress != null ? Math.min(100, Math.max(0, n(f.progress))) : undefined,
    radius: f.radius != null ? n(f.radius) : undefined,
    lat: f.lat != null ? n(f.lat) : undefined,
    lng: f.lng != null ? n(f.lng) : undefined,
  });
  if (location) {
    const pt = parseLocation(location);
    if (!pt) fail("Could not read a location. Give '34.07, 74.82' or a Google Maps link with @lat,lng.");
    Object.assign(data, pt);
  }
  if (party) {
    const p = await resolve("Party", party, { label: "party" });
    Object.assign(data, { party_id: p.id, party_name: p.name });
  }
  if (id) return E.Site.update((await findSite(id)).id, data);
  if (!String(f.name || "").trim()) fail("Site name is required");
  return E.Site.create({ stage: "survey", status: "active", progress: 0, radius: DEFAULT_RADIUS, start_time: DEFAULT_START, start_date: todayISO(), ...data, name: f.name.trim() });
}

export async function assignPeople({ site, people = [], from_date }) {
  const s = await findSite(site);
  if (!people.length) fail("Name at least one person");
  const current = await E.SiteAssignment.filter({ site_id: s.id, active: true }, ALL);
  const out = [];
  for (const p of people) {
    const st = await person(p.staff);
    const role = oneOf(SITE_ROLES, p.role || "fitter", "role");
    const ex = current.find((a) => a.staff_id === st.id);
    if (ex) {
      if (ex.role !== role) await E.SiteAssignment.update(ex.id, { role });
      out.push({ staff: st.name, role, note: ex.role !== role ? "role changed" : "already on site" });
      continue;
    }
    await E.SiteAssignment.create({ site_id: s.id, site_name: s.name, staff_id: st.id, staff_name: st.name, role, from_date: dateOk(from_date), active: true });
    out.push({ staff: st.name, role, assigned: true });
  }
  return { site: s.name, results: out };
}

export async function removeFromSite({ site, staff }) {
  const s = await findSite(site);
  const st = await person(staff);
  const rows = await E.SiteAssignment.filter({ site_id: s.id, staff_id: st.id, active: true }, ALL);
  if (!rows.length) fail(`${st.name} is not on ${s.name}`);
  for (const a of rows) await E.SiteAssignment.update(a.id, { active: false, to_date: todayISO() });
  return { removed: st.name, site: s.name };
}

export async function postUpdate({ site, staff, note, progress, stage, date, photos }) {
  const s = await findSite(site);
  const by = staff ? await person(staff) : null;
  if (!String(note || "").trim()) fail("Write what happened");
  const prog = progress != null ? Math.min(100, Math.max(0, n(progress))) : n(s.progress);
  const st = oneOf(STAGES, stage, "stage") || s.stage;
  const d = dateOk(date);
  const u = await E.SiteUpdate.create(clean({
    site_id: s.id, date: d, staff_id: by?.id || "", staff_name: by?.name || "Owner", progress: prog, note: note.trim(), photos: photos || [],
    stage_from: st !== s.stage ? s.stage : undefined, stage_to: st !== s.stage ? st : undefined,
  }));
  if (!s.last_update || d >= s.last_update) await E.Site.update(s.id, { progress: prog, stage: st, last_update: d });
  return { site: s.name, update_id: u.id, progress: prog, stage: st };
}

export async function reportIssue({ site, title, details = "", priority = "medium", blocking = false, assign_to, due_date, reported_by, date }) {
  const s = await findSite(site);
  if (!String(title || "").trim()) fail("Describe the issue");
  const a = assign_to ? await person(assign_to) : null;
  return E.SiteIssue.create({
    site_id: s.id, site_name: s.name, title: title.trim(), details, priority: oneOf(PRIORITIES, priority, "priority"), blocking: !!blocking,
    assigned_staff_id: a?.id || "", assigned_staff_name: a?.name || "", reported_by: reported_by || "Owner", due_date: due_date ? dateOk(due_date, "due_date") : "",
    photos: [], status: "open", reported_date: dateOk(date),
  });
}

const findIssue = async (ref, site) => {
  const filter = site ? { site_id: (await findSite(site)).id } : {};
  return resolve("SiteIssue", ref, { field: "title", label: "issue", filter });
};

export async function updateIssue({ issue, site, resolve: close = false, resolution = "", resolved_by, ...patch }) {
  const i = await findIssue(issue, site);
  if (close) return E.SiteIssue.update(i.id, { status: "resolved", resolution, resolved_date: todayISO(), resolved_by: resolved_by || i.assigned_staff_name || "Owner" });
  const data = clean({ ...patch, priority: oneOf(PRIORITIES, patch.priority, "priority") });
  if (patch.assign_to) {
    const a = await person(patch.assign_to);
    Object.assign(data, { assigned_staff_id: a.id, assigned_staff_name: a.name });
    delete data.assign_to;
  }
  return E.SiteIssue.update(i.id, data);
}

export async function addPending({ site, items = [] }) {
  const s = await findSite(site);
  if (!items.length) fail("Give at least one item");
  const out = [];
  for (const it of items) {
    const owner = it.owner ? await person(it.owner) : null;
    out.push(await E.SitePending.create({ site_id: s.id, site_name: s.name, title: String(it.title || fail("Each item needs a title")).trim(), type: oneOf(PENDING_TYPES, it.type || "work", "type"), owner_staff_id: owner?.id || "", owner_staff_name: owner?.name || "", due_date: it.due_date ? dateOk(it.due_date, "due_date") : "", notes: it.notes || "", done: false }));
  }
  return { site: s.name, added: out.map((p) => ({ id: p.id, title: p.title, due: p.due_date, owner: p.owner_staff_name })) };
}

export async function closePending({ item, site, done = true, done_by }) {
  const filter = site ? { site_id: (await findSite(site)).id } : {};
  const p = await resolve("SitePending", item, { field: "title", label: "pending item", filter });
  return E.SitePending.update(p.id, done ? { done: true, done_date: todayISO(), done_by: done_by || "Owner" } : { done: false, done_date: "", done_by: "" });
}

export async function listPending({ site, overdue_only = false, owner } = {}) {
  const q = { done: false };
  if (site) q.site_id = (await findSite(site)).id;
  if (owner) q.owner_staff_id = (await person(owner)).id;
  const today = todayISO();
  const rows = (await E.SitePending.filter(q, { ...ALL, sort: "due_date" })).map((p) => ({ id: p.id, site: p.site_name, title: p.title, type: p.type, owner: p.owner_staff_name || null, due_date: p.due_date || null, overdue: !!isOverdue(p, today), days_overdue: isOverdue(p, today) ? daysBetween(p.due_date, today) : 0 }));
  return overdue_only ? rows.filter((r) => r.overdue) : rows;
}

export async function listIssues({ site, open_only = true } = {}) {
  const q = site ? { site_id: (await findSite(site)).id } : {};
  const rows = await E.SiteIssue.filter(q, { ...ALL, sort: "-reported_date" });
  return rows.filter((i) => !open_only || isOpenIssue(i)).map((i) => ({ id: i.id, site: i.site_name, title: i.title, priority: i.priority, blocking: !!i.blocking, with: i.assigned_staff_name || null, reported: i.reported_date, due: i.due_date || null, status: i.status }));
}

export async function attentionList() {
  const { sites, today, logs } = await siteData();
  const checkins = await E.SiteCheckin.filter({ date: today }, ALL);
  const out = [];
  for (const s of sites.filter((x) => x.status === "active")) {
    s.issues.filter(isOpenIssue).forEach((i) => {
      const late = i.due_date && i.due_date < today;
      if (i.blocking || i.priority === "critical" || i.priority === "high" || late) out.push({ level: i.blocking || i.priority === "critical" ? 3 : 2, site: s.name, text: `${i.blocking ? "Blocking: " : ""}${i.title}`, who: i.assigned_staff_name || "not assigned" });
    });
    s.pending.filter((p) => isOverdue(p, today)).forEach((p) => out.push({ level: daysBetween(p.due_date, today) > 3 ? 3 : 2, site: s.name, text: `${p.title} (${daysBetween(p.due_date, today)} days overdue)`, who: p.owner_staff_name || "no one responsible" }));
    const last = s.updates[0]?.date;
    const silent = last ? daysBetween(last, today) : null;
    if (silent === null || silent >= 2) out.push({ level: 1, site: s.name, text: last ? `No update for ${silent} days` : "No update posted yet" });
    if (!s.team.length && !s.crews.length) out.push({ level: 2, site: s.name, text: "No one assigned" });
    const deployed = [...s.team.map((t) => ({ key: t.id, id: t.staff_id, name: t.staff_name, site: s })), ...s.crews.map((j) => ({ key: j.id, id: j.contractor_id, name: j.contractor_name, site: s }))];
    dayStatus(deployed, checkins).forEach((r) => {
      if (r.state === "away") out.push({ level: 3, site: s.name, text: `${r.name} checked in ${r.last.distance_m} m from the site at ${r.last.time}` });
      if (r.state === "missing") out.push({ level: 2, site: s.name, text: `${r.name} has not checked in today` });
    });
    s.crews.forEach((j) => {
      const l = logs.find((x) => x.job_id === j.id)?.date || j.start_date;
      const gap = l ? daysBetween(l, today) : 0;
      if (gap >= 3) out.push({ level: 1, site: s.name, text: `No work logged for ${j.contractor_name} in ${gap} days` });
    });
  }
  return out.sort((a, b) => b.level - a.level).map((a) => ({ ...a, level: ["", "low", "medium", "high"][a.level] }));
}

/* ---------- Field check-ins ---------- */

export async function fieldStatus({ date } = {}) {
  const d = dateOk(date);
  const [sites, team, jobs, checkins] = await Promise.all([E.Site.filter({ status: "active" }, ALL), E.SiteAssignment.filter({ active: true }, ALL), E.ContractorJob.filter({}, ALL), E.SiteCheckin.filter({ date: d }, { ...ALL, sort: "at" })]);
  const siteOf = Object.fromEntries(sites.map((s) => [s.id, s]));
  const people = [
    ...team.filter((a) => siteOf[a.site_id]).map((a) => ({ key: a.id, id: a.staff_id, name: a.staff_name, type: "staff", role: a.role, site: siteOf[a.site_id] })),
    ...jobs.filter((j) => j.status !== "done" && siteOf[j.site_id]).map((j) => ({ key: j.id, id: j.contractor_id, name: j.contractor_name, type: "contractor", role: "contractor", site: siteOf[j.site_id] })),
  ];
  const rows = dayStatus(people, checkins, { isToday: d === todayISO() }).map((r) => ({
    person: r.name, type: r.type, site: r.site.name, status: r.state, late: !!r.late, first_in: r.firstIn?.time || null,
    last: r.last ? `${r.last.kind} ${r.last.time}` : null, distance_m: r.last?.distance_m ?? null,
  }));
  const counts = rows.reduce((c, r) => ({ ...c, [r.status]: (c[r.status] || 0) + 1 }), { late: rows.filter((r) => r.late).length });
  return { date: d, counts, rows };
}

export async function personHistory({ who, month }) {
  const m = monthOk(month || currentMonth());
  let id;
  let name;
  try {
    const s = await person(who);
    id = s.id;
    name = s.name;
  } catch {
    const c = await resolve("Contractor", who, { label: "contractor" });
    id = c.id;
    name = c.name;
  }
  const checkins = await E.SiteCheckin.filter({ person_id: id, date: { $gte: `${m}-01`, $lte: `${m}-31` } }, { ...ALL, sort: "at" });
  const att = await E.Attendance.filter({ staff_id: id, date: { $gte: `${m}-01`, $lte: `${m}-31` } }, { ...ALL, sort: "date" });
  return { person: name, month: m, checkins: checkins.map((c) => ({ date: c.date, time: c.time, kind: c.kind, site: c.site_name, distance_m: c.distance_m, within: c.within })), attendance: att.map((a) => ({ date: a.date, status: a.status, in: a.check_in, out: a.check_out })) };
}

/** Owner records a check-in for someone (e.g. backfill from a paper register). */
export async function recordCheckin({ who, site, kind = "in", date, time, lat, lng }) {
  const s = await findSite(site);
  let p;
  let type = "staff";
  try {
    p = await person(who);
  } catch {
    p = await resolve("Contractor", who, { label: "contractor" });
    type = "contractor";
  }
  const d = dateOk(date);
  const t = /^\d{2}:\d{2}$/.test(time || "") ? time : fail("time must look like 09:30");
  const pt = lat != null && lng != null ? { lat: n(lat), lng: n(lng) } : null;
  const dist = pt && s.lat != null ? distanceM(pt, { lat: n(s.lat), lng: n(s.lng) }) : null;
  return E.SiteCheckin.create({ person_id: p.id, person_name: p.name, person_type: type, site_id: s.id, site_name: s.name, kind, date: d, time: t, at: new Date(`${d}T${t}:00${process.env.LECASA_UTC_OFFSET || "+05:30"}`).toISOString(), lat: pt?.lat ?? null, lng: pt?.lng ?? null, distance_m: dist, within: dist == null ? null : dist <= n(s.radius || DEFAULT_RADIUS), source: "entered by owner" });
}

/* ---------- Contractors ---------- */

const findContractor = (ref) => resolve("Contractor", ref, { label: "contractor" });

export async function upsertContractor(input) {
  const { id, ...f } = input;
  const data = clean({ ...f, default_basis: oneOf(PAY_BASIS, f.default_basis, "default_basis"), default_rate: f.default_rate != null ? n(f.default_rate) : undefined, team_size: f.team_size != null ? n(f.team_size) : undefined });
  if (id) return E.Contractor.update((await findContractor(id)).id, data);
  if (!String(f.name || "").trim()) fail("Name is required");
  return E.Contractor.create({ trade: "Fitter", default_basis: "day", default_rate: 0, team_size: 0, status: "active", ...data, name: f.name.trim() });
}

export async function hireContractor({ contractor, site, basis, rate, planned_qty, scope = "", start_date }) {
  const c = await findContractor(contractor);
  const s = await findSite(site);
  const b = oneOf(PAY_BASIS, basis || c.default_basis || "day", "basis");
  const r = rate != null ? n(rate) : n(c.default_rate);
  if (r <= 0) fail("Give the rate (per day, per sqft, or the fixed amount)");
  const job = await E.ContractorJob.create({ contractor_id: c.id, contractor_name: c.name, site_id: s.id, site_name: s.name, basis: b, rate: r, planned_qty: b === "fixed" ? 0 : n(planned_qty), scope, start_date: dateOk(start_date), status: "active" });
  return { job_id: job.id, contractor: c.name, site: s.name, rate: rateText(job) };
}

async function findJob({ job, contractor, site }) {
  if (job) return E.ContractorJob.get(job);
  const c = await findContractor(contractor);
  const q = { contractor_id: c.id };
  if (site) q.site_id = (await findSite(site)).id;
  const jobs = (await E.ContractorJob.filter(q, ALL)).filter((j) => j.status !== "done");
  if (jobs.length === 1) return jobs[0];
  fail(jobs.length ? `${c.name} has ${jobs.length} open jobs: ${jobs.map((j) => `${j.site_name} (job ${j.id})`).join("; ")}. Say the site or job.` : `${c.name} has no open job${site ? " at that site" : ""}. Hire them first.`);
}

export async function logWork({ job, contractor, site, date, days, sqft, percent, workers = 0, note = "" }) {
  const j = await findJob({ job, contractor, site });
  const logs = await E.ContractorLog.filter({ job_id: j.id }, ALL);
  const row = { days: 0, sqft: 0, percent: 0 };
  if (j.basis === "day") row.days = n(days) || fail("Give days (0.5 for half a day)");
  if (j.basis === "sqft") row.sqft = n(sqft) || fail("Give sqft done");
  if (j.basis === "fixed") {
    row.percent = n(percent) || fail("Give percent of the job finished in this entry");
    const so = jobProgress(j, logs).done;
    if (so + row.percent > 100) fail(`Only ${100 - so}% of this job is left`);
  }
  const amount = logAmount(j, row);
  await E.ContractorLog.create({ job_id: j.id, contractor_id: j.contractor_id, contractor_name: j.contractor_name, site_id: j.site_id, site_name: j.site_name, date: dateOk(date), ...row, amount, workers: n(workers), note });
  const p = jobProgress(j, [...logs, { job_id: j.id, ...row }]);
  return { contractor: j.contractor_name, site: j.site_name, this_entry: amount, job_done: p.doneLabel, job_earned: p.earned };
}

export async function payContractor({ contractor, amount, job, site, type = "payment", date, mode = "cash", reference = "", notes = "" }) {
  const c = await findContractor(contractor);
  if (n(amount) <= 0) fail("Amount must be above zero");
  if (!["payment", "advance"].includes(type)) fail("type must be payment or advance");
  let j = null;
  if (job || site) j = await findJob({ job, contractor: c.id, site }).catch((e) => fail(e.message));
  await E.ContractorPayment.create({ contractor_id: c.id, contractor_name: c.name, job_id: j?.id || "", site_id: j?.site_id || "", site_name: j?.site_name || "", amount: n(amount), date: dateOk(date), mode, type, reference, notes });
  const [b] = await contractorBalances({ contractor: c.id });
  return b;
}

export async function contractorBalances({ contractor } = {}) {
  const list = contractor ? [await findContractor(contractor)] : await E.Contractor.filter({}, { ...ALL, sort: "name" });
  const [jobs, logs, pays] = await Promise.all([E.ContractorJob.filter({}, ALL), E.ContractorLog.filter({}, ALL), E.ContractorPayment.filter({}, ALL)]);
  const comm = await commissionRows();
  return list.map((c) => {
    const mj = jobs.filter((j) => j.contractor_id === c.id);
    const l = ledger(mj, logs, pays.filter((p) => p.contractor_id === c.id));
    const com = comm.filter((x) => x.contractor_id === c.id).reduce((t, x) => ({ due: t.due + Math.max(0, x.calc.due), paid: t.paid + x.calc.paid }), { due: 0, paid: 0 });
    return { contractor: c.name, id: c.id, ...l, commission_due: com.due, commission_paid: com.paid, open_jobs: mj.filter((j) => j.status !== "done").map((j) => `${j.site_name}: ${rateText(j)}, ${jobProgress(j, logs).doneLabel}`) };
  });
}

/* ---------- Logins ---------- */

export async function listUsers() {
  return (await E.AppUser.filter({}, { ...ALL, sort: "name" })).map(({ pin_hash, pin_seed, ...u }) => ({ ...u, sample_pin: !!pin_seed }));
}

export async function upsertLogin({ id, name, phone, role, pin, staff, contractor, active }) {
  const users = await E.AppUser.filter({}, ALL);
  const existing = id ? users.find((u) => u.id === id || u.phone === normalizePhone(id)) || fail("Login not found") : null;
  const r = role ? oneOf(ROLES, role, "role") : existing?.role;
  if (!r) fail("Give a role: owner, supervisor, staff or contractor");
  const p = phone ? normalizePhone(phone) : existing?.phone;
  if (!p || p.length !== 10) fail("Give a 10-digit mobile number");
  if (users.some((u) => u.phone === p && u.id !== existing?.id)) fail("Another login already uses this number");
  if (!existing && !validPin(pin)) fail("Set a 4-digit PIN");
  if (pin && !validPin(pin)) fail("PIN must be 4 digits");
  const data = { role: r, phone: p };
  if (name) data.name = String(name).trim();
  if (active != null) data.active = !!active;
  if (r === "staff" || r === "supervisor") {
    const s = staff ? await person(staff) : existing?.staff_id ? { id: existing.staff_id } : fail("Link this login to a staff member");
    Object.assign(data, { staff_id: s.id, contractor_id: "" });
    if (!data.name && !existing) data.name = s.name;
  } else if (r === "contractor") {
    const c = contractor ? await findContractor(contractor) : existing?.contractor_id ? { id: existing.contractor_id } : fail("Link this login to a contractor");
    Object.assign(data, { contractor_id: c.id, staff_id: "" });
    if (!data.name && !existing) data.name = c.name;
  } else Object.assign(data, { staff_id: "", contractor_id: "" });
  const owners = users.filter((u) => u.role === "owner" && u.active !== false);
  if (existing?.role === "owner" && (r !== "owner" || data.active === false) && owners.length <= 1) fail("Keep at least one active owner");
  if (pin) Object.assign(data, { pin_hash: await hashPin(p, pin), pin_seed: "" });
  else if (existing && existing.phone !== p) fail("A new number needs a new PIN too");
  const saved = existing ? await E.AppUser.update(existing.id, data) : await E.AppUser.create({ active: true, ...data, name: data.name || fail("Give a name") });
  const { pin_hash, pin_seed, ...u } = saved;
  return u;
}

/* ---------- Generic ---------- */

export async function counts() {
  return entityCounts();
}

/* ---------- Added after audit: suppliers, e-way bills, reports, ledgers, edits ---------- */

export async function listParties({ include_inactive = false } = {}) {
  const [parties, inv, pays, discs, advs, cns] = await Promise.all([E.Party.filter({}, { ...ALL, sort: "name" }), E.Invoice.filter({}, ALL), E.Payment.filter({}, ALL), E.Discount.filter({ kind: "settlement" }, ALL), E.Advance.filter({}, ALL), E.CreditNote.filter({}, ALL)]);
  const today = todayISO();
  return parties
    .filter((p) => include_inactive || p.status !== "inactive")
    .map((p) => {
      const mine = inv.filter((i) => i.party_id === p.id || (!i.party_id && i.party_name === p.name));
      const s = partySummary({ party: p, invoices: mine, payments: pays, discounts: discs, advances: advs.filter((a) => a.party_id === p.id), creditNotes: cns.filter((c) => c.party_id === p.id), today });
      return { id: p.id, name: p.name, city: p.city, phone: p.phone, gstin: p.gstin, invoices: mine.filter((i) => i.status !== "cancelled").length, billed: s.billed, balance: s.balance, overdue: s.overdue_amount, advance_unused: s.advance_left, credit_limit: n(p.credit_limit) || null, over_limit: s.over_limit };
    });
}

/** Your own company's details: one record, printed on documents. */
export async function saveCompany(input) {
  const data = clean(input);
  if (data.gstin) {
    const g = checkGstin(data.gstin);
    if (!g.ok) fail(g.error);
    data.gstin = g.gstin;
    if (g.state && !data.state) data.state = g.state;
  }
  const [rec] = await E.Company.filter({}, { sort: "created_date", limit: 1 });
  if (!rec && !String(data.name || "").trim()) fail("Company name is required");
  return rec ? E.Company.update(rec.id, data) : E.Company.create(data);
}

export async function upsertSupplier(input) {
  const { id, ...f } = input;
  const data = clean(f);
  if (id) return E.Supplier.update((await resolve("Supplier", id, { label: "supplier" })).id, data);
  if (!String(f.name || "").trim()) fail("Supplier name is required");
  const dup = (await E.Supplier.filter({}, ALL)).find((s) => s.name.toLowerCase() === f.name.trim().toLowerCase());
  if (dup) fail(`Supplier already exists: ${dup.name} (id ${dup.id}). Pass its id to update it.`);
  return E.Supplier.create({ status: "active", ...data, name: f.name.trim() });
}

export async function listSuppliers({ include_inactive = false } = {}) {
  return (await E.Supplier.filter({}, { ...ALL, sort: "name" })).filter((s) => include_inactive || s.status !== "inactive");
}

export async function stockMovements({ product, from, to, type, limit = 100 } = {}) {
  const q = {};
  if (product) q.product_id = (await resolve("Product", product, { label: "product" })).id;
  if (type) q.type = type;
  if (from || to) q.date = clean({ $gte: from, $lte: to });
  const rows = await E.StockMovement.filter(q, { sort: "-date", limit: Math.min(n(limit) || 100, 1000) });
  return rows.map((m) => ({ date: m.date, product: m.product_name, type: m.type, quantity: m.quantity, unit: m.unit, reference: m.reference, party: m.party_name, notes: m.notes }));
}

const addDays = (iso, days) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

export async function saveEwayBill(input) {
  const { id, invoice, ...f } = input;
  const existing = id ? await resolve("EWayBill", id, { field: "ewb_number", label: "e-way bill" }) : null;
  if (!existing && !String(f.ewb_number || "").trim()) fail("Give the e-way bill number");
  const inv = invoice ? await findInvoice(invoice) : null;
  const generated = dateOk(f.generated_date || existing?.generated_date);
  const km = f.distance_km != null ? n(f.distance_km) : n(existing?.distance_km);
  const data = clean({
    ...f, generated_date: generated, distance_km: km,
    goods_value: f.goods_value != null ? n(f.goods_value) : inv ? n(inv.total) : undefined,
    valid_until: addDays(generated, Math.max(1, Math.ceil(km / 200))),
    invoice_id: inv?.id, invoice_number: inv?.invoice_number, party_name: f.party_name || inv?.party_name,
  });
  if (existing?.invoice_id && inv && existing.invoice_id !== inv.id) await E.Invoice.update(existing.invoice_id, { eway_bill_number: "" }).catch(() => {});
  const saved = existing ? await E.EWayBill.update(existing.id, data) : await E.EWayBill.create({ status: "active", ...data });
  if (saved.invoice_id) await E.Invoice.update(saved.invoice_id, { eway_bill_number: saved.ewb_number });
  return saved;
}

export async function cancelEwayBill({ eway_bill }) {
  const b = await resolve("EWayBill", eway_bill, { field: "ewb_number", label: "e-way bill" });
  await E.EWayBill.update(b.id, { status: "cancelled" });
  if (b.invoice_id) await E.Invoice.update(b.invoice_id, { eway_bill_number: "" }).catch(() => {});
  return { cancelled: b.ewb_number };
}

export async function listEwayBills({ status, from, to } = {}) {
  const q = {};
  if (status) q.status = status;
  if (from || to) q.generated_date = clean({ $gte: from, $lte: to });
  const today = todayISO();
  return (await E.EWayBill.filter(q, { ...ALL, sort: "-generated_date" })).map((b) => ({ ...b, expired: b.status === "active" && b.valid_until && b.valid_until < today }));
}

export async function salesReport({ from, to, group = "month" } = {}) {
  const q = { invoice_date: clean({ $gte: from, $lte: to }) };
  const rows = (await E.Invoice.filter(q, { ...ALL, sort: "invoice_date" })).filter((i) => i.status !== "cancelled");
  const key = (i) => (group === "party" ? i.party_name : group === "day" ? i.invoice_date : String(i.invoice_date).slice(0, 7));
  const groups = {};
  for (const i of rows) {
    const g = (groups[key(i)] ||= { invoices: 0, before_discount: 0, discount: 0, taxable: 0, cgst: 0, sgst: 0, igst: 0, total: 0, received: 0, settled_discount: 0 });
    g.invoices += 1;
    g.before_discount = r2(g.before_discount + n(i.subtotal));
    g.discount = r2(g.discount + n(i.discount));
    g.settled_discount = r2(g.settled_discount + n(i.settled_discount));
    g.taxable = r2(g.taxable + n(i.taxable_value));
    g.cgst = r2(g.cgst + n(i.cgst));
    g.sgst = r2(g.sgst + n(i.sgst));
    g.igst = r2(g.igst + n(i.igst));
    g.total += n(i.total);
    g.received += n(i.paid_amount);
  }
  const byRate = {};
  rows.forEach((i) => (i.items || []).forEach((l) => (byRate[`${n(l.gst_rate)}%`] = r2((byRate[`${n(l.gst_rate)}%`] || 0) + n(l.amount)))));
  const sum = (k) => r2(Object.values(groups).reduce((s, g) => s + g[k], 0));
  const cns = (await E.CreditNote.filter({ date: clean({ $gte: from, $lte: to }) }, ALL)).filter((c) => c.status !== "cancelled");
  const cs = (k) => r2(cns.reduce((t, c) => t + n(c[k]), 0));
  const credit_notes = { count: cns.length, taxable: cs("taxable_value"), cgst: cs("cgst"), sgst: cs("sgst"), igst: cs("igst"), total: cs("total") };
  const net = { taxable: r2(sum("taxable") - credit_notes.taxable), cgst: r2(sum("cgst") - credit_notes.cgst), sgst: r2(sum("sgst") - credit_notes.sgst), igst: r2(sum("igst") - credit_notes.igst), total: r2(sum("total") - credit_notes.total) };
  return { from: from || "start", to: to || "today", group, totals: { invoices: rows.length, before_discount: sum("before_discount"), discount: sum("discount"), settled_discount: sum("settled_discount"), taxable: sum("taxable"), cgst: sum("cgst"), sgst: sum("sgst"), igst: sum("igst"), total: sum("total"), received: sum("received") }, credit_notes, net_of_credit_notes: net, line_value_by_gst_rate: byRate, rows: groups };
}

export async function editPayroll({ month, staff, allowances, overtime_amount, deductions, advance, notes }) {
  const m = monthOk(month);
  const s = await person(staff);
  const [rec] = await E.Payroll.filter({ month: m, staff_id: s.id }, { limit: 1 });
  if (!rec) fail(`No payroll for ${s.name} in ${m}. Run payroll with generate first.`);
  if (rec.status === "paid") fail("This salary is already marked paid. Record extra money with pay_staff.");
  const next = { allowances: allowances ?? rec.allowances, overtime_amount: overtime_amount ?? rec.overtime_amount, deductions: deductions ?? rec.deductions, advance: advance ?? rec.advance };
  const net = n(rec.basic) + n(next.allowances) + n(next.overtime_amount) - n(next.deductions) - n(next.advance);
  return E.Payroll.update(rec.id, clean({ ...Object.fromEntries(Object.entries(next).map(([k, v]) => [k, n(v)])), net_pay: Math.max(0, net), notes }));
}

export async function staffLedger({ staff }) {
  const s = await person(staff);
  const [att, pay, pmt, earn] = await Promise.all([E.Attendance.filter({ staff_id: s.id }, ALL), E.Payroll.filter({ staff_id: s.id }, ALL), E.StaffPayment.filter({ staff_id: s.id }, { ...ALL, sort: "-date" }), E.StaffEarning.filter({ staff_id: s.id }, { ...ALL, sort: "-date" })]);
  const rows = buildMonthlyLedger(s, att, pay, pmt, earn).map(({ sheet, parts, ...r }) => ({ ...r, payroll_status: sheet?.status || "none" }));
  return { staff: s.name, monthly_salary: n(s.monthly_salary), daily_wage: n(s.daily_wage), balance_due: rows.reduce((t, r) => t + r.due, 0), months: rows, extra_earnings: earn.map((e) => ({ id: e.id, date: e.date, month: e.month, type: e.type, amount: e.amount, hours: e.hours, notes: e.notes })), recent_payments: pmt.slice(0, 20).map((p) => ({ date: p.date, amount: p.amount, type: p.type, mode: p.mode, month: p.month })) };
}

export async function updateExpense({ id, category, ...f }) {
  const e = await E.Expense.get(id);
  const data = clean({ ...f, amount: f.amount != null ? n(f.amount) : undefined, date: f.date ? dateOk(f.date) : undefined });
  if (category) {
    const cats = await E.ExpenseCategory.filter({}, ALL);
    let c = cats.find((x) => x.name.toLowerCase() === String(category).toLowerCase());
    if (!c) c = await E.ExpenseCategory.create({ name: String(category).trim(), status: "active" });
    Object.assign(data, { category_id: c.id, category_name: c.name });
  }
  return E.Expense.update(e.id, data);
}

export async function removeInvoicePayment({ payment_id }) {
  const p = await E.Payment.get(payment_id);
  const inv = await E.Invoice.get(p.invoice_id);
  await E.Payment.delete(p.id);
  if (p.advance_id) {
    const adv = await E.Advance.get(p.advance_id).catch(() => null);
    if (adv) await E.Advance.update(adv.id, { applied_amount: Math.max(0, r2(n(adv.applied_amount) - n(p.amount))) });
  }
  const paid = Math.max(0, n(inv.paid_amount) - n(p.amount));
  const status = inv.status === "cancelled" ? "cancelled" : paymentStatus(inv, paid);
  return invSummary(await E.Invoice.update(inv.id, { paid_amount: paid, status }));
}

export async function updateContractorJob({ job, contractor, site, rate, planned_qty, scope, status, start_date }) {
  const j = await findJob({ job, contractor, site }).catch(async (e) => {
    if (job) throw e;
    const c = await findContractor(contractor);
    const q = { contractor_id: c.id };
    if (site) q.site_id = (await findSite(site)).id;
    const all = await E.ContractorJob.filter(q, ALL);
    if (all.length === 1) return all[0];
    throw e;
  });
  const data = clean({ rate: rate != null ? n(rate) : undefined, planned_qty: planned_qty != null ? n(planned_qty) : undefined, scope, start_date: start_date ? dateOk(start_date) : undefined, status: status ? (["active", "done"].includes(status) ? status : fail("status must be active or done")) : undefined });
  if (status === "done") data.end_date = todayISO();
  const saved = await E.ContractorJob.update(j.id, data);
  return { job_id: saved.id, contractor: saved.contractor_name, site: saved.site_name, rate: rateText(saved), status: saved.status };
}

export async function contractorDetail({ contractor }) {
  const c = await findContractor(contractor);
  const [jobs, logs, pays] = await Promise.all([E.ContractorJob.filter({ contractor_id: c.id }, ALL), E.ContractorLog.filter({ contractor_id: c.id }, { ...ALL, sort: "-date" }), E.ContractorPayment.filter({ contractor_id: c.id }, { ...ALL, sort: "-date" })]);
  return {
    ...c, ...ledger(jobs, logs, pays),
    jobs: jobs.map((j) => {
      const p = jobProgress(j, logs);
      const paid = pays.filter((x) => x.job_id === j.id).reduce((t, x) => t + n(x.amount), 0);
      return { job_id: j.id, site: j.site_name, basis: j.basis, rate: rateText(j), scope: j.scope, status: j.status, done: p.doneLabel, earned: p.earned, paid, due: p.earned - paid };
    }),
    work_log: logs.slice(0, 50).map((l) => ({ id: l.id, date: l.date, site: l.site_name, days: l.days, sqft: l.sqft, percent: l.percent, amount: l.amount, workers: l.workers, note: l.note })),
    payments: pays.slice(0, 50).map((p) => ({ id: p.id, date: p.date, amount: p.amount, type: p.type, mode: p.mode, site: p.site_name })),
    commissions: (await listCommissions({ referrer: c.id })).commissions,
  };
}

export async function teamBoard() {
  const [staff, team, sites, jobs, contractors] = await Promise.all([E.Staff.filter({}, { ...ALL, sort: "name" }), E.SiteAssignment.filter({ active: true }, ALL), E.Site.filter({ status: "active" }, ALL), E.ContractorJob.filter({}, ALL), E.Contractor.filter({}, { ...ALL, sort: "name" })]);
  const active = new Set(sites.map((s) => s.id));
  const live = team.filter((a) => active.has(a.site_id));
  const crews = jobs.filter((j) => j.status !== "done" && active.has(j.site_id));
  return {
    staff: staff.filter((s) => s.status !== "inactive").map((s) => ({ name: s.name, role: s.role, sites: live.filter((a) => a.staff_id === s.id).map((a) => `${a.site_name} (${a.role})`) })),
    not_on_any_site: staff.filter((s) => s.status !== "inactive" && !live.some((a) => a.staff_id === s.id)).map((s) => s.name),
    sites_with_no_team: sites.filter((s) => !live.some((a) => a.site_id === s.id) && !crews.some((j) => j.site_id === s.id)).map((s) => s.name),
    contractors: contractors.filter((c) => c.status !== "inactive").map((c) => ({ name: c.name, trade: c.trade, working_at: crews.filter((j) => j.contractor_id === c.id).map((j) => `${j.site_name} (${rateText(j)})`) })),
  };
}

export async function consentList() {
  return (await E.TrackingConsent.filter({}, { ...ALL, sort: "-at" })).map((c) => ({ person: c.person_name, type: c.person_type, agreed_at: c.at }));
}


/* ---------- Orders and sending invoices ---------- */

export async function saveOrder(input) {
  const { id, party, taken_by, site, commission_to, no_commission, ...f } = input;
  const existing = id ? await resolve("Order", id, { field: "order_number", label: "order" }) : null;
  const data = clean({
    ordered_by_name: f.ordered_by_name?.trim(), ordered_by_phone: f.ordered_by_phone, description: f.description?.trim(), notes: f.notes,
    received_via: oneOf(RECEIVED_VIA, f.received_via, "received_via"), status: oneOf(ORDER_STATUS.filter((x) => x.value !== "invoiced"), f.status, "status"),
    order_date: f.order_date ? dateOk(f.order_date, "order_date") : undefined, needed_by: f.needed_by ? dateOk(f.needed_by, "needed_by") : undefined,
    estimated_value: f.estimated_value != null ? n(f.estimated_value) : undefined,
    agreed_discount_type: f.agreed_discount_type, agreed_discount_value: f.agreed_discount_value != null ? n(f.agreed_discount_value) : undefined,
    agreed_discount_reason: f.agreed_discount_reason ? oneOf(DISCOUNT_REASONS, f.agreed_discount_reason, "agreed_discount_reason") : undefined,
  });
  if (data.status === "delivered") data.delivered_date = todayISO();
  if (party) {
    const p = await resolve("Party", party, { label: "party" });
    Object.assign(data, { party_id: p.id, party_name: p.name });
    if (!existing && !data.ordered_by_name && p.contact_person) data.ordered_by_name = p.contact_person;
    if (!existing && !data.ordered_by_phone && p.phone) data.ordered_by_phone = p.phone;
  }
  if (taken_by) {
    const st = await person(taken_by);
    Object.assign(data, { received_by_staff_id: st.id, received_by_name: st.name });
  }
  if (site) {
    const s2 = await findSite(site);
    Object.assign(data, { site_id: s2.id, site_name: s2.name });
  }
  // Commission terms
  if (no_commission) Object.assign(data, { commission_basis: "", commission_rate: 0, commission_to_contractor_id: "", commission_to_name: "", commission_to_phone: "" });
  else if (commission_to || f.commission_basis || f.commission_rate != null) {
    if (commission_to) {
      const con = await E.Contractor.filter({}, ALL).then((all) => all.find((c) => c.id === commission_to || c.name.toLowerCase() === String(commission_to).toLowerCase()) || (all.filter((c) => c.name.toLowerCase().includes(String(commission_to).toLowerCase())).length === 1 ? all.find((c) => c.name.toLowerCase().includes(String(commission_to).toLowerCase())) : null));
      Object.assign(data, con ? { commission_to_contractor_id: con.id, commission_to_name: con.name, commission_to_phone: f.commission_to_phone || con.phone || "" } : { commission_to_contractor_id: "", commission_to_name: String(commission_to).trim(), commission_to_phone: f.commission_to_phone || "" });
    }
    data.commission_basis = oneOf(COMMISSION_BASIS, f.commission_basis || existing?.commission_basis || "pct_taxable", "commission_basis");
    data.commission_due_on = oneOf(COMMISSION_DUE_ON, f.commission_due_on || existing?.commission_due_on || "payment", "commission_due_on");
    if (f.commission_rate != null) data.commission_rate = n(f.commission_rate);
    const rate = data.commission_rate ?? n(existing?.commission_rate);
    if (!(rate > 0)) fail("Give commission_rate (a percent, or rupees for fixed)");
    if (data.commission_basis !== "fixed" && rate > 50) fail("Commission over 50% looks wrong");
    if (!(data.commission_to_name || existing?.commission_to_name)) fail("Say who gets the commission (commission_to)");
  }
  if (existing) {
    if (existing.status === "invoiced" && data.status) fail("This order is already invoiced");
    const saved = await E.Order.update(existing.id, data);
    const [c] = await E.Commission.filter({ order_id: existing.id }, { limit: 1 });
    if (c) await E.Commission.update(c.id, { commission_basis: saved.commission_basis, commission_rate: n(saved.commission_rate), commission_due_on: saved.commission_due_on, contractor_id: saved.commission_to_contractor_id || "", referrer_name: saved.commission_to_name || "", referrer_phone: saved.commission_to_phone || "", status: saved.commission_basis ? "active" : "cancelled" });
    else if (saved.invoice_id && saved.commission_basis) {
      const inv = await E.Invoice.get(saved.invoice_id).catch(() => null);
      const row = inv ? commissionFromOrder(saved, inv) : null;
      if (row) await E.Commission.create(row);
    }
    return saved;
  }
  if (!data.party_id) fail("Say which client the order is from");
  if (!data.ordered_by_name) fail("Say who gave the order");
  if (!data.description) fail("Say what was ordered");
  const all = await E.Order.filter({}, ALL);
  const d = data.order_date || todayISO();
  return E.Order.create({ status: "new", received_via: "call", ...data, order_date: d, order_number: nextOrderNumber(all.map((o) => o.order_number), d) });
}

export async function listOrders({ status, party, view } = {}) {
  const q = {};
  if (status) q.status = status;
  if (party) q.party_id = (await resolve("Party", party, { label: "party" })).id;
  let rows = await E.Order.filter(q, { ...ALL, sort: "-order_date" });
  const inv = Object.fromEntries((await E.Invoice.filter({}, ALL)).map((i) => [i.id, i]));
  if (view === "open") rows = rows.filter(OPEN_ORDER);
  if (view === "to_invoice") rows = rows.filter((o) => o.status === "delivered");
  if (view === "invoice_not_sent") rows = rows.filter((o) => o.invoice_id && inv[o.invoice_id] && sendState(inv[o.invoice_id]).key === "unsent");
  return rows.map((o) => ({
    id: o.id, order: o.order_number, date: o.order_date, party: o.party_name, ordered_by: o.ordered_by_name, phone: o.ordered_by_phone, came_in_by: o.received_via, taken_by: o.received_by_name || null,
    what: o.description, value: n(o.estimated_value), needed_by: o.needed_by || null, site: o.site_name || null, status: o.status,
    commission: o.commission_basis ? `${o.commission_to_name}: ${termsText(o)}` : null,
    invoice: o.invoice_id ? { number: o.invoice_number, sent: inv[o.invoice_id] ? sendState(inv[o.invoice_id]).label : "unknown" } : null,
  }));
}

export async function markInvoiceSent({ invoice, via = "whatsapp", to = "", date, undo = false }) {
  const inv = await findInvoice(invoice);
  if (undo) return invSummary(await E.Invoice.update(inv.id, { sent_at: "", sent_via: "", last_sent_at: "", sends: [] }));
  if (!SEND_VIA.some((x) => x.value === via)) fail(`via must be one of ${SEND_VIA.map((x) => x.value).join(", ")}`);
  const at = date ? `${dateOk(date)}T12:00:00.000Z` : new Date().toISOString();
  const sends = [...(inv.sends || []), { at, via, to }];
  return invSummary(await E.Invoice.update(inv.id, { sent_at: inv.sent_at || at, sent_via: inv.sent_via || via, last_sent_at: at, sends }));
}


/* ---------- Commissions ---------- */

async function commissionRows() {
  const [rows, pays, inv] = await Promise.all([E.Commission.filter({}, { ...ALL, sort: "-created_date" }), E.CommissionPayment.filter({}, ALL), E.Invoice.filter({}, ALL)]);
  const invOf = Object.fromEntries(inv.map((i) => [i.id, i]));
  return rows.map((c) => ({ ...c, calc: commissionFor(c, invOf[c.invoice_id], pays) }));
}

export async function listCommissions({ referrer, due_only = false } = {}) {
  let rows = await commissionRows();
  if (referrer) {
    const low = String(referrer).toLowerCase();
    rows = rows.filter((r) => r.contractor_id === referrer || String(r.referrer_name || "").toLowerCase().includes(low));
  }
  if (due_only) rows = rows.filter((r) => r.calc.due > 0.5);
  return {
    total_due: rows.reduce((t, r) => t + Math.max(0, r.calc.due), 0),
    commissions: rows.map((r) => ({ id: r.id, to: r.referrer_name, contractor: !!r.contractor_id, order: r.order_number, invoice: r.invoice_number, client: r.party_name, terms: termsText(r), payable: r.commission_due_on === "invoice" ? "on invoice" : "as client pays", full: r.calc.full, earned: r.calc.earned, paid: r.calc.paid, due: r.calc.due, state: r.calc.state, ...(r.calc.due < -0.5 ? { note: `Paid ₹${-r.calc.due} more than earned. Recover it or adjust on the next order.` } : {}) })),
  };
}

export async function payCommission({ commission, referrer, invoice, amount, date, mode = "cash", reference = "", notes = "" }) {
  let rows = await commissionRows();
  let c;
  if (commission) c = rows.find((r) => r.id === commission) || fail("Commission not found");
  else {
    if (invoice) {
      const inv = await findInvoice(invoice);
      rows = rows.filter((r) => r.invoice_id === inv.id);
    }
    if (referrer) {
      const low = String(referrer).toLowerCase();
      rows = rows.filter((r) => r.contractor_id === referrer || String(r.referrer_name || "").toLowerCase().includes(low));
    }
    const due = rows.filter((r) => r.calc.due > 0.5);
    if (due.length !== 1) fail(due.length ? `${due.length} commissions are due: ${due.map((r) => `${r.referrer_name} on ${r.invoice_number} ₹${r.calc.due} (id ${r.id})`).join("; ")}. Say which.` : "No commission is due for that.");
    c = due[0];
  }
  const amt = n(amount) || c.calc.due;
  if (amt <= 0) fail("Amount must be above zero");
  if (amt > c.calc.full - c.calc.paid + 0.5) fail(`Only ₹${r2(c.calc.full - c.calc.paid)} is left on this commission`);
  await E.CommissionPayment.create({ commission_id: c.id, contractor_id: c.contractor_id || "", referrer_name: c.referrer_name, invoice_number: c.invoice_number, order_number: c.order_number, amount: amt, date: dateOk(date), mode, reference, notes });
  const after = (await commissionRows()).find((r) => r.id === c.id);
  return { paid_to: c.referrer_name, invoice: c.invoice_number, amount: amt, still_due: after.calc.due, state: after.calc.state };
}


/* ---------- Party payment, proformas, credit notes, challans ---------- */

/** One receipt from a party. It goes against the running balance, or first on the invoices named; whatever they do not take stays on the account. */
export async function recordPartyPayment({ party, amount, date, mode = "bank", reference = "", notes = "", invoices: only, dry_run = false }) {
  const p = await resolve("Party", party, { label: "party" });
  const v = r2(amount);
  if (v <= 0) fail("Amount must be above zero");
  const d = dateOk(date);
  const m = await partyMoney(p);
  const ids = (await Promise.all((only || []).map(findInvoice))).map((i) => (i.party_id && i.party_id !== p.id ? fail(`${i.invoice_number} belongs to ${i.party_name}`) : i.id));
  const { parts } = allocatePayment(m.invoices, v, ids);
  const balance = partySummary({ ...m, today: todayISO() }).balance;
  if (dry_run) {
    const placed = r2(parts.reduce((t, x) => t + x.amount, 0));
    return { dry_run: true, to_invoices: parts.map((x) => ({ invoice: x.invoice.invoice_number, amount: x.amount })), on_account: r2(v - placed), balance_now: balance, balance_after: r2(balance - v) };
  }
  let left = v;
  const done = [];
  for (const x of parts) {
    const inv = await E.Invoice.get(x.invoice.id);
    const amt = r2(Math.min(x.amount, invoiceBalance(inv)));
    if (amt < 0.5) continue;
    await E.Payment.create({ invoice_id: inv.id, invoice_number: inv.invoice_number, party_name: inv.party_name, amount: amt, date: d, mode, reference, notes: [notes, amt < v ? `Part of ${v} received from ${p.name}` : ""].filter(Boolean).join(" · ") });
    const paid = n(inv.paid_amount) + amt;
    await E.Invoice.update(inv.id, { paid_amount: paid, status: paymentStatus(inv, paid) });
    done.push({ invoice: inv.invoice_number, amount: amt });
    left = r2(left - amt);
  }
  if (left > 0) await E.Advance.create({ party_id: p.id, party_name: p.name, amount: left, applied_amount: 0, date: d, mode, reference, notes: [notes, done.length ? `Part of ${v} received` : ""].filter(Boolean).join(" · "), source: "account", status: "active" });
  return { to_invoices: done, on_account: left, balance_now: partySummary({ ...(await partyMoney(p)), today: todayISO() }).balance };
}

/** Advances that were really payments against the balance: move them to the account. The balance does not change. */
export async function moveAdvancesToAccount({ party, advances: only, dry_run = false }) {
  const p = await resolve("Party", party, { label: "party" });
  const rows = (await E.Advance.filter({ party_id: p.id }, { ...ALL, sort: "date" })).filter((a) => a.status !== "cancelled" && (a.source || "receipt") === "receipt" && (!only?.length || only.includes(a.id)));
  const missing = (only || []).filter((id) => !rows.some((a) => a.id === id));
  if (missing.length) fail(`Not an open advance of ${p.name}: ${missing.join(", ")}`);
  if (!dry_run) for (const a of rows) await E.Advance.update(a.id, { source: "account" });
  return { dry_run: !!dry_run, moved: rows.map((a) => ({ id: a.id, date: a.date, amount: n(a.amount), reference: a.reference })), total: r2(rows.reduce((t, a) => t + n(a.amount), 0)), balance_now: partySummary({ ...(await partyMoney(p)), today: todayISO() }).balance };
}

export async function cancelAdvance({ advance }) {
  const a = await E.Advance.get(advance);
  if (a.status === "cancelled") return { already: true };
  if (a.source === "credit_note") fail("This advance came from a credit note. Cancel the credit note instead.");
  if (n(a.applied_amount) >= 0.5) fail(`${n(a.applied_amount)} of it is already used on invoices. Remove those payments first (remove_invoice_payment).`);
  return E.Advance.update(a.id, { status: "cancelled" });
}

const findProforma = (ref) => resolve("Proforma", ref, { field: "proforma_number", label: "proforma" });

export async function createProforma({ party, items = [], proforma_date, valid_until, discount = 0, tax_mode, notes = "" }) {
  const p = await resolve("Party", party, { label: "party" });
  const lines = await buildLines(items);
  const mode = tax_mode || "intra";
  if (!["intra", "inter"].includes(mode)) fail("tax_mode must be intra or inter");
  const gross = computeTotals(lines, 0, mode).subtotal;
  const disc = Math.min(n(discount), gross);
  const t = computeTotals(lines, disc, mode);
  const date = dateOk(proforma_date, "proforma_date");
  const validTill = valid_until ? dateOk(valid_until, "valid_until") : new Date(Date.parse(`${date}T00:00:00Z`) + 15 * 86400000).toISOString().slice(0, 10);
  const all = await E.Proforma.filter({}, ALL);
  return E.Proforma.create({
    proforma_number: nextDocNumber("PI", all.map((x) => x.proforma_number), new Date(`${date}T12:00:00Z`)), proforma_date: date, valid_until: validTill, status: "draft",
    party_id: p.id, party_name: p.name, party_gstin: p.gstin || "", party_address: [p.billing_address, p.city, p.state, p.pincode].filter(Boolean).join(", "), place_of_supply: p.state || "", tax_mode: mode,
    items: lines.map((l) => ({ ...l, amount: lineAmount(l) })), subtotal: t.subtotal, discount: disc, taxable_value: t.taxable, cgst: t.cgst, sgst: t.sgst, igst: t.igst, total: t.total, notes,
  });
}

export async function setProformaStatus({ proforma, status, valid_until }) {
  const pf = await findProforma(proforma);
  if (["converted", "cancelled"].includes(pf.status)) fail(`${pf.proforma_number} is ${pf.status} and can't change`);
  if (!["draft", "sent", "accepted", "cancelled"].includes(status)) fail("status must be draft, sent, accepted or cancelled");
  return E.Proforma.update(pf.id, clean({ status, valid_until: valid_until ? dateOk(valid_until, "valid_until") : undefined }));
}

export async function convertProforma({ proforma, invoice_date, due_date, notes }) {
  const pf = await findProforma(proforma);
  if (pf.status === "converted") fail(`${pf.proforma_number} is already invoice ${pf.invoice_number}`);
  if (pf.status === "cancelled") fail(`${pf.proforma_number} is cancelled`);
  const out = await createInvoice({
    party: pf.party_id, invoice_date, due_date, tax_mode: pf.tax_mode, place_of_supply: pf.place_of_supply || undefined, discount: n(pf.discount), discount_reason: n(pf.discount) ? "negotiation" : undefined,
    items: (pf.items || []).map((l) => ({ product: l.product_id || undefined, description: l.description, qty: n(l.qty), rate: n(l.rate), unit: l.unit, hsn_code: l.hsn_code, gst_rate: n(l.gst_rate) })),
    notes: notes || `Against proforma ${pf.proforma_number} of ${pf.proforma_date}.`,
  });
  await E.Invoice.update(out.invoice.id, { proforma_id: pf.id, proforma_number: pf.proforma_number });
  await E.Proforma.update(pf.id, { status: "converted", invoice_id: out.invoice.id, invoice_number: out.invoice.number });
  return { ...out, proforma: pf.proforma_number };
}

/**
 * Credit note against an invoice. lines: [{line (0-based index) | product | description, qty}], or all_remaining true.
 * Rates, GST and the invoice discount come from the invoice. Credit on a paid invoice becomes an advance.
 */
export async function createCreditNote({ invoice, lines = [], all_remaining = false, reason = "return", date, restock = true, notes = "", dry_run = false }) {
  const inv = await findInvoice(invoice);
  if (inv.status === "cancelled") fail("That invoice is cancelled");
  const prior = await E.CreditNote.filter({ invoice_id: inv.id }, ALL);
  const room = creditableLines(inv, prior);
  const why = oneOf(CREDIT_REASONS, reason, "reason");
  let chosen = [];
  if (all_remaining) chosen = room.filter((l) => l.max_qty > 0).map((l) => ({ ...l, qty: l.max_qty }));
  else {
    for (const [k, want] of lines.entries()) {
      let l = want.line != null ? room[n(want.line)] : null;
      if (!l && (want.product || want.description)) {
        const q = String(want.product || want.description).toLowerCase();
        const hits = room.filter((x) => x.product_id === want.product || String(x.description).toLowerCase().includes(q));
        if (hits.length !== 1) fail(`Line ${k + 1}: ${hits.length ? `"${q}" matches ${hits.length} invoice lines; pass line (0-based) instead` : `"${q}" is not on ${inv.invoice_number}`}`);
        l = hits[0];
      }
      if (!l) fail(`Line ${k + 1}: give line, product or description`);
      const qty = n(want.qty);
      if (qty <= 0) fail(`Line ${k + 1}: qty must be above zero`);
      if (qty > l.max_qty + 1e-9) fail(`Line ${k + 1}: only ${l.max_qty} ${l.unit} of "${l.description}" can still be credited`);
      chosen.push({ ...l, qty });
    }
  }
  if (!chosen.length) fail("Nothing to credit");
  const t = creditNoteTotals(inv, chosen);
  const sp = splitCredit(inv, t.total);
  const moveStock = ["return", "damage"].includes(why) && restock;
  const preview = { invoice: inv.invoice_number, lines: t.items.map((l) => ({ line: l.line, description: l.description, qty: l.qty, rate: l.rate, amount: l.amount })), taxable: t.taxable, cgst: t.cgst, sgst: t.sgst, igst: t.igst, total: t.total, off_invoice: sp.onInvoice, kept_as_advance: sp.overflow, restock: moveStock };
  if (dry_run) return { dry_run: true, ...preview };
  const d = dateOk(date);
  const all = await E.CreditNote.filter({}, ALL);
  const cn = await E.CreditNote.create({
    note_number: nextDocNumber("CN", all.map((c) => c.note_number), new Date(`${d}T12:00:00Z`)), date: d,
    invoice_id: inv.id, invoice_number: inv.invoice_number, invoice_date: inv.invoice_date, party_id: inv.party_id || "", party_name: inv.party_name, party_gstin: inv.party_gstin || "", party_address: inv.party_address || "", place_of_supply: inv.place_of_supply || "",
    reason: why, tax_mode: inv.tax_mode, restock: moveStock,
    items: t.items.map((l) => ({ line: l.line, product_id: l.product_id || "", description: l.description, hsn_code: l.hsn_code || "", qty: n(l.qty), unit: l.unit, rate: n(l.rate), gst_rate: n(l.gst_rate), amount: l.amount })),
    subtotal: t.subtotal, discount: t.discount, taxable_value: t.taxable, cgst: t.cgst, sgst: t.sgst, igst: t.igst, total: t.total, applied_to_invoice: sp.onInvoice, to_advance: sp.overflow, status: "active", notes,
  });
  const credited = r2(n(inv.credited_amount) + sp.onInvoice);
  await E.Invoice.update(inv.id, { credited_amount: credited, status: paymentStatus(inv, n(inv.paid_amount), n(inv.settled_discount), credited) });
  if (sp.overflow >= 0.5) {
    const adv = await E.Advance.create({ party_id: inv.party_id || "", party_name: inv.party_name, amount: sp.overflow, applied_amount: 0, date: d, source: "credit_note", credit_note_id: cn.id, reference: cn.note_number, notes: `Credit on ${inv.invoice_number}, which was already paid`, status: "active" });
    await E.CreditNote.update(cn.id, { advance_id: adv.id });
  }
  const stock = [];
  if (moveStock) {
    for (const l of t.items.filter((x) => x.product_id)) {
      const prod = await E.Product.get(l.product_id);
      await E.Product.update(prod.id, { stock_qty: r2(n(prod.stock_qty) + n(l.qty)) });
      await E.StockMovement.create({ product_id: prod.id, product_name: prod.name, type: "in", quantity: n(l.qty), unit: l.unit, reference: `${cn.note_number} (return on ${inv.invoice_number})`, party_name: inv.party_name, date: d });
      stock.push({ product: prod.name, in: n(l.qty) });
    }
  }
  return { number: cn.note_number, id: cn.id, ...preview, stock_returned: stock };
}

export async function cancelCreditNote({ credit_note }) {
  const cn = await resolve("CreditNote", credit_note, { field: "note_number", label: "credit note" });
  if (cn.status === "cancelled") return { already: true };
  if (cn.advance_id) {
    const adv = await E.Advance.get(cn.advance_id);
    if (n(adv.applied_amount) >= 0.5) fail(`${n(adv.applied_amount)} of the advance from this credit note is already used on another invoice. Remove that payment first.`);
    await E.Advance.update(adv.id, { status: "cancelled" });
  }
  const inv = await E.Invoice.get(cn.invoice_id);
  const credited = Math.max(0, r2(n(inv.credited_amount) - n(cn.applied_to_invoice)));
  await E.Invoice.update(inv.id, { credited_amount: credited, status: inv.status === "cancelled" ? "cancelled" : paymentStatus(inv, n(inv.paid_amount), n(inv.settled_discount), credited) });
  await E.CreditNote.update(cn.id, { status: "cancelled" });
  if (cn.restock) {
    for (const l of (cn.items || []).filter((x) => x.product_id)) {
      const prod = await E.Product.get(l.product_id);
      await E.Product.update(prod.id, { stock_qty: r2(n(prod.stock_qty) - n(l.qty)) });
      await E.StockMovement.create({ product_id: prod.id, product_name: prod.name, type: "out", quantity: n(l.qty), unit: l.unit, reference: `${cn.note_number} cancelled`, party_name: cn.party_name, date: todayISO() });
    }
  }
  return { cancelled: cn.note_number, invoice: invSummary(await E.Invoice.get(inv.id)) };
}

export async function createChallan({ party, invoice, site, items = [], challan_date, purpose = "supply", delivery_address, vehicle_number = "", driver_name = "", driver_phone = "", notes = "" }) {
  const inv = invoice ? await findInvoice(invoice) : null;
  if (inv?.status === "cancelled") fail("That invoice is cancelled");
  const p = await resolve("Party", party || inv?.party_id || fail("Give party or invoice"), { label: "party" });
  const s = site ? await resolve("Site", site, { label: "site" }) : null;
  const goods = items.length ? items.map((l, i) => ({ description: l.description || fail(`Item ${i + 1}: description needed`), qty: n(l.qty) > 0 ? n(l.qty) : fail(`Item ${i + 1}: qty must be above zero`), unit: l.unit || "pcs" })) : (inv?.items || []).map((l) => ({ description: l.description, qty: n(l.qty), unit: l.unit || "pcs" }));
  if (!goods.length) fail("Give items, or an invoice to copy them from");
  const d = dateOk(challan_date, "challan_date");
  const all = await E.DeliveryChallan.filter({}, ALL);
  return E.DeliveryChallan.create({
    challan_number: nextDocNumber("DC", all.map((x) => x.challan_number), new Date(`${d}T12:00:00Z`)), challan_date: d, purpose: oneOf(CHALLAN_PURPOSE, purpose, "purpose"),
    party_id: p.id, party_name: p.name, party_gstin: p.gstin || "", party_address: [p.billing_address, p.city, p.state, p.pincode].filter(Boolean).join(", "),
    delivery_address: delivery_address || (s ? [s.name, s.address, s.city].filter(Boolean).join(", ") : [p.billing_address, p.city].filter(Boolean).join(", ")),
    site_id: s?.id || "", site_name: s?.name || "", invoice_id: inv?.id || "", invoice_number: inv?.invoice_number || "",
    vehicle_number: String(vehicle_number).toUpperCase(), driver_name, driver_phone, items: goods, status: "dispatched", notes,
  });
}

export async function updateChallan({ challan, status, received_by = "", date }) {
  const dc = await resolve("DeliveryChallan", challan, { field: "challan_number", label: "challan" });
  if (dc.status === "cancelled") fail("That challan is cancelled");
  if (!["delivered", "returned", "cancelled"].includes(status)) fail("status must be delivered, returned or cancelled");
  if (status === "returned" && dc.status !== "delivered") fail("Only a delivered challan can be marked returned");
  const d = dateOk(date);
  return E.DeliveryChallan.update(dc.id, clean({ status, received_by: status === "delivered" ? received_by : undefined, delivered_on: status === "delivered" ? d : undefined, returned_on: status === "returned" ? d : undefined }));
}
