// Fake Razorpay and PayU for tests only: node scripts/mock-gateways.mjs (port 9090).
import http from "node:http";

const state = { links: {}, payuLinks: {}, contacts: 0, fas: {}, payouts: {}, idem: {}, payuTransfers: {}, calls: { rzPayout: 0, payuPayout: 0 } };
let seq = 0;
const id = (p) => `${p}_${(++seq).toString().padStart(6, "0")}`;

http
  .createServer(async (req, res) => {
    let raw = "";
    for await (const c of req) raw += c;
    const url = new URL(req.url, "http://x");
    const path = url.pathname;
    const body = (() => {
      try {
        return raw.startsWith("{") || raw.startsWith("[") ? JSON.parse(raw) : Object.fromEntries(new URLSearchParams(raw));
      } catch {
        return {};
      }
    })();
    const send = (status, json) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(json));
    };
    const rzAuthed = req.headers.authorization === `Basic ${Buffer.from("rzp_test_key:rzp_secret").toString("base64")}`;
    const bearer = req.headers.authorization === "Bearer payu-token";

    // Razorpay
    if (path.startsWith("/rz/") && !rzAuthed) return send(401, { error: { description: "Authentication failed" } });
    if (path === "/rz/payment_links" && req.method === "POST") {
      if (!(body.amount >= 100)) return send(400, { error: { description: "amount too low" } });
      const l = { id: id("plink"), short_url: `https://rzp.io/i/${seq}`, status: "created", amount: body.amount, amount_paid: 0, reference_id: body.reference_id };
      state.links[l.id] = l;
      return send(200, l);
    }
    let m;
    if ((m = path.match(/^\/rz\/payment_links\/([^/]+)$/))) return state.links[m[1]] ? send(200, state.links[m[1]]) : send(404, { error: { description: "not found" } });
    if ((m = path.match(/^\/rz\/payment_links\/([^/]+)\/cancel$/))) {
      state.links[m[1]].status = "cancelled";
      return send(200, state.links[m[1]]);
    }
    if (path === "/rz/contacts") return send(200, { id: id("cont"), name: body.name });
    if (path === "/rz/fund_accounts") {
      if (body.account_type === "bank_account" && !/^\d{6,18}$/.test(body.bank_account?.account_number || "")) return send(400, { error: { description: "bad account" } });
      const fa = { id: id("fa"), ...body };
      state.fas[fa.id] = fa;
      return send(200, fa);
    }
    if (path === "/rz/payouts" && req.method === "POST") {
      const key = req.headers["x-payout-idempotency"];
      if (key && state.idem[key]) return send(200, state.payouts[state.idem[key]]);
      if (!state.fas[body.fund_account_id]) return send(400, { error: { description: "fund account not found" } });
      state.calls.rzPayout += 1;
      const p = { id: id("pout"), status: "processing", utr: null, amount: body.amount, reference_id: body.reference_id, mode: body.mode, purpose: body.purpose };
      state.payouts[p.id] = p;
      if (key) state.idem[key] = p.id;
      return send(200, p);
    }
    if ((m = path.match(/^\/rz\/payouts\/([^/]+)$/))) return send(200, state.payouts[m[1]]);

    // PayU
    if (path === "/payu-acc/oauth/token") return body.client_secret ? send(200, { access_token: "payu-token", expires_in: 7199 }) : send(401, { error: "invalid_client" });
    if (path.startsWith("/payu/") || path.startsWith("/payu-po/")) if (!bearer) return send(401, { error: "unauthorized" });
    if (path === "/payu/payment-links" && req.method === "POST") {
      const l = { invoiceNumber: body.invoiceNumber, paymentLink: `https://u.payu.in/PAYUMN/${body.invoiceNumber}`, totalAmount: body.subAmount, totalAmountCollected: 0, active: true };
      state.payuLinks[l.invoiceNumber] = l;
      return send(200, { status: 0, message: "ok", result: l });
    }
    if ((m = path.match(/^\/payu\/payment-links\/([^/]+)$/))) return state.payuLinks[m[1]] ? send(200, { status: 0, result: state.payuLinks[m[1]] }) : send(200, { status: -1, message: "paymentLink not found" });
    if (path === "/payu-po/payout/payment") {
      if (!Array.isArray(body)) return send(200, { status: 1, msg: "array expected" });
      for (const t of body) {
        if (state.payuTransfers[t.merchantRefId]) return send(200, { status: 1, data: [{ merchantRefId: t.merchantRefId, error: "Duplicate merchantRefId", code: [1004] }] });
        state.calls.payuPayout += 1;
        state.payuTransfers[t.merchantRefId] = { ...t, txnStatus: "IN_PROGRESS" };
      }
      return send(200, { status: 0, msg: "Requests are in process", data: [] });
    }
    if (path === "/payu-po/payout/payment/listTransactions") {
      const t = state.payuTransfers[body.merchantRefId];
      return send(200, { status: 0, data: { transactionDetails: t ? [{ merchantRefId: t.merchantRefId, txnStatus: t.txnStatus, bankTransactionRefNo: t.bank || "", txnStatusDescription: t.desc || "" }] : [] } });
    }

    // Test controls
    if (path === "/test/rz/pay-link") {
      const l = state.links[body.id];
      l.amount_paid += body.amount;
      l.status = l.amount_paid >= l.amount ? "paid" : "partially_paid";
      return send(200, l);
    }
    if (path === "/test/payu/pay-link") {
      const l = state.payuLinks[body.invoiceNumber];
      l.totalAmountCollected += body.amount;
      return send(200, l);
    }
    if (path === "/test/rz/payout") {
      Object.assign(state.payouts[body.id], { status: body.status, utr: body.utr || null });
      return send(200, state.payouts[body.id]);
    }
    if (path === "/test/payu/payout") {
      Object.assign(state.payuTransfers[body.merchantRefId], { txnStatus: body.txnStatus, bank: body.bank || "", desc: body.desc || "" });
      return send(200, {});
    }
    if (path === "/test/state") return send(200, state);
    send(404, { error: "no route " + path });
  })
  .listen(9090, () => console.log("mock gateways on 9090"));
