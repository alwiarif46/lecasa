// Money in (payment links on invoices) and money out (payouts to staff, contractors, suppliers).
// Payouts never leave without the owner approving each one in the app with their PIN.
import { entities as E } from "./store.js";
import * as G from "./gateways.js";
import { recordPayment, resolve, OpError } from "./ops.js";
import { hashPin } from "../src/lib/auth.js";
import { invoiceBalance } from "../src/lib/invoice.js";
import { todayISO } from "../src/lib/format.js";

const n = (v) => Number(v) || 0;
const fail = (m) => {
  throw new OpError(m);
};
const ALL = { limit: 10000 };
const PROVIDERS = ["razorpay", "payu"];

/* ---------- Bank details are stored encrypted ---------- */

async function bankKey() {
  const secret = process.env.PAYEE_KEY || process.env.LECASA_SECRET;
  if (!secret) fail("Server is missing LECASA_SECRET.");
  const raw = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`lecasa-bank:${secret}`));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function seal(text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await bankKey(), new TextEncoder().encode(text));
  return `${b64(iv)}.${b64(ct)}`;
}
async function open(sealed) {
  const [iv, ct] = String(sealed || "").split(".");
  if (!iv || !ct) fail("Bank details are missing. Edit the payee and enter the account again.");
  try {
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv) }, await bankKey(), unb64(ct)));
  } catch {
    fail("Bank details can't be read (the server key changed). Edit the payee and enter the account again.");
  }
}

export const publicPayee = (p) => {
  if (!p) return p;
  const { account_number_enc, ...rest } = p;
  return rest;
};

/* ---------- Status ---------- */

export function paymentsConfig() {
  return G.config();
}

const pickProvider = (wanted, kind) => {
  const cfg = G.config();
  const ok = PROVIDERS.filter((p) => cfg[p][kind]);
  if (wanted) {
    if (!PROVIDERS.includes(wanted)) fail("provider must be razorpay or payu");
    if (!cfg[wanted][kind]) fail(`${wanted === "payu" ? "PayU" : "Razorpay"} ${kind === "links" ? "payment links" : "payouts"} are not set up on the server.`);
    return wanted;
  }
  if (!ok.length) fail(`No gateway is set up for ${kind === "links" ? "payment links" : "payouts"}. Add Razorpay or PayU keys in Cloudflare.`);
  return ok[0];
};

/* ---------- Payment links (money in) ---------- */

export async function createPaymentLink({ invoice, provider, notify = false }) {
  const inv = await resolve("Invoice", invoice, { field: "invoice_number", label: "invoice" });
  if (inv.status === "cancelled") fail("That invoice is cancelled");
  const balance = invoiceBalance(inv);
  if (balance < 1) fail("Nothing is due on this invoice");
  const prov = pickProvider(provider, "links");
  const open = (await E.PaymentLink.filter({ invoice_id: inv.id, provider: prov }, ALL)).find((l) => ["created", "partially_paid"].includes(l.status) && Math.abs(n(l.amount) - balance) < 0.5);
  if (open) return { ...open, reused: true };
  const party = inv.party_id ? await E.Party.get(inv.party_id).catch(() => null) : null;
  const customer = { name: inv.party_name, email: party?.email || "", phone: party?.phone ? String(party.phone).replace(/\D/g, "").slice(-10) : "" };
  const reference = `${inv.invoice_number}-${Date.now().toString(36).slice(-4)}`;
  const description = `Invoice ${inv.invoice_number} from LeCasa`;
  const made = prov === "razorpay"
    ? await G.rzCreateLink({ amount: balance, reference, description, customer: { ...customer, phone: customer.phone ? `+91${customer.phone}` : "" }, notify })
    : await G.payuCreateLink({ amount: balance, reference, description, customer, notify });
  return E.PaymentLink.create({
    provider: prov, invoice_id: inv.id, invoice_number: inv.invoice_number, party_name: inv.party_name, amount: balance,
    url: made.url, provider_id: made.provider_id, status: made.status || "created", amount_recorded: 0, notified: !!notify,
  });
}

export async function syncLink(link) {
  if (!["created", "partially_paid"].includes(link.status)) return link;
  const s = link.provider === "razorpay" ? await G.rzGetLink(link.provider_id) : await G.payuGetLink(link.provider_id);
  const fresh = n(s.amount_paid) - n(link.amount_recorded);
  let recorded = n(link.amount_recorded);
  const notes = [];
  if (fresh >= 0.5) {
    const inv = await E.Invoice.get(link.invoice_id);
    const balance = invoiceBalance(inv);
    const take = Math.min(fresh, Math.max(0, balance));
    if (take >= 0.5 && inv.status !== "cancelled") {
      await recordPayment({ invoice: inv.id, amount: Math.round(take * 100) / 100, date: todayISO(), mode: link.provider === "razorpay" ? "Razorpay" : "PayU", reference: link.provider_id, notes: "Paid by payment link" });
    }
    if (fresh - take >= 0.5) notes.push(`₹${Math.round((fresh - take) * 100) / 100} more than the invoice balance was received. Refund or adjust it.`);
    recorded += fresh;
  }
  return E.PaymentLink.update(link.id, { status: s.status, amount_recorded: recorded, checked_at: new Date().toISOString(), ...(s.status === "paid" && !link.paid_at ? { paid_at: new Date().toISOString() } : {}), ...(notes.length ? { note: notes.join(" ") } : {}) });
}

export async function syncOpenLinks({ provider, invoice } = {}) {
  const q = {};
  if (provider) q.provider = provider;
  if (invoice) q.invoice_id = (await resolve("Invoice", invoice, { field: "invoice_number", label: "invoice" })).id;
  const links = (await E.PaymentLink.filter(q, ALL)).filter((l) => ["created", "partially_paid"].includes(l.status));
  const out = [];
  for (const l of links) {
    try {
      const s = await syncLink(l);
      out.push({ invoice: s.invoice_number, provider: s.provider, status: s.status, received: s.amount_recorded });
    } catch (err) {
      out.push({ invoice: l.invoice_number, provider: l.provider, error: err.message });
    }
  }
  return { checked: out.length, links: out };
}

export async function listPaymentLinks({ status, invoice } = {}) {
  const q = {};
  if (status) q.status = status;
  if (invoice) q.invoice_id = (await resolve("Invoice", invoice, { field: "invoice_number", label: "invoice" })).id;
  return E.PaymentLink.filter(q, { sort: "-created_date", limit: 500 });
}

export async function cancelPaymentLink({ id }) {
  const l = await E.PaymentLink.get(id);
  if (!["created", "partially_paid"].includes(l.status)) fail(`This link is already ${l.status}`);
  if (l.provider === "razorpay") await G.rzCancelLink(l.provider_id);
  return E.PaymentLink.update(l.id, { status: "cancelled" });
}

/* ---------- Payees ---------- */

const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const VPA = /^[A-Za-z0-9.\-_]{2,256}@[A-Za-z]{2,64}$/;

export async function savePayee(input) {
  const { id, staff, contractor, supplier, account_number, ...f } = input;
  const existing = id ? await E.Payee.get(id) : null;
  const data = {};
  for (const k of ["name", "account_name", "phone", "email", "method", "ifsc", "vpa", "notes"]) if (f[k] !== undefined) data[k] = typeof f[k] === "string" ? f[k].trim() : f[k];
  if (f.active !== undefined) data.active = !!f.active;
  if (staff || contractor || supplier) {
    const [ent, ref, type] = staff ? ["Staff", staff, "staff"] : contractor ? ["Contractor", contractor, "contractor"] : ["Supplier", supplier, "supplier"];
    const hit = await resolve(ent, ref, { label: type });
    Object.assign(data, { ref_type: type, ref_id: hit.id, name: data.name || hit.name, phone: data.phone || hit.phone || "" });
  }
  const method = data.method || existing?.method || (data.vpa ? "upi" : "bank");
  data.method = method;
  if (!["bank", "upi"].includes(method)) fail("method must be bank or upi");
  if (data.ifsc) data.ifsc = data.ifsc.toUpperCase();
  const bankChanged = account_number !== undefined || (data.ifsc && data.ifsc !== existing?.ifsc) || (data.vpa && data.vpa !== existing?.vpa) || (existing && method !== existing.method);
  if (method === "bank") {
    const ifsc = data.ifsc || existing?.ifsc;
    if (!ifsc || !IFSC.test(ifsc)) fail("Give a valid IFSC, like SBIN0001234");
    if (account_number !== undefined) {
      const acc = String(account_number).replace(/\s/g, "");
      if (!/^\d{6,18}$/.test(acc)) fail("Account number should be 6 to 18 digits");
      Object.assign(data, { account_number_enc: await seal(acc), account_last4: acc.slice(-4) });
    } else if (!existing?.account_number_enc) fail("Give the account number");
  } else {
    const vpa = data.vpa || existing?.vpa;
    if (!vpa || !VPA.test(vpa)) fail("Give a valid UPI ID, like name@okhdfcbank");
  }
  if (bankChanged) Object.assign(data, { razorpay_fund_account_id: "", verified: false });
  if (!existing) {
    if (!data.name) fail("Give the payee's name");
    data.ref_type ||= "other";
    data.active = data.active ?? true;
  }
  const saved = existing ? await E.Payee.update(existing.id, data) : await E.Payee.create(data);
  return publicPayee(saved);
}

export async function listPayees({ include_inactive = false } = {}) {
  return (await E.Payee.filter({}, { ...ALL, sort: "name" })).filter((p) => include_inactive || p.active !== false).map(publicPayee);
}

/* ---------- Payouts (money out) ---------- */

const PURPOSES = ["salary", "advance", "contractor", "commission", "vendor", "refund", "other"];
const pub = (p) => p;

export async function requestPayout({ payee, amount, purpose = "other", mode, provider, note = "", month, job, commission, requested_by = "owner" }) {
  const pe = await resolve("Payee", payee, { label: "payee" });
  if (pe.active === false) fail("That payee is switched off");
  const amt = Math.round(n(amount) * 100) / 100;
  if (amt < 1) fail("Amount must be at least ₹1");
  if (!PURPOSES.includes(purpose)) fail(`purpose must be one of ${PURPOSES.join(", ")}`);
  const m = mode || (pe.method === "upi" ? "UPI" : amt > 500000 ? "NEFT" : "IMPS");
  if (!["IMPS", "NEFT", "RTGS", "UPI"].includes(m)) fail("mode must be IMPS, NEFT, RTGS or UPI");
  if (m === "UPI" && pe.method !== "upi") fail("This payee has a bank account, not a UPI ID. Use IMPS or NEFT.");
  if (m !== "UPI" && pe.method === "upi") fail("This payee has a UPI ID. Use mode UPI.");
  const prov = pickProvider(provider, "payouts");
  if (job) {
    const j = await E.ContractorJob.get(job).catch(() => fail("Job not found"));
    if (pe.ref_type !== "contractor" || j.contractor_id !== pe.ref_id) fail("That job is not this contractor's");
  }
  if (commission) {
    const c = await E.Commission.get(commission).catch(() => fail("Commission not found"));
    if (pe.ref_type === "contractor" && c.contractor_id && c.contractor_id !== pe.ref_id) fail("That commission belongs to someone else");
    purpose = "commission";
  }
  return pub(await E.Payout.create({
    payee_id: pe.id, payee_name: pe.name, ref_type: pe.ref_type, ref_id: pe.ref_id || "", amount: amt, purpose, mode: m, provider: prov,
    narration: note.slice(0, 30), note, month: month || "", job_id: job || "", commission_id: commission || "", status: "awaiting_approval", requested_by, requested_at: new Date().toISOString(), ledger_done: "no",
  }));
}

export async function listPayouts({ status, payee } = {}) {
  const q = {};
  if (status) q.status = status;
  if (payee) q.payee_id = (await resolve("Payee", payee, { label: "payee" })).id;
  return (await E.Payout.filter(q, { sort: "-created_date", limit: 500 })).map(pub);
}

export async function cancelPayoutRequest({ id, reason = "" }) {
  const done = await E.Payout.transition(id, "status", "awaiting_approval", { status: "rejected", rejected_reason: reason, rejected_at: new Date().toISOString() });
  if (!done) fail("Only payouts still waiting for approval can be cancelled");
  return pub(done);
}

/** Owner approves with their PIN. This is the only place money leaves. */
export async function approvePayout({ id, pin }, user) {
  if (user?.role !== "owner") fail("Only the owner can approve payouts");
  const me = await E.AppUser.get(user.id);
  if (!pin || me.pin_hash !== (await hashPin(me.phone, String(pin)))) fail("PIN is wrong");
  const p = await E.Payout.get(id);
  if (p.status !== "awaiting_approval") fail(`This payout is already ${p.status.replace(/_/g, " ")}`);
  const cfg = G.config();
  const today = todayISO();
  const sentToday = (await E.Payout.filter({ approved_day: today }, ALL)).filter((x) => !["failed", "rejected", "cancelled"].includes(x.status)).reduce((s, x) => s + n(x.amount), 0);
  if (sentToday + n(p.amount) > cfg.daily_payout_limit) fail(`This would take today's payouts to ₹${sentToday + n(p.amount)}, over the daily limit of ₹${cfg.daily_payout_limit}. Raise PAYOUT_DAILY_LIMIT in Cloudflare if needed.`);
  const claimed = await E.Payout.transition(id, "status", "awaiting_approval", { status: "sending", approved_by: me.name, approved_at: new Date().toISOString(), approved_day: today });
  if (!claimed) fail("This payout was just approved from another screen");
  const payee = await E.Payee.get(p.payee_id);
  try {
    let res;
    if (p.provider === "razorpay") {
      const full = payee.method === "bank" ? { ...payee, account_number: await open(payee.account_number_enc) } : payee;
      const { fundAccountId, saved } = await G.rzEnsureFundAccount(full);
      if (Object.keys(saved).length) await E.Payee.update(payee.id, saved);
      res = await G.rzPayout({ payout: claimed, fundAccountId });
    } else {
      const full = payee.method === "bank" ? { ...payee, account_number: await open(payee.account_number_enc) } : payee;
      res = await G.payuPayout({ payout: claimed, payee: full });
    }
    const after = await E.Payout.update(id, { status: "processing", provider_id: res.provider_id, provider_status: res.provider_status, utr: res.utr || "" });
    return pub(await applyStatus(after, res));
  } catch (err) {
    // The gateway refused, so no money moved. Keep the reason.
    return pub(await E.Payout.update(id, { status: "failed", failure_reason: err.message, failed_at: new Date().toISOString() }));
  }
}

const FINAL = { processed: "processed", failed: "failed", reversed: "reversed", rejected: "failed", cancelled: "failed" };

async function applyStatus(p, { provider_status, utr, reason }) {
  const next = FINAL[provider_status];
  const patch = { provider_status, ...(utr ? { utr } : {}), ...(reason ? { status_note: reason } : {}) };
  if (!next) return E.Payout.update(p.id, patch);
  if (next === "processed") {
    const upd = await E.Payout.update(p.id, { ...patch, status: "processed", processed_at: p.processed_at || new Date().toISOString() });
    await postToLedger(upd);
    return E.Payout.get(p.id);
  }
  return E.Payout.update(p.id, { ...patch, status: next, failure_reason: reason || p.failure_reason || provider_status });
}

/** Once a payout succeeds, add it to the right register so balances stay correct. Runs once. */
async function postToLedger(p) {
  const claim = await E.Payout.transition(p.id, "ledger_done", "no", { ledger_done: "posting" });
  if (!claim) return;
  const date = todayISO();
  const ref = `${p.provider === "razorpay" ? "Razorpay" : "PayU"} ${p.utr || p.provider_id || p.id}`;
  let rec;
  if (p.purpose === "commission" && p.commission_id) {
    const c = await E.Commission.get(p.commission_id).catch(() => null);
    rec = await E.CommissionPayment.create({ commission_id: p.commission_id, contractor_id: c?.contractor_id || "", referrer_name: c?.referrer_name || p.payee_name, invoice_number: c?.invoice_number || "", order_number: c?.order_number || "", amount: n(p.amount), date, mode: "bank", reference: ref, notes: `Payout ${p.id}` });
  } else if (p.ref_type === "staff" && p.ref_id) {
    const s = await E.Staff.get(p.ref_id).catch(() => null);
    rec = await E.StaffPayment.create({ staff_id: p.ref_id, staff_name: s?.name || p.payee_name, amount: n(p.amount), date, type: p.purpose === "advance" ? "advance" : p.purpose === "salary" ? "salary" : "other", mode: "bank", month: p.month || date.slice(0, 7), reference: ref, notes: `Payout ${p.id}` });
  } else if (p.ref_type === "contractor" && p.ref_id) {
    const c = await E.Contractor.get(p.ref_id).catch(() => null);
    const j = p.job_id ? await E.ContractorJob.get(p.job_id).catch(() => null) : null;
    rec = await E.ContractorPayment.create({ contractor_id: p.ref_id, contractor_name: c?.name || p.payee_name, job_id: j?.id || "", site_id: j?.site_id || "", site_name: j?.site_name || "", amount: n(p.amount), date, mode: "bank", type: p.purpose === "advance" ? "advance" : "payment", reference: ref, notes: `Payout ${p.id}` });
  } else {
    const name = p.ref_type === "supplier" ? "Supplier payments" : "Payouts";
    const cats = await E.ExpenseCategory.filter({}, ALL);
    const c = cats.find((x) => x.name === name) || (await E.ExpenseCategory.create({ name, status: "active" }));
    rec = await E.Expense.create({ date, description: p.note || `${p.purpose} to ${p.payee_name}`, category_id: c.id, category_name: c.name, amount: n(p.amount), paid_to: p.payee_name, mode: "bank", reference: ref, notes: `Payout ${p.id}` });
  }
  await E.Payout.update(p.id, { ledger_done: "yes", ledger_record: rec.id });
}

export async function syncPayout(p) {
  if (!["processing", "sending"].includes(p.status) || !p.provider_id) return p;
  const s = p.provider === "razorpay" ? await G.rzGetPayout(p.provider_id) : await G.payuGetPayout(p.provider_id);
  return applyStatus(p, s);
}

export async function syncOpenPayouts() {
  const open = (await E.Payout.filter({}, ALL)).filter((p) => p.status === "processing");
  const out = [];
  for (const p of open) {
    try {
      const s = await syncPayout(p);
      out.push({ id: s.id, payee: s.payee_name, amount: s.amount, status: s.status, utr: s.utr || null });
    } catch (err) {
      out.push({ id: p.id, payee: p.payee_name, error: err.message });
    }
  }
  return { checked: out.length, payouts: out };
}

/* ---------- Webhooks ---------- */

export async function razorpayWebhook(raw, signature) {
  if (!(await G.rzVerify(raw, signature))) return { status: 401, body: "bad signature" };
  const ev = JSON.parse(raw);
  const type = ev.event || "";
  if (type.startsWith("payment_link.")) {
    const id = ev.payload?.payment_link?.entity?.id;
    const [link] = id ? await E.PaymentLink.filter({ provider_id: id }, { limit: 1 }) : [];
    if (link) await syncLink(link);
  } else if (type.startsWith("payout.")) {
    const ent = ev.payload?.payout?.entity || {};
    const [p] = ent.id ? await E.Payout.filter({ provider_id: ent.id }, { limit: 1 }) : [];
    const target = p || (ent.reference_id ? await E.Payout.get(ent.reference_id).catch(() => null) : null);
    if (target && ["processing", "sending"].includes(target.status)) await applyStatus(target, { provider_status: ent.status, utr: ent.utr || "", reason: ent.status_details?.description || "" });
  }
  return { status: 200, body: "ok" };
}

/** PayU webhooks carry no signature, so they only trigger a fresh check with PayU's own API. */
export async function payuWebhook(body) {
  const ref = body?.merchantReferenceId || body?.merchantRefId;
  if (ref) {
    const p = await E.Payout.get(ref).catch(() => null);
    if (p && p.provider === "payu") await syncPayout(p);
  } else {
    await syncOpenLinks({ provider: "payu" });
  }
  return { status: 200, body: "ok" };
}
