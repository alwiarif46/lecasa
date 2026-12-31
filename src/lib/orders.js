// Orders (who asked for what) and whether the invoice reached the client.
import { todayISO } from "./format.js";

export const ORDER_STATUS = [
  { value: "new", label: "New", tone: "blue" },
  { value: "confirmed", label: "Confirmed", tone: "blue" },
  { value: "in_production", label: "In production", tone: "amber" },
  { value: "ready", label: "Ready", tone: "amber" },
  { value: "delivered", label: "Delivered", tone: "green" },
  { value: "invoiced", label: "Invoiced", tone: "gray" },
  { value: "cancelled", label: "Cancelled", tone: "gray" },
];
export const orderStatus = (v) => ORDER_STATUS.find((s) => s.value === v) || ORDER_STATUS[0];
export const OPEN_ORDER = (o) => !["invoiced", "cancelled"].includes(o.status);

export const RECEIVED_VIA = [
  { value: "call", label: "Phone call" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "visit", label: "Visit to office" },
  { value: "site", label: "At site" },
  { value: "email", label: "Email" },
  { value: "reference", label: "Reference" },
  { value: "other", label: "Other" },
];

export const SEND_VIA = [
  { value: "whatsapp", label: "WhatsApp" },
  { value: "email", label: "Email" },
  { value: "hand", label: "By hand" },
  { value: "courier", label: "Courier or post" },
];
export const sendViaLabel = (v) => SEND_VIA.find((s) => s.value === v)?.label || v;

export function nextOrderNumber(numbers, date = todayISO()) {
  const prefix = `ORD-${date.slice(0, 4)}-`;
  const highest = numbers.reduce((max, n) => (String(n || "").startsWith(prefix) ? Math.max(max, Number(String(n).slice(prefix.length)) || 0) : max), 0);
  return `${prefix}${String(highest + 1).padStart(4, "0")}`;
}

/** Was this invoice sent to the client? Cancelled invoices don't need sending. */
export function sendState(inv, today = todayISO()) {
  if (inv.status === "cancelled") return { key: "na", label: "—" };
  if (inv.sent_at) return { key: "sent", label: `Sent ${sendViaLabel(inv.sent_via)}`, tone: "green" };
  const days = inv.invoice_date ? Math.round((new Date(`${today}T00:00:00Z`) - new Date(`${inv.invoice_date}T00:00:00Z`)) / 86400000) : 0;
  return { key: "unsent", label: days >= 1 ? `Not sent · ${days} day${days === 1 ? "" : "s"}` : "Not sent", tone: days >= 1 ? "red" : "amber", days };
}

export function waText({ inv, balance, link }) {
  const lines = [
    `Dear ${inv.party_name},`,
    `Invoice ${inv.invoice_number} dated ${inv.invoice_date} from LeCasa for ₹${Number(inv.total || 0).toLocaleString("en-IN")} is ready.`,
    balance > 0 ? `Amount due: ₹${Math.round(balance).toLocaleString("en-IN")}${inv.due_date ? ` by ${inv.due_date}` : ""}.` : "It is fully paid. Thank you.",
    link ? `Pay online: ${link}` : "",
    "Thank you for your order.",
  ];
  return lines.filter(Boolean).join("\n");
}
