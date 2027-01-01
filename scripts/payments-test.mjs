// End-to-end payments test against scripts/mock-gateways.mjs.
// node scripts/payments-test.mjs http://localhost:8787 <mcp key> <webhook secret>
import { createHmac } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const [base, key, whSecret] = process.argv.slice(2);
const MOCK = "http://localhost:9090";
let failures = 0;
const check = (ok, label, extra = "") => {
  if (!ok) failures += 1;
  console.log(`${ok ? "ok  " : "FAIL"} ${label}${extra ? `: ${extra}` : ""}`);
};
const client = new Client({ name: "pay-test", version: "1" });
await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp/${key}`)));
const tool = async (name, args = {}) => {
  const r = await client.callTool({ name, arguments: args });
  const text = r.content?.[0]?.text || "";
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { error: r.isError ? text : null, data };
};
const api = async (body, token) => {
  const r = await fetch(`${base}/api/data`, { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  return { status: r.status, json: await r.json().catch(() => ({})) };
};
const mock = (path, body = {}) => fetch(`${MOCK}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());
const rzHook = async (event) => {
  const raw = JSON.stringify(event);
  const sig = createHmac("sha256", whSecret).update(raw).digest("hex");
  return fetch(`${base}/webhooks/razorpay`, { method: "POST", headers: { "content-type": "application/json", "x-razorpay-signature": sig }, body: raw }).then((r) => r.status);
};

// Setup
await tool("save_login", { name: "Owner", phone: "9000000001", role: "owner", pin: "4321" });
await tool("save_party", { name: "Greenfield Builders", phone: "9419055502", email: "accounts@greenfield.test", state: "Jammu and Kashmir" });
await tool("save_staff", { name: "Sanjay Kumar", monthly_salary: 16000 });
await tool("save_contractor", { name: "Rafiq Dar", default_basis: "sqft", default_rate: 18 });
await tool("save_supplier", { name: "ClearView Glass" });
await tool("save_site", { name: "Greenfield Towers", party: "Greenfield" });
const job = await tool("hire_contractor", { contractor: "Rafiq", site: "Greenfield Towers", planned_qty: 1000 });
const inv = (await tool("create_invoice", { party: "Greenfield", items: [{ description: "Sliding windows", qty: 2, rate: 10000, gst_rate: 18 }] })).data.invoice;
const gw = (await tool("payment_gateways")).data;
check(gw.razorpay.links && gw.razorpay.payouts && gw.payu.links && gw.payu.payouts, "both gateways detected", JSON.stringify({ rz: gw.razorpay.mode, payu: gw.payu.mode, limit: gw.daily_payout_limit }));

// Money in: Razorpay link, partial then full, via signed webhook
const link = (await tool("create_payment_link", { invoice: inv.number, provider: "razorpay", notify: true })).data;
check(link.url?.startsWith("https://rzp.io/") && link.amount === 23600, "razorpay link created", `${link.url} ₹${link.amount}`);
const again = (await tool("create_payment_link", { invoice: inv.number, provider: "razorpay" })).data;
check(again.reused && again.id === link.id, "same open link reused, not duplicated");
await mock("/test/rz/pay-link", { id: link.provider_id, amount: 1000000 });
check((await rzHook({ event: "payment_link.partially_paid", payload: { payment_link: { entity: { id: link.provider_id } } } })) === 200, "signed webhook accepted");
let invNow = (await tool("get_invoice", { invoice: inv.number })).data;
check(invNow.paid_amount === 10000 && invNow.status === "partial", "partial payment recorded on invoice", `paid ${invNow.paid_amount}`);
const bad = await fetch(`${base}/webhooks/razorpay`, { method: "POST", headers: { "x-razorpay-signature": "deadbeef" }, body: JSON.stringify({ event: "payment_link.paid", payload: { payment_link: { entity: { id: link.provider_id } } } }) });
check(bad.status === 401, "forged webhook rejected", String(bad.status));
await rzHook({ event: "payment_link.partially_paid", payload: { payment_link: { entity: { id: link.provider_id } } } });
invNow = (await tool("get_invoice", { invoice: inv.number })).data;
check(invNow.paid_amount === 10000, "repeat webhook does not double count", `paid ${invNow.paid_amount}`);
await mock("/test/rz/pay-link", { id: link.provider_id, amount: 1360000 });
await rzHook({ event: "payment_link.paid", payload: { payment_link: { entity: { id: link.provider_id } } } });
invNow = (await tool("get_invoice", { invoice: inv.number })).data;
check(invNow.status === "paid" && invNow.payments.length === 2, "invoice fully paid by link", `${invNow.status}, ${invNow.payments.map((p) => `${p.mode} ${p.amount}`).join(" + ")}`);

// Money in: PayU link via check
const inv2 = (await tool("create_invoice", { party: "Greenfield", items: [{ description: "Glass", qty: 100, rate: 95, gst_rate: 18 }] })).data.invoice;
const plink = (await tool("create_payment_link", { invoice: inv2.number, provider: "payu" })).data;
check(plink.url?.includes("payu.in") && plink.amount === inv2.total, "payu link created", plink.url);
await mock("/test/payu/pay-link", { invoiceNumber: plink.provider_id, amount: inv2.total });
const pw = await fetch(`${base}/webhooks/payu`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "status=success&txnid=abc" });
check(pw.status === 200, "payu webhook triggers a check");
invNow = (await tool("get_invoice", { invoice: inv2.number })).data;
check(invNow.status === "paid", "payu payment recorded after re-check with PayU", invNow.status);

// Payees
const bankPayee = (await tool("save_payee", { staff: "Sanjay", account_number: "123456789012", ifsc: "sbin0001234", account_name: "SANJAY KUMAR" })).data;
check(bankPayee.account_last4 === "9012" && !("account_number_enc" in bankPayee) && !("account_number" in bankPayee), "bank payee saved, number hidden", JSON.stringify({ last4: bankPayee.account_last4, ifsc: bankPayee.ifsc }));
check(!!(await tool("save_payee", { name: "Bad", account_number: "12", ifsc: "SBIN0001234" })).error, "bad account number refused");
check(!!(await tool("save_payee", { name: "Bad", account_number: "123456789", ifsc: "XYZ" })).error, "bad IFSC refused");
const upiPayee = (await tool("save_payee", { contractor: "Rafiq", method: "upi", vpa: "rafiq@okaxis" })).data;
const supPayee = (await tool("save_payee", { supplier: "ClearView", account_number: "5566778899", ifsc: "HDFC0000123" })).data;
const found = (await tool("find_records", { entity: "Payee" })).data.rows;
check(found.every((p) => !p.account_number_enc), "find_records never shows encrypted numbers");
check(!!(await tool("update_record", { entity: "Payout", id: "x", changes: { status: "processed" } })).error, "generic edit of payouts blocked");

// Money out
const req1 = (await tool("request_payout", { payee: bankPayee.id, amount: 15000, purpose: "salary", month: "2026-12", provider: "razorpay" })).data;
check(req1.status === "awaiting_approval" && req1.mode === "IMPS" && req1.requested_by === "Claude", "salary payout waits for approval", `${req1.mode}`);
const toolNames = (await client.listTools()).tools.map((t) => t.name);
check(!toolNames.some((t) => /approve/.test(t)), "no approve tool exposed to Claude", `${toolNames.length} tools`);
const login = await api({ action: "login", phone: "9000000001", pin: "4321" });
const T = login.json.token;
const wrong = await api({ action: "payout_approve", id: req1.id, pin: "0000" }, T);
check(wrong.status === 400 && /PIN/.test(wrong.json.error), "wrong PIN refuses approval", wrong.json.error);
const [a1, a2] = await Promise.all([api({ action: "payout_approve", id: req1.id, pin: "4321" }, T), api({ action: "payout_approve", id: req1.id, pin: "4321" }, T)]);
const st = await (await fetch(`${MOCK}/test/state`)).json();
check(st.calls.rzPayout === 1 && [a1.status, a2.status].sort().join() === "200,400", "two approvals at once send money only once", `gateway payouts: ${st.calls.rzPayout}`);
const sent = (a1.status === 200 ? a1 : a2).json.result;
check(sent.status === "processing" && sent.provider_id?.startsWith("pout_"), "payout sent to RazorpayX", sent.provider_id);
await mock("/test/rz/payout", { id: sent.provider_id, status: "processed", utr: "UTR998877" });
await rzHook({ event: "payout.processed", payload: { payout: { entity: { id: sent.provider_id, status: "processed", utr: "UTR998877", reference_id: sent.id } } } });
const after = (await tool("list_payouts", {})).data.find((p) => p.id === req1.id);
check(after.status === "processed" && after.utr === "UTR998877" && after.ledger_done === "yes", "processed by webhook, UTR saved", after.utr);
await rzHook({ event: "payout.processed", payload: { payout: { entity: { id: sent.provider_id, status: "processed", utr: "UTR998877" } } } });
const ledger = (await tool("staff_ledger", { staff: "Sanjay" })).data;
const sp = ledger.recent_payments.filter((p) => p.amount === 15000);
check(sp.length === 1 && sp[0].mode === "bank", "salary entered once in staff ledger", JSON.stringify(sp));

const req2 = (await tool("request_payout", { payee: upiPayee.id, amount: 4000, purpose: "contractor", job: job.data.job_id, provider: "payu" })).data;
check(req2.mode === "UPI", "contractor payout uses UPI");
const ap2 = await api({ action: "payout_approve", id: req2.id, pin: "4321" }, T);
check(ap2.status === 200 && ap2.json.result.status === "processing", "payout sent through PayU", ap2.json.result.status);
await mock("/test/payu/payout", { merchantRefId: req2.id, txnStatus: "SUCCESS", bank: "BANKREF55" });
await fetch(`${base}/webhooks/payu`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ event: "TRANSFER_SUCCESS", merchantReferenceId: req2.id }) });
const bal = (await tool("contractor_balances", { contractor: "Rafiq" })).data[0];
check(bal.paid === 4000, "PayU success re-checked and contractor payment recorded", `paid ${bal.paid}`);

const req3 = (await tool("request_payout", { payee: supPayee.id, amount: 190000, purpose: "vendor", provider: "razorpay" })).data;
const ap3 = await api({ action: "payout_approve", id: req3.id, pin: "4321" }, T);
check(ap3.status === 400 && /daily limit/.test(ap3.json.error), "daily limit stops a large payout", ap3.json.error.slice(0, 80));
const c3 = (await tool("cancel_payout_request", { id: req3.id, reason: "split it" })).data;
check(c3.status === "rejected", "request cancelled");
const req4 = (await tool("request_payout", { payee: supPayee.id, amount: 5000, purpose: "vendor", provider: "razorpay" })).data;
const ap4 = await api({ action: "payout_approve", id: req4.id, pin: "4321" }, T);
await mock("/test/rz/payout", { id: ap4.json.result.provider_id, status: "failed" });
const chk = (await tool("check_payouts")).data;
check(chk.payouts.some((p) => p.id === req4.id && p.status === "failed"), "failed payout found by check, nothing entered", JSON.stringify(chk.payouts));
const exp = (await tool("find_records", { entity: "Expense", where: { paid_to: "ClearView Glass" } })).data;
check(exp.count === 0, "no expense for the failed payout");

// Commission paid by bank
const cord = (await tool("save_order", { party: "Greenfield", ordered_by_name: "Asif Lone", description: "Club doors", commission_to: "Rafiq", commission_basis: "fixed", commission_rate: 2000, commission_due_on: "invoice" })).data;
await tool("create_invoice", { order: cord.order_number, items: [{ description: "Door", qty: 1, rate: 20000, gst_rate: 18 }] });
const cm = (await tool("list_commissions", { referrer: "Rafiq", due_only: true })).data.commissions[0];
const cReq = (await tool("request_payout", { payee: upiPayee.id, amount: 2000, commission: cm.id, provider: "payu" })).data;
check(cReq.purpose === "commission", "commission payout prepared", cReq.purpose);
await api({ action: "payout_approve", id: cReq.id, pin: "4321" }, T);
await mock("/test/payu/payout", { merchantRefId: cReq.id, txnStatus: "SUCCESS", bank: "BANKREF77" });
await tool("check_payouts");
const cAfter = (await tool("list_commissions", { referrer: "Rafiq" })).data.commissions.find((x) => x.id === cm.id);
check(cAfter.paid === 2000 && cAfter.state === "paid", "commission marked paid after the bank confirms", `${cAfter.paid} ${cAfter.state}`);

// Staff cannot touch payments
await tool("save_staff", { name: "Bilal Ahmad", monthly_salary: 18000 });
await tool("save_login", { phone: "9000000002", role: "staff", staff: "Bilal", pin: "1111" });
const sl = await api({ action: "login", phone: "9000000002", pin: "1111" });
const denied = await api({ action: "payout_request", payout: { payee: bankPayee.id, amount: 1 } }, sl.json.token);
const read = await api({ action: "op", entity: "Payee", method: "filter", args: [{}] }, sl.json.token);
check(denied.status === 403 && read.status === 403, "staff can't request payouts or read payees", `${denied.status}/${read.status}`);
const ownerRead = await api({ action: "op", entity: "Payee", method: "filter", args: [{}] }, T);
check(ownerRead.json.result.every((p) => !p.account_number_enc), "owner app never receives account numbers");

console.log(failures ? `\n${failures} FAILED` : "\nALL PAYMENT CHECKS PASSED");
await client.close();
process.exit(failures ? 1 : 0);
