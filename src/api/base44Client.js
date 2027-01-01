// Local stand-in for the Base44 SDK. Same calls (entities.X.filter/get/create/update/delete/bulkCreate),
// stored in this browser's localStorage. Swap back to createClient from @base44/sdk to use Base44 again.
import { IS_REMOTE, remoteClient } from "@/api/remote";
import { seedData, seedSites, seedContractors, seedCheckins, seedUsers, seedOrders, seedCommissions, seedDiscounts, SEED_SITE_POINTS } from "@/api/seed";

const KEY = "lecasa-erp-db-v1";
let db = null;

function load() {
  if (db) return db;
  try {
    db = JSON.parse(localStorage.getItem(KEY) || "null");
  } catch {
    db = null;
  }
  if (!db || typeof db !== "object") {
    db = seedData();
    save();
  }
  if (!db.Site) {
    // Older saved data from before the Sites module: add the sample sites once.
    Object.assign(db, seedSites(db));
    save();
  }
  if (!db.Contractor) {
    Object.assign(db, seedContractors(db));
    save();
  }
  if (!db.SiteCheckin) {
    db.Site = (db.Site || []).map((s) => {
      const i = Number(String(s.id).replace("site-seed", "")) - 1;
      return String(s.id).startsWith("site-seed") && s.lat == null && SEED_SITE_POINTS[i] ? { ...SEED_SITE_POINTS[i], ...s } : s;
    });
    Object.assign(db, seedCheckins(db));
    save();
  }
  if (!db.AppUser) {
    Object.assign(db, seedUsers(db));
    save();
  }
  if (!db.Order) {
    Object.assign(db, seedOrders(db));
    save();
  }
  if (!db.Commission) {
    Object.assign(db, seedCommissions(db));
    save();
  }
  if (!db.Discount) {
    Object.assign(db, seedDiscounts(db));
    save();
  }
  return db;
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch (err) {
    if (err?.name === "QuotaExceededError") throw Object.assign(new Error("Storage full"), { code: "quota" });
  }
}

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const clone = (v) => JSON.parse(JSON.stringify(v));

function matches(record, query = {}) {
  return Object.entries(query).every(([key, cond]) => {
    const value = record[key];
    if (cond && typeof cond === "object" && !Array.isArray(cond)) {
      if ("$gte" in cond && !(value != null && value >= cond.$gte)) return false;
      if ("$lte" in cond && !(value != null && value <= cond.$lte)) return false;
      return true;
    }
    return value === cond;
  });
}

function sorter(sort = "-created_date") {
  const desc = sort.startsWith("-");
  const field = desc ? sort.slice(1) : sort;
  return (a, b) => {
    const x = a[field];
    const y = b[field];
    const r = typeof x === "number" && typeof y === "number" ? x - y : String(x ?? "").localeCompare(String(y ?? ""));
    return desc ? -r : r;
  };
}

function table(name) {
  const data = load();
  if (!data[name]) data[name] = [];
  return data[name];
}

function entity(name) {
  return {
    async filter(query = {}, { sort = "-created_date", limit = 50 } = {}) {
      return clone(table(name).filter((r) => matches(r, query)).sort(sorter(sort)).slice(0, limit));
    },
    async list(sort, limit) {
      return this.filter({}, { sort, limit });
    },
    async count(query = {}) {
      return table(name).filter((r) => matches(r, query)).length;
    },
    async get(id) {
      const found = table(name).find((r) => r.id === id);
      if (!found) throw Object.assign(new Error("Not found"), { status: 404 });
      return clone(found);
    },
    async create(data) {
      const now = new Date().toISOString();
      const record = { ...clone(data), id: uid(), created_date: now, updated_date: now, created_by_id: "local-owner" };
      table(name).push(record);
      save();
      return clone(record);
    },
    async bulkCreate(rows) {
      const out = [];
      for (const row of rows) out.push(await this.create(row));
      return out;
    },
    async update(id, patch) {
      const rows = table(name);
      const index = rows.findIndex((r) => r.id === id);
      if (index < 0) throw Object.assign(new Error("Not found"), { status: 404 });
      rows[index] = { ...rows[index], ...clone(patch), updated_date: new Date().toISOString() };
      save();
      return clone(rows[index]);
    },
    async delete(id) {
      const rows = table(name);
      const index = rows.findIndex((r) => r.id === id);
      if (index >= 0) rows.splice(index, 1);
      save();
      return { id };
    },
  };
}

const cache = {};
const localClient = {
  entities: new Proxy({}, { get: (_, name) => (cache[name] ??= entity(String(name))) }),
  auth: {
    async me() {
      return { id: "local-owner", full_name: "Factory owner", email: "owner@lecasa.local", role: "admin" };
    },
  },
  resetData() {
    db = seedData();
    save();
  },
};

export const base44 = IS_REMOTE ? remoteClient : localClient;
export { IS_REMOTE };
