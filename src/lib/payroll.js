import { currentMonth, todayISO } from "./format.js";

// Set to false if Sundays or approved leave are unpaid.
export const PAID_LEAVE = true;
export const PAID_SUNDAYS = true;

const isMonthly = (staff) => Number(staff?.monthly_salary) > 0;

function paidSundays(records, month, staff) {
  if (!PAID_SUNDAYS || !month || !isMonthly(staff)) return 0;
  if (!records.some((r) => ["present", "half_day", "leave"].includes(r.status))) return 0;
  const marked = new Set(records.map((r) => r.date));
  const today = todayISO();
  let count = 0;
  for (let day = 1; day <= daysInMonth(month); day += 1) {
    const date = `${month}-${String(day).padStart(2, "0")}`;
    if (
      new Date(`${date}T00:00:00Z`).getUTCDay() === 0 &&
      date <= today &&
      (!staff.join_date || date >= staff.join_date) &&
      !marked.has(date)
    )
      count += 1;
  }
  return count;
}

export function attendanceSummary(records = [], month, staff) {
  const count = (status) => records.filter((r) => r.status === status).length;
  const present = count("present");
  const half = count("half_day");
  const leave = count("leave");
  const absent = count("absent");
  const days = present + half * 0.5;
  const payable = days + (PAID_LEAVE && isMonthly(staff) ? leave : 0) + paidSundays(records, month, staff);
  return { present, half, leave, absent, days, payable };
}

export function monthlyEarning(staff, records = [], month = currentMonth()) {
  const { payable } = attendanceSummary(records, month, staff);
  if (!isMonthly(staff)) return Math.round((Number(staff?.daily_wage) || 0) * payable);
  const total = daysInMonth(month);
  return Math.round((Number(staff.monthly_salary) * Math.min(total, payable)) / total);
}

const monthOf = (value) => String(value || "").slice(0, 7);
const isMonth = (value) => /^\d{4}-\d{2}$/.test(value);

export function buildMonthlyLedger(staff, attendance = [], payroll = [], payments = [], earnings = []) {
  const months = new Set();
  const add = (value) => {
    const month = monthOf(value);
    if (isMonth(month)) months.add(month);
  };
  attendance.forEach((a) => add(a.date));
  payroll.forEach((p) => add(p.month));
  payments.forEach((p) => add(p.month || p.date));
  earnings.forEach((e) => add(e.month || e.date));
  add(currentMonth());

  return [...months]
    .sort()
    .reverse()
    .map((month) => {
      const records = attendance.filter((a) => monthOf(a.date) === month);
      const sheet = payroll.find((p) => p.month === month) || null;
      const mine = payments.filter((p) => monthOf(p.month || p.date) === month);
      const sum = (...types) =>
        mine.filter((p) => types.includes(p.type || "other")).reduce((total, p) => total + (Number(p.amount) || 0), 0);

      const sheetOvertime = Number(sheet?.overtime_amount) || 0;
      const gross = sheet
        ? (Number(sheet.basic) || 0) + (Number(sheet.allowances) || 0) + sheetOvertime
        : monthlyEarning(staff, records, month);
      // Earnings added on their own count whether or not they are paid. A payment of the same kind for the
      // same month settles them first, and only the part beyond them is a new earning.
      const added = (type) => earnings.filter((e) => monthOf(e.month || e.date) === month && (e.type || "other") === type).reduce((total, e) => total + (Number(e.amount) || 0), 0);
      const fromPayments = {};
      const extraEarned = ["bonus", "reimbursement", "other", "overtime"].reduce((total, type) => {
        const known = added(type);
        fromPayments[type] = Math.max(0, sum(type) - known - (type === "overtime" ? sheetOvertime : 0));
        return total + known + fromPayments[type];
      }, 0);
      const earned = gross - (Number(sheet?.deductions) || 0) + extraEarned;

      const salaryPaid = sheet?.status === "paid" ? Number(sheet.net_pay) || 0 : 0;
      const advance = Math.max(sum("advance"), Number(sheet?.advance) || 0);
      const paid = salaryPaid + advance + sum("salary", "bonus", "overtime", "reimbursement", "other");

      return {
        month,
        days: sheet ? Number(sheet.days_payable) || 0 : attendanceSummary(records, month, staff).payable,
        earned,
        paid,
        due: earned - paid,
        sheet,
        // What the figures are made of, for the salary statement.
        parts: { gross, salaryPaid, sheetAdvance: advance - sum("advance"), fromPayments },
      };
    });
}

export function shiftMonth(month, delta) {
  const [year, index] = month.split("-").map(Number);
  const date = new Date(Date.UTC(year, index - 1 + delta, 1));
  return date.toISOString().slice(0, 7);
}

export function daysInMonth(month) {
  const [year, index] = month.split("-").map(Number);
  return new Date(Date.UTC(year, index, 0)).getUTCDate();
}

export function firstWeekday(month) {
  const [year, index] = month.split("-").map(Number);
  return new Date(Date.UTC(year, index - 1, 1)).getUTCDay();
}
