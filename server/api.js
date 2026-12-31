// One endpoint for the app: POST /api/data {action, ...}. Bearer token for everything but login/setup/status.
import { entities } from "./store.js";
import * as pay from "./payments.js";
import { OpError } from "./ops.js";
import { GatewayError } from "./gateways.js";
import { canRead, checkWrite, login, needsSetup, publicUser, scopeFor, setupOwner, shape, userFromToken } from "./auth.js";

const METHODS = new Set(["filter", "list", "get", "count", "create", "bulkCreate", "update", "delete"]);
const READS = new Set(["filter", "list", "get", "count"]);
const MONEY_OUT = new Set(["Payee", "Payout", "PaymentLink"]);
const PAY_ACTIONS = {
  pay_config: () => pay.paymentsConfig(),
  pay_link_create: (b) => pay.createPaymentLink({ invoice: b.invoice, provider: b.provider, notify: !!b.notify }),
  pay_link_sync: (b) => pay.syncOpenLinks({ invoice: b.invoice }),
  pay_link_cancel: (b) => pay.cancelPaymentLink({ id: b.id }),
  payee_save: (b) => pay.savePayee(b.payee || {}),
  payout_request: (b, u) => pay.requestPayout({ ...(b.payout || {}), requested_by: u.name }),
  payout_approve: (b, u) => pay.approvePayout({ id: b.id, pin: b.pin }, u),
  payout_cancel: (b) => pay.cancelPayoutRequest({ id: b.id, reason: b.reason }),
  payout_sync: () => pay.syncOpenPayouts(),
};

export async function handleData(body = {}, headers = {}) {
  const action = body.action;
  if (action === "status") return { status: 200, json: { ok: true, needsSetup: await needsSetup() } };
  if (action === "login") return { status: 200, json: await login(body.phone, body.pin) };
  if (action === "setup") return { status: 200, json: await setupOwner(body) };

  const auth = headers.authorization || headers.Authorization || "";
  const user = await userFromToken(auth.replace(/^Bearer\s+/i, ""));
  if (!user) return { status: 401, json: { error: "Please log in again." } };
  if (action === "me") return { status: 200, json: { user: publicUser(user) } };
  if (PAY_ACTIONS[action]) {
    if (user.role !== "owner") return { status: 403, json: { error: "Only the owner can use payments" } };
    try {
      return { status: 200, json: { result: await PAY_ACTIONS[action](body, user) } };
    } catch (err) {
      if (err instanceof OpError || err instanceof GatewayError) return { status: 400, json: { error: err.message } };
      throw err;
    }
  }
  if (action !== "op") return { status: 400, json: { error: "Unknown action" } };

  const { entity, method } = body;
  const args = Array.isArray(body.args) ? body.args : [];
  if (!METHODS.has(method)) return { status: 400, json: { error: "Unknown method" } };
  if (!canRead(user, entity)) return { status: 403, json: { error: "Not allowed for your role" } };
  const scope = await scopeFor(user);
  const api = entities[entity];

  if (READS.has(method)) {
    if (method === "count") {
      if (user.role !== "owner") return { status: 200, json: { result: shape(user, scope, entity, await api.filter(args[0] || {}, { limit: 10000 })).length } };
      return { status: 200, json: { result: await api.count(args[0] || {}) } };
    }
    if (method === "get") {
      const rows = shape(user, scope, entity, [await api.get(args[0])]).map((r) => (entity === "Payee" ? pay.publicPayee(r) : r));
      if (!rows.length) return { status: 404, json: { error: "Not found" } };
      return { status: 200, json: { result: rows[0] } };
    }
    const rows = method === "list" ? await api.list(args[0], args[1]) : await api.filter(args[0] || {}, args[1] || {});
    if (entity === "Payee") return { status: 200, json: { result: rows.map(pay.publicPayee) } };
    return { status: 200, json: { result: shape(user, scope, entity, rows) } };
  }

  if (entity === "AppUser" && user.role !== "owner") return { status: 403, json: { error: "Not allowed" } };
  if (MONEY_OUT.has(entity)) return { status: 403, json: { error: "Payees, payouts and payment links change only through the Payments screen." } };
  if (method === "bulkCreate") {
    for (const r of args[0] || []) await checkWrite(user, scope, entity, "create", [r]);
  } else {
    await checkWrite(user, scope, entity, method, args);
  }
  const stamp = (r) => ({ ...r, created_by_id: user.id });
  let result;
  if (method === "create") result = await api.create(stamp(args[0] || {}));
  else if (method === "bulkCreate") result = await api.bulkCreate((args[0] || []).map(stamp));
  else if (method === "update") result = await api.update(args[0], args[1] || {});
  else result = await api.delete(args[0]);
  if (entity === "AppUser") result = Array.isArray(result) ? result.map(publicUser) : publicUser(result);
  return { status: 200, json: { result } };
}
