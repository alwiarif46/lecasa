// PIN login, signed session tokens, and what each role may read or change.
import { createHmac, timingSafeEqual } from "node:crypto";
import { entities } from "./store.js";
import { hashPin, normalizePhone, validPin, scopeSiteIds } from "../src/lib/auth.js";

const DAY = 86400000;
const SECRET = () => {
  const s = process.env.LECASA_SECRET;
  if (!s || s.length < 16) throw Object.assign(new Error("Server is missing LECASA_SECRET (16+ characters)."), { status: 500 });
  return s;
};
const b64 = (s) => Buffer.from(s).toString("base64url");
const sign = (body) => createHmac("sha256", SECRET()).update(body).digest("base64url");

export function makeToken(user, days = 30) {
  const body = b64(JSON.stringify({ uid: user.id, exp: Date.now() + days * DAY }));
  return `${body}.${sign(body)}`;
}

export async function userFromToken(token) {
  if (!token || !token.includes(".")) return null;
  const [body, sig] = token.split(".");
  const want = sign(body);
  if (sig.length !== want.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  let payload;
  try {
    payload = JSON.parse(Buffer.from(body, "base64url").toString());
  } catch {
    return null;
  }
  if (!payload.uid || payload.exp < Date.now()) return null;
  try {
    const u = await entities.AppUser.get(payload.uid);
    return u.active === false ? null : u;
  } catch {
    return null;
  }
}

// 5 wrong PINs per number lock it for 5 minutes (per server instance).
const fails = new Map();
export async function login(phone, pin) {
  const p = normalizePhone(phone);
  const f = fails.get(p);
  if (f?.until > Date.now()) throw Object.assign(new Error(`Too many wrong PINs. Try again in ${Math.ceil((f.until - Date.now()) / 60000)} minutes.`), { status: 429 });
  const [u] = await entities.AppUser.filter({ phone: p }, { limit: 1 });
  const hash = await hashPin(p, String(pin || ""));
  let ok = !!u && u.active !== false && u.pin_hash === hash;
  if (!ok && u && !u.pin_hash && u.pin_seed && u.pin_seed === pin && u.active !== false) {
    await entities.AppUser.update(u.id, { pin_hash: hash, pin_seed: "" });
    ok = true;
  }
  if (!ok) {
    const n = (f?.n || 0) + 1;
    fails.set(p, n >= 5 ? { n: 0, until: Date.now() + 5 * 60000 } : { n, until: 0 });
    throw Object.assign(new Error(u && u.active === false ? "This login has been switched off. Ask the owner." : "Phone number or PIN is wrong."), { status: 401 });
  }
  fails.delete(p);
  const user = await entities.AppUser.update(u.id, { last_login: new Date().toISOString() });
  return { token: makeToken(user), user: publicUser(user) };
}

export async function needsSetup() {
  return (await entities.AppUser.count({ role: "owner" })) === 0;
}

/** First run only: create the owner login. */
export async function setupOwner({ name, phone, pin }) {
  if (!(await needsSetup())) throw Object.assign(new Error("An owner already exists. Log in instead."), { status: 409 });
  const p = normalizePhone(phone);
  if (!String(name || "").trim()) throw Object.assign(new Error("Enter your name"), { status: 400 });
  if (p.length !== 10) throw Object.assign(new Error("Enter a 10-digit mobile number"), { status: 400 });
  if (!validPin(pin)) throw Object.assign(new Error("PIN must be 4 digits"), { status: 400 });
  const user = await entities.AppUser.create({ name: name.trim(), phone: p, role: "owner", active: true, pin_hash: await hashPin(p, pin) });
  return { token: makeToken(user), user: publicUser(user) };
}

export const publicUser = (u) => {
  if (!u) return u;
  const { pin_hash: _h, pin_seed: _s, ...rest } = u;
  return { ...rest, pin_set: !!(u.pin_hash || u.pin_seed) };
};

/* ---------- Role rules ---------- */

const FIELD_READ = new Set(["Site", "SiteAssignment", "SiteUpdate", "SiteIssue", "SitePending", "SiteCheckin", "TrackingConsent", "ContractorJob", "ContractorLog", "ContractorPayment", "Staff", "Contractor", "Attendance"]);
const SITE_BOUND = new Set(["SiteAssignment", "SiteUpdate", "SiteIssue", "SitePending", "SiteCheckin", "ContractorJob", "ContractorLog"]);
const WRITE = {
  Site: ["update"],
  SiteUpdate: ["create"],
  SiteIssue: ["create", "update"],
  SitePending: ["create", "update"],
  SiteCheckin: ["create"],
  TrackingConsent: ["create"],
  Attendance: ["create", "update"],
  ContractorLog: ["create"],
};
const SITE_FIELDS_FIELD_MAY_SET = new Set(["progress", "stage", "last_update"]);
const MONEY_FIELDS = { Staff: ["monthly_salary", "daily_wage", "bank_account", "ifsc", "pan", "aadhaar"], Contractor: ["default_rate", "bank_account", "ifsc", "pan"], ContractorJob: ["rate"], ContractorLog: ["amount"], Site: ["value"] };

export async function scopeFor(user) {
  if (user.role === "owner") return null;
  const [team, jobs] = await Promise.all([entities.SiteAssignment.filter({ active: true }, { limit: 10000 }), entities.ContractorJob.filter({}, { limit: 10000 })]);
  return { sites: scopeSiteIds(user, team, jobs), staffId: user.staff_id || null, contractorId: user.contractor_id || null };
}

function deny(msg = "Not allowed for your role") {
  return Object.assign(new Error(msg), { status: 403 });
}

export function canRead(user, entity) {
  if (user.role === "owner") return true;
  return FIELD_READ.has(entity);
}

/** Drop rows outside the user's sites, and money fields they should not see. */
export function shape(user, scope, entity, rows) {
  if (user.role === "owner") return entity === "AppUser" ? rows.map(publicUser) : rows;
  const mine = (r) =>
    (scope.contractorId && (r.contractor_id === scope.contractorId || (entity === "Contractor" && r.id === scope.contractorId))) ||
    (scope.staffId && (r.staff_id === scope.staffId || (entity === "Staff" && r.id === scope.staffId)));
  return rows
    .filter((r) => {
      if (entity === "Site") return scope.sites.has(r.id);
      if (entity === "Attendance") return scope.staffId && r.staff_id === scope.staffId;
      if (entity === "ContractorPayment") return scope.contractorId && r.contractor_id === scope.contractorId;
      if (entity === "SiteCheckin" && user.role !== "supervisor") return r.person_id === (scope.staffId || scope.contractorId);
      if (entity === "TrackingConsent") return r.person_id === (scope.staffId || scope.contractorId) || user.role === "supervisor";
      if (SITE_BOUND.has(entity)) return scope.sites.has(r.site_id);
      return true;
    })
    .map((r) => {
      const hide = MONEY_FIELDS[entity];
      if (!hide || mine(r)) return r;
      const copy = { ...r };
      hide.forEach((k) => delete copy[k]);
      return copy;
    });
}

export async function checkWrite(user, scope, entity, method, args) {
  if (user.role === "owner") return;
  const allowed = WRITE[entity] || [];
  if (!allowed.includes(method)) throw deny();
  const data = method === "update" ? args[1] || {} : args[0] || {};
  if (entity === "ContractorLog" && user.role !== "supervisor") throw deny();
  if (entity === "Site") {
    if (!scope.sites.has(String(args[0]))) throw deny("Not your site");
    if (Object.keys(data).some((k) => !SITE_FIELDS_FIELD_MAY_SET.has(k))) throw deny("You can only change progress and stage");
    return;
  }
  if (entity === "Attendance") {
    const target = method === "update" ? await entities.Attendance.get(args[0]) : data;
    if (target.staff_id !== scope.staffId || (data.staff_id && data.staff_id !== scope.staffId)) throw deny("You can only mark your own attendance");
    return;
  }
  if (entity === "SiteCheckin" || entity === "TrackingConsent") {
    if (data.person_id !== (scope.staffId || scope.contractorId)) throw deny("You can only check in as yourself");
    if (entity === "SiteCheckin" && data.site_id && !scope.sites.has(data.site_id)) return; // allowed, owner sees it as a stray check-in
    return;
  }
  const siteId = method === "update" ? (await entities[entity].get(args[0])).site_id : data.site_id;
  if (!scope.sites.has(siteId)) throw deny("Not your site");
}
