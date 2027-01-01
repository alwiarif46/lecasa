// One Postgres table holds every record, so the app keeps its entity API unchanged.
// Cloudflare Workers cannot share a socket between requests, so each request opens its
// own connection (withDb) to the Supabase transaction pooler and closes it at the end.
import { AsyncLocalStorage } from "node:async_hooks";

export const SCHEMA = `
create table if not exists lecasa_records (
  entity text not null,
  id text not null,
  data jsonb not null,
  created_date timestamptz not null default now(),
  updated_date timestamptz not null default now(),
  primary key (entity, id)
);
create index if not exists lecasa_records_data on lecasa_records using gin (data jsonb_path_ops);
alter table lecasa_records enable row level security;
`;

const als = new AsyncLocalStorage();
let fallback = null; // test or dev driver: (sql, params) => {rows}
let schemaReady = false;

export function setTimezone(env = {}) {
  const tz = env.LECASA_TZ || process.env.LECASA_TZ || "Asia/Kolkata";
  globalThis.LECASA_TZ = tz;
  process.env.TZ = tz;
}
setTimezone();

/** Use a fixed query function (local embedded Postgres in tests and the dev server). */
export function useQuery(fn) {
  fallback = fn;
  schemaReady = false;
}

async function ensureSchema(run) {
  if (schemaReady) return;
  await run(SCHEMA, []);
  schemaReady = true;
}

/** Run fn with a fresh Postgres connection for this request (production). */
export async function withDb(databaseUrl, fn) {
  if (!databaseUrl) {
    if (!fallback) throw Object.assign(new Error("Server is missing DATABASE_URL."), { status: 500 });
    return fn();
  }
  const { default: pg } = await import("pg");
  const client = new pg.Client({
    connectionString: databaseUrl,
    // Local and Hyperdrive connections are plain; Hyperdrive itself speaks TLS to Supabase.
    ssl: /localhost|127\.0\.0\.1|\.hyperdrive\.local/.test(databaseUrl) ? false : { rejectUnauthorized: false },
  });
  await client.connect();
  const run = (sql, params) => (params?.length ? client.query(sql, params) : client.query(sql));
  try {
    return await als.run(run, fn);
  } finally {
    await client.end().catch(() => {});
  }
}

export async function query(sql, params = []) {
  const run = als.getStore() || fallback;
  if (!run) throw Object.assign(new Error("No database connection."), { status: 500 });
  await ensureSchema(run);
  try {
    return await run(sql, params);
  } catch (err) {
    if (err?.code !== "42P01") throw err; // table missing (new database): create it and try once more
    schemaReady = false;
    await ensureSchema(run);
    return run(sql, params);
  }
}
