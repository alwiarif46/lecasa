import { todayISO } from "@/lib/format";

export const STAGES = [
  { value: "survey", label: "Site survey" },
  { value: "measurement", label: "Measurement" },
  { value: "fabrication", label: "Fabrication" },
  { value: "delivery", label: "Delivery" },
  { value: "installation", label: "Installation" },
  { value: "finishing", label: "Finishing" },
  { value: "handover", label: "Handover" },
];
export const stageLabel = (v) => STAGES.find((s) => s.value === v)?.label || "—";

export const SITE_STATUS = [
  { value: "active", label: "Active" },
  { value: "on_hold", label: "On hold" },
  { value: "completed", label: "Completed" },
];

export const PRIORITIES = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "critical", label: "Critical" },
];

export const PENDING_TYPES = [
  { value: "material", label: "Material" },
  { value: "measurement", label: "Measurement" },
  { value: "work", label: "Work to finish" },
  { value: "payment", label: "Payment" },
  { value: "approval", label: "Client approval" },
  { value: "other", label: "Other" },
];

export const SITE_ROLES = [
  { value: "supervisor", label: "Supervisor" },
  { value: "fitter", label: "Fitter" },
  { value: "technician", label: "Technician" },
  { value: "helper", label: "Helper" },
  { value: "driver", label: "Driver" },
];

export const daysBetween = (a, b) => Math.round((new Date(`${b}T00:00:00Z`) - new Date(`${a}T00:00:00Z`)) / 86400000);

export const isOverdue = (p, today = todayISO()) => !p.done && p.due_date && p.due_date < today;
export const isOpenIssue = (i) => i.status !== "resolved";

// One answer to "how is this site doing?", with the reasons behind it.
export function siteHealth(site, { pending = [], issues = [], updates = [], team = [] }, today = todayISO()) {
  if (site.status === "completed") return { key: "completed", label: "Completed", reasons: [] };
  if (site.status === "on_hold") return { key: "on_hold", label: "On hold", reasons: site.hold_reason ? [site.hold_reason] : [] };

  const reasons = [];
  const open = issues.filter(isOpenIssue);
  const blocking = open.filter((i) => i.blocking || i.priority === "critical");
  const high = open.filter((i) => i.priority === "high" && !i.blocking);
  const overdue = pending.filter((p) => isOverdue(p, today));
  const last = updates.map((u) => u.date).filter(Boolean).sort().pop();
  const silentDays = last ? daysBetween(last, today) : site.start_date ? daysBetween(site.start_date, today) : 0;

  if (blocking.length) reasons.push(`${blocking.length} blocking issue${blocking.length > 1 ? "s" : ""}`);
  if (overdue.length) reasons.push(`${overdue.length} overdue item${overdue.length > 1 ? "s" : ""}`);
  if (high.length) reasons.push(`${high.length} high-priority issue${high.length > 1 ? "s" : ""}`);
  if (site.target_date && site.target_date < today) { const late = daysBetween(site.target_date, today); reasons.push(`past target by ${late} day${late > 1 ? "s" : ""}`); }
  if (silentDays >= 2) reasons.push(last ? `no update for ${silentDays} days` : "no update yet");
  if (!team.length) reasons.push("no one assigned");

  if (blocking.length) return { key: "blocked", label: "Blocked", reasons };
  if (reasons.length) return { key: "at_risk", label: "Needs attention", reasons };
  return { key: "on_track", label: "On track", reasons: [] };
}

export const HEALTH_TONE = { on_track: "green", at_risk: "amber", blocked: "red", on_hold: "gray", completed: "blue" };

export function groupBy(rows, key) {
  const map = {};
  rows.forEach((r) => (map[r[key]] ||= []).push(r));
  return map;
}
