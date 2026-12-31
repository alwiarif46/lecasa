// Cloudflare Pages Function: Razorpay webhooks (payment links and RazorpayX payouts).
import { webhookRequest } from "../../server/http.js";

export const onRequest = ({ request, env }) => webhookRequest(request, env, "razorpay");
