// Local backend for testing: node server/dev.js
// Uses DATABASE_URL if set, else an embedded Postgres (PGlite) in memory or LECASA_PGLITE_DIR.
import http from "node:http";
import { useQuery } from "./db.js";
import { dataRequest, mcpRequest, webhookRequest } from "./http.js";

if (!process.env.DATABASE_URL) {
  const { PGlite } = await import("@electric-sql/pglite");
  const pg = new PGlite(process.env.LECASA_PGLITE_DIR || undefined);
  useQuery(async (sql, params) => (params?.length ? pg.query(sql, params) : (await pg.exec(sql), { rows: [] })));
}

const port = Number(process.env.PORT || 8787);
http
  .createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const url = new URL(req.url, `http://localhost:${port}`);
    const request = new Request(url, { method: req.method, headers: req.headers, body: ["GET", "HEAD"].includes(req.method) ? undefined : Buffer.concat(chunks) });
    let response;
    const m = url.pathname.match(/^\/mcp\/([^/]+)$/);
    if (url.pathname === "/api/data") response = await dataRequest(request, process.env);
    else if (m) response = await mcpRequest(request, process.env, m[1]);
    else if (url.pathname === "/webhooks/razorpay" || url.pathname === "/webhooks/payu") response = await webhookRequest(request, process.env, url.pathname.split("/")[2]);
    else response = new Response("Not found", { status: 404 });
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  })
  .listen(port, () => console.log(`LeCasa backend on http://localhost:${port}`));
