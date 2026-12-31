// Same calls as the app's entity API: list/filter/get/create/bulkCreate/update/delete/count.
import { query } from "./db.js";

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const SAFE = /^[A-Za-z_][A-Za-z0-9_]*$/;

function row(r) {
  if (!r) return null;
  return { ...r.data, id: r.id, created_date: new Date(r.created_date).toISOString(), updated_date: new Date(r.updated_date).toISOString() };
}

// Builds WHERE for {field: value} and {field: {$gte, $lte, $in, $ne}}.
function where(entity, q = {}) {
  const params = [entity];
  const parts = ["entity = $1"];
  const eq = {};
  for (const [key, cond] of Object.entries(q || {})) {
    if (key === "id") {
      params.push(String(cond));
      parts.push(`id = $${params.length}`);
      continue;
    }
    if (!SAFE.test(key)) throw Object.assign(new Error(`Bad field name: ${key}`), { status: 400 });
    if (cond && typeof cond === "object" && !Array.isArray(cond)) {
      for (const [op, sqlOp] of [["$gte", ">="], ["$lte", "<="], ["$gt", ">"], ["$lt", "<"]]) {
        if (op in cond) {
          const v = cond[op];
          params.push(typeof v === "number" ? v : String(v));
          parts.push(typeof v === "number" ? `(data->>'${key}')::numeric ${sqlOp} $${params.length}` : `data->>'${key}' ${sqlOp} $${params.length}`);
        }
      }
      if ("$in" in cond) {
        params.push((cond.$in || []).map(String));
        parts.push(`data->>'${key}' = any($${params.length})`);
      }
      if ("$ne" in cond) {
        params.push(JSON.stringify({ [key]: cond.$ne }));
        parts.push(`not (data @> $${params.length}::jsonb)`);
      }
      if ("$contains" in cond) {
        params.push(`%${String(cond.$contains).toLowerCase()}%`);
        parts.push(`lower(data->>'${key}') like $${params.length}`);
      }
    } else {
      eq[key] = cond;
    }
  }
  if (Object.keys(eq).length) {
    params.push(JSON.stringify(eq));
    parts.push(`data @> $${params.length}::jsonb`);
  }
  return { sql: parts.join(" and "), params };
}

function orderBy(sort = "-created_date") {
  const desc = String(sort).startsWith("-");
  const field = String(sort).replace(/^-/, "") || "created_date";
  if (!SAFE.test(field)) return "created_date desc";
  const col = field === "created_date" || field === "updated_date" ? field : `data->>'${field}'`;
  return `${col} ${desc ? "desc" : "asc"} nulls last, id asc`;
}

export function entity(name) {
  if (!SAFE.test(name)) throw Object.assign(new Error(`Bad entity: ${name}`), { status: 400 });
  const api = {
    async filter(q = {}, { sort = "-created_date", limit = 200, skip = 0 } = {}) {
      const w = where(name, q);
      const lim = Math.min(Math.max(Number(limit) || 200, 1), 10000);
      const res = await query(`select * from lecasa_records where ${w.sql} order by ${orderBy(sort)} limit ${lim} offset ${Math.max(0, Number(skip) || 0)}`, w.params);
      return res.rows.map(row);
    },
    list(sort, limit) {
      return api.filter({}, { sort, limit });
    },
    async count(q = {}) {
      const w = where(name, q);
      const res = await query(`select count(*)::int as n from lecasa_records where ${w.sql}`, w.params);
      return res.rows[0].n;
    },
    async get(id) {
      const res = await query("select * from lecasa_records where entity = $1 and id = $2", [name, String(id)]);
      if (!res.rows[0]) throw Object.assign(new Error(`${name} ${id} not found`), { status: 404 });
      return row(res.rows[0]);
    },
    async create(data = {}) {
      const { id: given, created_date: cd, updated_date: _u, ...rest } = data;
      const id = given ? String(given) : uid();
      const res = await query(
        "insert into lecasa_records (entity, id, data, created_date) values ($1, $2, $3::jsonb, coalesce($4::timestamptz, now())) returning *",
        [name, id, JSON.stringify(rest), cd || null]
      );
      return row(res.rows[0]);
    },
    async bulkCreate(rows = []) {
      const out = [];
      for (const r of rows) out.push(await api.create(r));
      return out;
    },
    async update(id, patch = {}) {
      const { id: _i, created_date: _c, updated_date: _u, ...rest } = patch;
      const res = await query(
        "update lecasa_records set data = data || $3::jsonb, updated_date = now() where entity = $1 and id = $2 returning *",
        [name, String(id), JSON.stringify(rest)]
      );
      if (!res.rows[0]) throw Object.assign(new Error(`${name} ${id} not found`), { status: 404 });
      return row(res.rows[0]);
    },
    /** Update only if data[field] currently equals from. Returns null when it did not match (lost a race). */
    async transition(id, field, from, patch = {}) {
      if (!SAFE.test(field)) throw Object.assign(new Error(`Bad field name: ${field}`), { status: 400 });
      const res = await query(
        `update lecasa_records set data = data || $3::jsonb, updated_date = now() where entity = $1 and id = $2 and data->>'${field}' = $4 returning *`,
        [name, String(id), JSON.stringify(patch), String(from)]
      );
      return row(res.rows[0]);
    },
    async delete(id) {
      await query("delete from lecasa_records where entity = $1 and id = $2", [name, String(id)]);
      return { id };
    },
  };
  return api;
}

const cache = {};
export const entities = new Proxy({}, { get: (_, n) => (cache[n] ??= entity(String(n))) });

export async function entityCounts() {
  const res = await query("select entity, count(*)::int as n from lecasa_records group by entity order by entity");
  return Object.fromEntries(res.rows.map((r) => [r.entity, r.n]));
}
