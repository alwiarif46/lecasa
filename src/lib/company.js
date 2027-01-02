// Your own company's details, kept in one record and printed on every document.
import { useSyncExternalStore } from "react";
import { base44 } from "@/api/base44Client";

let current = null; // null until loaded, then {} or the saved record
const listeners = new Set();
const publish = (value) => {
  current = value;
  listeners.forEach((fn) => fn());
};

/** Loaded once after the owner logs in, so PDFs can use it straight away. */
export async function loadCompany() {
  const page = await base44.entities.Company.filter({}, { sort: "created_date", limit: 1 });
  const rows = Array.isArray(page) ? page : page?.items ?? [];
  publish(rows[0] || {});
  return current;
}

export async function saveCompany(data) {
  const { id } = await loadCompany();
  publish(id ? await base44.entities.Company.update(id, data) : await base44.entities.Company.create(data));
}

export const getCompany = () => current || {};
export const useCompany = () => useSyncExternalStore((fn) => (listeners.add(fn), () => listeners.delete(fn)), () => current);

export const companyAddress = (c) => [c?.address, c?.city, [c?.state, c?.pincode].filter(Boolean).join(" ")].filter(Boolean).join(", ");
export const companyContact = (c) => [c?.phone && `Phone ${c.phone}`, c?.email, c?.website].filter(Boolean).join(" · ");
export const hasBank = (c) => !!(c?.bank_account || c?.upi_id);
