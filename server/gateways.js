// Razorpay and PayU API calls. Only this file talks to the gateways.
// Base URLs can be overridden by env for tests (*_BASE).
const env = (k, d = "") => process.env[k] || d;
const live = (k) => env(k, "test") === "live";

export class GatewayError extends Error {}
const gfail = (msg) => {
  throw new GatewayError(msg);
};

async function http(url, { method = "GET", headers = {}, body, form } = {}) {
  const init = { method, headers: { ...headers } };
  if (form) {
    init.body = new URLSearchParams(form).toString();
    init.headers["Content-Type"] = "application/x-www-form-urlencoded";
  } else if (body !== undefined) {
    init.body = JSON.stringify(body);
    init.headers["Content-Type"] = "application/json";
  }
  let res;
  try {
    res = await fetch(url, init);
  } catch (err) {
    gfail(`Could not reach the payment gateway (${new URL(url).host}).`);
  }
  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text.slice(0, 300) };
  }
  return { status: res.status, ok: res.ok, json };
}

/* ---------- Which gateways are set up ---------- */

export function config() {
  return {
    razorpay: {
      links: !!(env("RAZORPAY_KEY_ID") && env("RAZORPAY_KEY_SECRET")),
      payouts: !!(env("RAZORPAY_KEY_ID") && env("RAZORPAY_KEY_SECRET") && env("RAZORPAYX_ACCOUNT_NUMBER")),
      webhook_secret: !!env("RAZORPAY_WEBHOOK_SECRET"),
      mode: env("RAZORPAY_KEY_ID").startsWith("rzp_live_") ? "live" : "test",
    },
    payu: {
      links: !!(env("PAYU_MERCHANT_ID") && env("PAYU_CLIENT_ID") && env("PAYU_CLIENT_SECRET")),
      payouts: !!(env("PAYU_PAYOUT_MERCHANT_ID") && env("PAYU_PAYOUT_CLIENT_ID") && env("PAYU_PAYOUT_CLIENT_SECRET")),
      mode: live("PAYU_ENV") ? "live" : "test",
    },
    daily_payout_limit: Number(env("PAYOUT_DAILY_LIMIT", "200000")),
  };
}

/* ---------- Razorpay ---------- */

const rzBase = () => env("RAZORPAY_API_BASE", "https://api.razorpay.com/v1");
const rzAuth = () => {
  if (!env("RAZORPAY_KEY_ID") || !env("RAZORPAY_KEY_SECRET")) gfail("Razorpay is not set up. Add RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.");
  return { Authorization: `Basic ${btoa(`${env("RAZORPAY_KEY_ID")}:${env("RAZORPAY_KEY_SECRET")}`)}` };
};
const rzErr = (r) => r.json?.error?.description || r.json?.error?.reason || `Razorpay error ${r.status}`;

export async function rzCreateLink({ amount, reference, description, customer, notify, expire_by }) {
  const body = {
    amount: Math.round(amount * 100), currency: "INR", accept_partial: false, reference_id: reference.slice(0, 40), description: description.slice(0, 2048),
    customer: Object.fromEntries(Object.entries({ name: customer.name, email: customer.email, contact: customer.phone }).filter(([, v]) => v)),
    notify: { sms: !!(notify && customer.phone), email: !!(notify && customer.email) }, reminder_enable: !!notify, notes: { invoice: reference },
  };
  if (expire_by) body.expire_by = expire_by;
  const r = await http(`${rzBase()}/payment_links`, { method: "POST", headers: rzAuth(), body });
  if (!r.ok) gfail(rzErr(r));
  return { provider_id: r.json.id, url: r.json.short_url, status: r.json.status };
}

export async function rzGetLink(id) {
  const r = await http(`${rzBase()}/payment_links/${encodeURIComponent(id)}`, { headers: rzAuth() });
  if (!r.ok) gfail(rzErr(r));
  return { status: r.json.status, amount_paid: (Number(r.json.amount_paid) || 0) / 100, payments: (r.json.payments || []).map((p) => p.payment_id).filter(Boolean) };
}

export async function rzCancelLink(id) {
  const r = await http(`${rzBase()}/payment_links/${encodeURIComponent(id)}/cancel`, { method: "POST", headers: rzAuth(), body: {} });
  if (!r.ok) gfail(rzErr(r));
  return r.json.status;
}

export async function rzEnsureFundAccount(payee) {
  const out = {};
  let contactId = payee.razorpay_contact_id;
  if (!contactId) {
    const r = await http(`${rzBase()}/contacts`, {
      method: "POST", headers: rzAuth(),
      body: { name: payee.name, email: payee.email || undefined, contact: payee.phone || undefined, type: payee.ref_type === "staff" ? "employee" : "vendor", reference_id: String(payee.id).slice(0, 40) },
    });
    if (!r.ok) gfail(rzErr(r));
    contactId = r.json.id;
    out.razorpay_contact_id = contactId;
  }
  let faId = payee.razorpay_fund_account_id;
  if (!faId) {
    const body = payee.method === "upi"
      ? { contact_id: contactId, account_type: "vpa", vpa: { address: payee.vpa } }
      : { contact_id: contactId, account_type: "bank_account", bank_account: { name: payee.account_name || payee.name, ifsc: payee.ifsc, account_number: payee.account_number } };
    const r = await http(`${rzBase()}/fund_accounts`, { method: "POST", headers: rzAuth(), body });
    if (!r.ok) gfail(rzErr(r));
    faId = r.json.id;
    out.razorpay_fund_account_id = faId;
  }
  return { fundAccountId: faId, saved: out };
}

const RZ_PURPOSE = { salary: "salary", advance: "salary", vendor: "vendor bill", contractor: "vendor bill", commission: "payout", refund: "refund", other: "payout" };
export async function rzPayout({ payout, fundAccountId }) {
  if (!env("RAZORPAYX_ACCOUNT_NUMBER")) gfail("RazorpayX payouts need RAZORPAYX_ACCOUNT_NUMBER.");
  const r = await http(`${rzBase()}/payouts`, {
    method: "POST",
    headers: { ...rzAuth(), "X-Payout-Idempotency": payout.id },
    body: {
      account_number: env("RAZORPAYX_ACCOUNT_NUMBER"), fund_account_id: fundAccountId, amount: Math.round(payout.amount * 100), currency: "INR",
      mode: payout.mode, purpose: RZ_PURPOSE[payout.purpose] || "payout", queue_if_low_balance: true, reference_id: payout.id,
      narration: String(payout.narration || "LeCasa").replace(/[^A-Za-z0-9 ]/g, "").slice(0, 30) || "LeCasa", notes: { payee: payout.payee_name, purpose: payout.purpose },
    },
  });
  if (!r.ok) gfail(rzErr(r));
  return { provider_id: r.json.id, provider_status: r.json.status, utr: r.json.utr || "" };
}

export async function rzGetPayout(id) {
  const r = await http(`${rzBase()}/payouts/${encodeURIComponent(id)}`, { headers: rzAuth() });
  if (!r.ok) gfail(rzErr(r));
  return { provider_status: r.json.status, utr: r.json.utr || "", reason: r.json.status_details?.description || "" };
}

/** Razorpay signs webhooks with HMAC-SHA256 of the raw body, hex, in X-Razorpay-Signature. */
export async function rzVerify(rawBody, signature) {
  const secret = env("RAZORPAY_WEBHOOK_SECRET");
  if (!secret || !signature) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody));
  const hex = Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("");
  if (hex.length !== signature.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ signature.charCodeAt(i);
  return diff === 0;
}

/* ---------- PayU ---------- */

const payuAccounts = () => env("PAYU_ACCOUNTS_BASE", live("PAYU_ENV") ? "https://accounts.payu.in" : "https://uat-accounts.payu.in");
const payuOneApi = () => env("PAYU_ONEAPI_BASE", live("PAYU_ENV") ? "https://oneapi.payu.in" : "https://uatoneapi.payu.in");
const payuPayoutBase = () => env("PAYU_PAYOUT_BASE", live("PAYU_ENV") ? "https://payout.payumoney.com" : "https://uatoneapi.payu.in");

const tokens = new Map();
async function payuToken(kind) {
  const [id, secret, scope] = kind === "payout"
    ? [env("PAYU_PAYOUT_CLIENT_ID"), env("PAYU_PAYOUT_CLIENT_SECRET"), "create_payout_transactions"]
    : [env("PAYU_CLIENT_ID"), env("PAYU_CLIENT_SECRET"), "create_payment_links read_payment_links update_payment_links"];
  if (!id || !secret) gfail(kind === "payout" ? "PayU payouts are not set up." : "PayU payment links are not set up.");
  const cached = tokens.get(kind);
  if (cached && cached.until > Date.now()) return cached.token;
  const r = await http(`${payuAccounts()}/oauth/token`, { method: "POST", form: { grant_type: "client_credentials", client_id: id, client_secret: secret, scope } });
  if (!r.ok || !r.json.access_token) gfail(`PayU login failed: ${r.json.error_description || r.json.error || r.status}`);
  tokens.set(kind, { token: r.json.access_token, until: Date.now() + Math.max(60, (Number(r.json.expires_in) || 3600) - 120) * 1000 });
  return r.json.access_token;
}
const payuOk = (r) => r.ok && (r.json.status === 0 || r.json.status === "0");
const payuErr = (r) => r.json.message || r.json.msg || r.json.error || `PayU error ${r.status}`;

export async function payuCreateLink({ amount, reference, description, customer, notify }) {
  const token = await payuToken("links");
  const invoiceNumber = reference.replace(/[^A-Za-z0-9]/g, "").slice(0, 25);
  const r = await http(`${payuOneApi()}/payment-links`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, merchantId: env("PAYU_MERCHANT_ID") },
    body: {
      subAmount: Math.round(amount * 100) / 100, description: description.slice(0, 255), invoiceNumber, source: "API", isPartialPaymentAllowed: false,
      viaEmail: !!(notify && customer.email), viaSms: !!(notify && customer.phone),
      customer: Object.fromEntries(Object.entries({ name: customer.name, email: customer.email, phone: customer.phone ? String(customer.phone).replace(/\D/g, "").slice(-10) : "" }).filter(([, v]) => v)),
    },
  });
  if (!payuOk(r)) gfail(payuErr(r));
  return { provider_id: r.json.result.invoiceNumber || invoiceNumber, url: r.json.result.paymentLink, status: "created" };
}

export async function payuGetLink(invoiceNumber) {
  const token = await payuToken("links");
  const r = await http(`${payuOneApi()}/payment-links/${encodeURIComponent(invoiceNumber)}`, { headers: { Authorization: `Bearer ${token}`, merchantId: env("PAYU_MERCHANT_ID") } });
  if (!payuOk(r)) gfail(payuErr(r));
  const res = r.json.result || {};
  const paid = Number(res.totalAmountCollected) || 0;
  return { status: res.active === false ? "expired" : paid >= (Number(res.totalAmount) || 0) - 0.5 && paid > 0 ? "paid" : paid > 0 ? "partially_paid" : "created", amount_paid: paid };
}

const PAYU_MODE = { IMPS: "IMPS", NEFT: "NEFT", RTGS: "RTGS", UPI: "UPI" };
export async function payuPayout({ payout, payee }) {
  const token = await payuToken("payout");
  const item = {
    beneficiaryName: payee.account_name || payee.name, beneficiaryEmail: payee.email || "", beneficiaryMobile: payee.phone || "",
    purpose: payout.purpose, amount: Math.round(payout.amount * 100) / 100, batchId: payout.id, merchantRefId: payout.id, paymentType: PAYU_MODE[payout.mode] || "IMPS", retry: false,
  };
  if (payee.method === "upi") item.vpa = payee.vpa;
  else Object.assign(item, { beneficiaryAccountNumber: payee.account_number, beneficiaryIfscCode: payee.ifsc });
  const r = await http(`${payuPayoutBase()}/payout/payment`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, payoutMerchantId: env("PAYU_PAYOUT_MERCHANT_ID"), pid: env("PAYU_PAYOUT_MERCHANT_ID") }, body: [item],
  });
  if (!payuOk(r)) gfail(r.json.data?.[0]?.error || payuErr(r));
  return { provider_id: payout.id, provider_status: "processing", utr: "" };
}

export async function payuGetPayout(merchantRefId) {
  const token = await payuToken("payout");
  const r = await http(`${payuPayoutBase()}/payout/payment/listTransactions`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, payoutMerchantId: env("PAYU_PAYOUT_MERCHANT_ID") }, form: { merchantRefId, page: "1", pageSize: "10" },
  });
  if (!payuOk(r)) gfail(payuErr(r));
  const t = (r.json.data?.transactionDetails || []).find((x) => x.merchantRefId === merchantRefId);
  if (!t) return { provider_status: "processing", utr: "", reason: "" };
  const map = { SUCCESS: "processed", FAILED: "failed", REVERSED: "reversed" };
  return { provider_status: map[t.txnStatus] || "processing", utr: t.bankTransactionRefNo || "", reason: t.txnStatusDescription || t.msg || "" };
}
