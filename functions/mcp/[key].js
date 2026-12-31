// Cloudflare Pages Function: the LeCasa MCP server at /mcp/<LECASA_MCP_KEY>.
import { mcpRequest } from "../../server/http.js";

export const onRequest = ({ request, env, params }) => mcpRequest(request, env, params.key);
