// Cloudflare Pages Function: PayU webhooks (payment links and payouts).
import { webhookRequest } from "../../server/http.js";

export const onRequest = ({ request, env }) => webhookRequest(request, env, "payu");
