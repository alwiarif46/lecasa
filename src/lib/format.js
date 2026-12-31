const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0, minimumFractionDigits: 0 });
const money2 = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 2 });
const plain = new Intl.NumberFormat("en-IN");

export function inr(value, decimals = 0) {
  const n = Number(value);
  if (!Number.isFinite(n)) return decimals ? money2.format(0) : money.format(0);
  return decimals ? money2.format(n) : money.format(n);
}

export function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? plain.format(n) : "0";
}

export function formatDate(value, opts = {}) {
  if (!value) return "—";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC", ...opts }).format(d);
}

export function formatMonth(value) {
  if (!value) return "—";
  const d = new Date(`${value}-01T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return value;
  return new Intl.DateTimeFormat("en-IN", { month: "short", year: "numeric", timeZone: "UTC" }).format(d);
}

// Local date, so "today" in India is correct before 5:30 AM. The server sets
// globalThis.LECASA_TZ (Cloudflare runs on UTC), the browser uses the phone's own zone.
export function todayISO() {
  if (globalThis.LECASA_TZ) return new Intl.DateTimeFormat("en-CA", { timeZone: globalThis.LECASA_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function currentMonth() {
  return todayISO().slice(0, 7);
}

export function initials(name = "") {
  return name.split(" ").filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join("");
}
