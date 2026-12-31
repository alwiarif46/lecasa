// One Postgres table holds every record, so the app keeps its entity API unchanged.
// Production: DATABASE_URL (Supabase pooler string). Local tests: embedded Postgres (PGlite).
process.env.TZ = process.env.LECASA_TZ || "Asia/Kolkata";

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

let queryFn = null;
let ready = null;

async function connect() {
  if (process.env.DATABASE_URL) {
    const { default: pg } = await import("pg");
    const pool = new pg.Pool({
      connectionString: process.env.DATABASE_URL,
      max: 3,
      ssl: process.env.DATABASE_SSL === "off" ? false : { rejectUnauthorized: false },
    });
    return (sql, params) => pool.query(sql, params);
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const pg = new PGlite(process.env.LECASA_PGLITE_DIR || undefined);
  return async (sql, params) => {
    if (params?.length) return pg.query(sql, params);
    await pg.exec(sql);
    return { rows: [] };
  };
}

export async function query(sql, params = []) {
  if (!queryFn) queryFn = await connect();
  if (!ready) ready = queryFn(SCHEMA);
  await ready;
  return queryFn(sql, params);
}

/** Test hook: point the store at a fresh database. */
export function useQuery(fn) {
  queryFn = fn;
  ready = null;
}
