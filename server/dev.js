// Local backend for testing: node server/dev.js (embedded Postgres unless DATABASE_URL is set).
import http from "node:http";
import { dataRoute } from "./api.js";
import { mcpRoute } from "./mcp.js";

const port = Number(process.env.PORT || 8787);
http
  .createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", async () => {
      try {
        req.body = raw ? JSON.parse(raw) : {};
      } catch {
        req.body = {};
      }
      const url = new URL(req.url, "http://localhost");
      try {
        if (url.pathname === "/api/data") return await dataRoute(req, res);
        const m = url.pathname.match(/^\/mcp\/([^/]+)$/);
        if (m) return await mcpRoute(req, res, m[1]);
        res.statusCode = 404;
        res.end("Not found");
      } catch (err) {
        console.error(err);
        if (!res.headersSent) res.statusCode = 500;
        res.end("Server error");
      }
    });
  })
  .listen(port, () => console.log(`LeCasa backend on http://localhost:${port}`));
