// Shared backend (hosted mode): every entity call goes to /api/data with the login token.
export const IS_REMOTE = import.meta.env.VITE_BACKEND === "api";
const TOKEN = "lecasa-token";

export const token = {
  get() {
    try {
      return localStorage.getItem(TOKEN);
    } catch {
      return null;
    }
  },
  set(v) {
    try {
      if (v) localStorage.setItem(TOKEN, v);
      else localStorage.removeItem(TOKEN);
    } catch {
      /* private mode */
    }
  },
};

export async function call(body) {
  const headers = { "Content-Type": "application/json" };
  const t = token.get();
  if (t) headers.Authorization = `Bearer ${t}`;
  let res;
  try {
    res = await fetch("./api/data", { method: "POST", headers, body: JSON.stringify(body) });
  } catch {
    throw Object.assign(new Error("No internet connection. Try again."), { code: "offline" });
  }
  const json = await res.json().catch(() => ({}));
  if (res.status === 401 && body.action === "op") {
    token.set(null);
    window.dispatchEvent(new Event("lecasa-logged-out"));
  }
  if (!res.ok) throw Object.assign(new Error(json.error || `Request failed (${res.status})`), { status: res.status });
  return json;
}

const METHODS = ["filter", "list", "get", "count", "create", "bulkCreate", "update", "delete"];
function entity(name) {
  return Object.fromEntries(METHODS.map((m) => [m, async (...args) => (await call({ action: "op", entity: name, method: m, args })).result]));
}

const cache = {};
export const remoteClient = {
  entities: new Proxy({}, { get: (_, name) => (cache[name] ??= entity(String(name))) }),
  resetData() {
    throw new Error("Shared data cannot be reset from the app.");
  },
};

/** Owner payment actions (links, payees, payouts). Live site only. */
export async function pay(action, body = {}) {
  return (await call({ action, ...body })).result;
}
