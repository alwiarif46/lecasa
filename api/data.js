// Vercel function: the app's data endpoint.
import { dataRoute } from "../server/api.js";

export default function handler(req, res) {
  return dataRoute(req, res);
}
