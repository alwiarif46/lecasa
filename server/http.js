// Web-standard (Request -> Response) handlers, used by Cloudflare Pages Functions and the dev server.
import { withDb, setTimezone } from "./db.js";
import { handleData } from "./api.js";
import { buildServer, keyOk } from "./mcp.js";
import { razorpayWebhook, payuWebhook } from "./payments.js";

function loadEnv(env = {}) {
  for (const [k, v] of Object.entries(env)) if (typeof v === "string") process.env[k] = v;
  setTimezone(env);
}

// Prefer the Hyperdrive binding on Cloudflare (it handles Supabase's TLS); fall back to DATABASE_URL.
const dbUrl = (env = {}) => env.HYPERDRIVE?.connectionString || process.env.DATABASE_URL;

const json = (status, body) =>
  new Response(body == null ? null : JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

export async function dataRequest(request, env) {
  loadEnv(env);
  if (request.method !== "POST") return json(405, { error: "POST only" });
  let body;
  try {
    body = await request.json();
  } catch {
    return json(400, { error: "Send JSON" });
  }
  const headers = { authorization: request.headers.get("authorization") || "" };
  try {
    const out = await withDb(dbUrl(env), () => handleData(body, headers));
    return json(out.status, out.json);
  } catch (err) {
    if (!err.status) console.error(err);
    return json(err.status || 500, { error: err.status ? err.message : "Server error" });
  }
}

// MCP over Streamable HTTP, stateless: each POST is answered with plain JSON.
class OneShotTransport {
  constructor() {
    this.waiting = new Map();
  }
  async start() {}
  async close() {
    this.onclose?.();
  }
  async send(message) {
    const done = this.waiting.get(message.id);
    if (done) {
      this.waiting.delete(message.id);
      done(message);
    }
  }
  deliver(message) {
    if (message.id === undefined || !message.method) {
      this.onmessage?.(message);
      return null;
    }
    const p = new Promise((resolve) => this.waiting.set(message.id, resolve));
    this.onmessage?.(message);
    return p;
  }
}

export async function mcpRequest(request, env, key) {
  loadEnv(env);
  if (!keyOk(key)) return new Response("Not found", { status: 404 });
  if (request.method !== "POST") return json(405, { jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed" }, id: null });
  let payload;
  try {
    payload = await request.json();
  } catch {
    return json(400, { jsonrpc: "2.0", error: { code: -32700, message: "Parse error" }, id: null });
  }
  const messages = Array.isArray(payload) ? payload : [payload];
  try {
    return await withDb(dbUrl(env), async () => {
      const server = buildServer();
      const transport = new OneShotTransport();
      await server.connect(transport);
      const replies = (await Promise.all(messages.map((m) => transport.deliver(m)))).filter(Boolean);
      await server.close();
      if (!replies.length) return new Response(null, { status: 202 });
      return json(200, Array.isArray(payload) ? replies : replies[0]);
    });
  } catch (err) {
    console.error(err);
    return json(500, { jsonrpc: "2.0", error: { code: -32603, message: err.status ? err.message : "Server error" }, id: null });
  }
}

/** Payment gateway webhooks: /webhooks/razorpay (signed) and /webhooks/payu (re-checked with PayU). */
export async function webhookRequest(request, env, provider) {
  loadEnv(env);
  if (request.method !== "POST") return new Response("POST only", { status: 405 });
  const raw = await request.text();
  try {
    const out = await withDb(dbUrl(env), async () => {
      if (provider === "razorpay") return razorpayWebhook(raw, request.headers.get("x-razorpay-signature") || "");
      if (provider === "payu") {
        let body = {};
        try {
          body = raw.trim().startsWith("{") ? JSON.parse(raw) : Object.fromEntries(new URLSearchParams(raw));
        } catch {
          body = {};
        }
        return payuWebhook(body);
      }
      return { status: 404, body: "unknown" };
    });
    return new Response(out.body, { status: out.status });
  } catch (err) {
    console.error(err);
    return new Response("error", { status: 500 });
  }
}
