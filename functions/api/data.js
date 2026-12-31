// Cloudflare Pages Function: the app's data endpoint (POST /api/data).
import { dataRequest } from "../../server/http.js";

export const onRequest = ({ request, env }) => dataRequest(request, env);
