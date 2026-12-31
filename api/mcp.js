// Vercel function: the LeCasa MCP server. Reached at /mcp/<LECASA_MCP_KEY> (see vercel.json).
import { mcpRoute } from "../server/mcp.js";

export default function handler(req, res) {
  const key = req.query?.key || new URL(req.url, "http://x").searchParams.get("key");
  return mcpRoute(req, res, key);
}
