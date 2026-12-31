// Phone + PIN logins and role rules. Local mode keeps users in the browser store;
// the Supabase move later replaces login() and the session, not these rules.
export const ROLES = [
  { value: "owner", label: "Owner", hint: "Everything, including money and users" },
  { value: "supervisor", label: "Supervisor", hint: "Own sites: team, issues, pending, check-ins, contractor work logs. No money, no other sites." },
  { value: "staff", label: "Field staff", hint: "Check in, report on own sites, own history" },
  { value: "contractor", label: "Contractor", hint: "Check in, report on own sites, own work and payments" },
];
export const roleLabel = (v) => ROLES.find((r) => r.value === v)?.label || v;

const FIELD = ["/checkin", "/report", "/my"];
const ACCESS = {
  supervisor: [...FIELD, "/sites", "/tracking"],
  staff: FIELD,
  contractor: FIELD,
};

export const homeFor = (role) => (role === "owner" ? "/" : "/checkin");

export function canAccess(role, pathname) {
  if (role === "owner") return true;
  const allowed = ACCESS[role] || [];
  return allowed.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export const normalizePhone = (v) => String(v || "").replace(/\D/g, "").slice(-10);
export const validPin = (v) => /^\d{4}$/.test(String(v || ""));

export async function hashPin(phone, pin) {
  const text = `lecasa:${normalizePhone(phone)}:${pin}`;
  if (globalThis.crypto?.subtle) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
  }
  // Plain-http fallback (no Web Crypto). Not strong; Supabase replaces this.
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return `fnv${(h >>> 0).toString(16)}`;
}

/** The person a login acts as: staff or contractor record. Owners have none. */
export function identityOf(user) {
  if (!user) return null;
  if (user.contractor_id) return { type: "contractor", id: user.contractor_id, name: user.name };
  if (user.staff_id) return { type: "staff", id: user.staff_id, name: user.name };
  return null;
}

/** Site ids a non-owner may see: active staff assignments or active contractor jobs. */
export function scopeSiteIds(user, assignments = [], jobs = []) {
  const me = identityOf(user);
  if (!me) return new Set();
  if (me.type === "contractor") return new Set(jobs.filter((j) => j.contractor_id === me.id && j.status !== "done").map((j) => j.site_id));
  return new Set(assignments.filter((a) => a.active && a.staff_id === me.id).map((a) => a.site_id));
}

// Lock a phone for 5 minutes after 5 wrong PINs.
const LOCK_KEY = "lecasa-pin-fails";
const readFails = () => {
  try {
    return JSON.parse(localStorage.getItem(LOCK_KEY) || "{}");
  } catch {
    return {};
  }
};
const writeFails = (v) => {
  try {
    localStorage.setItem(LOCK_KEY, JSON.stringify(v));
  } catch {
    /* ignore */
  }
};
export function lockedFor(phone) {
  const f = readFails()[normalizePhone(phone)];
  return f && f.until > Date.now() ? Math.ceil((f.until - Date.now()) / 60000) : 0;
}
export function noteFail(phone) {
  const all = readFails();
  const k = normalizePhone(phone);
  const n = (all[k]?.n || 0) + 1;
  all[k] = n >= 5 ? { n: 0, until: Date.now() + 5 * 60000 } : { n, until: 0 };
  writeFails(all);
}
export function clearFails(phone) {
  const all = readFails();
  delete all[normalizePhone(phone)];
  writeFails(all);
}
