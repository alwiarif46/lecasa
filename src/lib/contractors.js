// Pay rules for outside contractors.
export const PAY_BASIS = [
  { value: "day", label: "Day wage", unit: "day", rateLabel: "Rate per day (₹)", qtyLabel: "Days planned" },
  { value: "sqft", label: "Per sqft", unit: "sqft", rateLabel: "Rate per sqft (₹)", qtyLabel: "Total sqft" },
  { value: "fixed", label: "Fixed amount", unit: "%", rateLabel: "Agreed amount (₹)", qtyLabel: "" },
];
export const basisOf = (v) => PAY_BASIS.find((b) => b.value === v) || PAY_BASIS[0];

export const TRADES = ["Fitter", "Fabricator", "Glass fixer", "Sealant / silicone", "Mason", "Electrician", "Labour", "Transport", "Other"].map((v) => ({ value: v, label: v }));

const n = (v) => Number(v) || 0;

// What a job has earned so far from its work log.
export function jobProgress(job, logs = []) {
  const mine = logs.filter((l) => l.job_id === job.id);
  const rate = n(job.rate);
  if (job.basis === "fixed") {
    const pct = Math.min(100, mine.reduce((s, l) => s + n(l.percent), 0));
    return { done: pct, doneLabel: `${pct}% done`, earned: Math.round((rate * pct) / 100), planned: rate, pct };
  }
  const qty = job.basis === "sqft" ? mine.reduce((s, l) => s + n(l.sqft), 0) : mine.reduce((s, l) => s + n(l.days), 0);
  const planned = n(job.planned_qty);
  const unit = job.basis === "sqft" ? "sqft" : qty === 1 ? "day" : "days";
  return {
    done: qty,
    doneLabel: `${+qty.toFixed(2)} ${unit}${planned ? ` of ${planned}` : ""}`,
    earned: Math.round(qty * rate),
    planned: planned ? Math.round(planned * rate) : 0,
    pct: planned ? Math.min(100, Math.round((qty / planned) * 100)) : null,
  };
}

export function logAmount(job, log) {
  if (!job) return 0;
  if (job.basis === "fixed") return Math.round((n(job.rate) * n(log.percent)) / 100);
  return Math.round((job.basis === "sqft" ? n(log.sqft) : n(log.days)) * n(job.rate));
}

// Earned, paid and due for a set of jobs and payments.
export function ledger(jobs = [], logs = [], payments = []) {
  const ids = new Set(jobs.map((j) => j.id));
  const earned = jobs.reduce((s, j) => s + jobProgress(j, logs).earned, 0);
  const paid = payments.filter((p) => !p.job_id || ids.has(p.job_id)).reduce((s, p) => s + n(p.amount), 0);
  return { earned, paid, due: earned - paid };
}

export const rateText = (job) => {
  const r = `₹${n(job.rate).toLocaleString("en-IN")}`;
  return job.basis === "day" ? `${r}/day` : job.basis === "sqft" ? `${r}/sqft` : `${r} fixed`;
};
