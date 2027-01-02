// Salary statement for one employee: every earning and payment by date, with a running balance.
// Built from the same monthly ledger as the staff page, so the closing balance always agrees with it.
import { todayISO } from "./format.js";
import { buildMonthlyLedger, daysInMonth } from "./payroll.js";

const n = (v) => Number(v) || 0;
const r2 = (v) => Math.round(n(v) * 100) / 100;
const day = (v) => String(v || "").slice(0, 10);
const monthName = (m) => new Intl.DateTimeFormat("en-IN", { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${m}-01T00:00:00Z`));
const KIND = { overtime: "Overtime", bonus: "Bonus", reimbursement: "Reimbursement", other: "Other" };
const PAID = { salary: "Salary paid", advance: "Advance paid", bonus: "Bonus paid", overtime: "Overtime paid", reimbursement: "Reimbursement paid", other: "Other payment" };
const MODE = { bank: "Bank transfer", upi: "UPI", cash: "Cash", cheque: "Cheque" };

export function salaryEntries({ staff, attendance = [], payroll = [], payments = [], earnings = [], today = todayISO() }) {
  const rows = [];
  const add = (date, order, label, detail, earned, paid, notes = "") => {
    if (earned || paid) rows.push({ date, order, label, detail, earned: r2(earned), paid: r2(paid), notes });
  };
  buildMonthlyLedger(staff, attendance, payroll, payments, earnings).forEach(({ month, days, sheet, parts }) => {
    // A month's salary falls due on its last day; the running month is counted up to today.
    const last = `${month}-${String(daysInMonth(month)).padStart(2, "0")}`;
    const end = last > today ? today : last;
    const name = monthName(month);
    const worked = days ? `${days} days` : "";
    if (sheet) {
      add(end, 0, `Salary ${name}`, worked, n(sheet.basic), 0);
      add(end, 1, `Allowances ${name}`, "", n(sheet.allowances), 0);
      add(end, 1, `Overtime ${name}`, "", n(sheet.overtime_amount), 0);
      add(end, 1, `Deductions ${name}`, "", -n(sheet.deductions), 0);
    } else add(end, 0, `Salary ${name}`, worked, parts.gross, 0);
    // Overtime or bonus that was paid without being added as an earning first.
    Object.entries(parts.fromPayments).forEach(([type, amount]) => {
      const dates = payments.filter((p) => (p.type || "other") === type && day(p.month || p.date).slice(0, 7) === month).map((p) => day(p.date)).filter(Boolean).sort();
      add(dates.at(-1) || end, 2, `${KIND[type]} ${name}`, "", amount, 0);
    });
    add(day(sheet?.paid_date) || end, 3, `Salary paid ${name}`, "Salary sheet", 0, parts.salaryPaid);
    add(end, 3, `Advance ${name}`, "Salary sheet", 0, parts.sheetAdvance);
  });
  earnings.forEach((e) => {
    const month = day(e.month || e.date).slice(0, 7);
    const last = `${month}-${String(daysInMonth(month)).padStart(2, "0")}`;
    // An earning entered later still belongs to the month it was earned in.
    const date = day(e.date).startsWith(month) ? day(e.date) : last > today ? today : last;
    add(date, 1, `${KIND[e.type] || "Other"} ${monthName(month)}`, n(e.hours) ? `${n(e.hours)} hours` : "", n(e.amount), 0, e.notes);
  });
  payments.forEach((p) => add(day(p.date) || `${p.month}-01`, 3, PAID[p.type] || "Other payment", [MODE[p.mode] || p.mode, p.reference].filter(Boolean).join(" · "), 0, n(p.amount), p.notes));
  return rows.sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order);
}

export function salaryStatement({ from = "", to = "", ...data }) {
  const all = salaryEntries(data);
  const opening = r2(all.filter((e) => from && e.date < from).reduce((s, e) => s + e.earned - e.paid, 0));
  let balance = opening;
  const rows = all
    .filter((e) => (!from || e.date >= from) && (!to || e.date <= to))
    .map((e) => ({ ...e, balance: (balance = r2(balance + e.earned - e.paid)) }));
  return { staff: data.staff, opening, rows, earned: r2(rows.reduce((s, r) => s + r.earned, 0)), paid: r2(rows.reduce((s, r) => s + r.paid, 0)), closing: balance };
}
