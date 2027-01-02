import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Download, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TableCard } from "@/components/common/small";
import StatusPill from "@/components/common/StatusPill";
import DeleteButton from "@/components/common/DeleteButton";
import StaffEarningDialog from "@/components/staff/StaffEarningDialog";
import StaffPaymentDialog from "@/components/staff/StaffPaymentDialog";
import { currentMonth, formatDate, formatMonth, inr, num } from "@/lib/format";
import { downloadCsv, safeFilePart } from "@/lib/csv";
import { attendanceSummary, daysInMonth, firstWeekday, shiftMonth } from "@/lib/payroll";
import { cn } from "@/lib/utils";

const DAY_STYLE = {
  present: "bg-emerald-600 text-white ring-emerald-600",
  half_day: "bg-amber-500 text-white ring-amber-500",
  leave: "bg-sky-600 text-white ring-sky-600",
  absent: "bg-rose-600 text-white ring-rose-600",
};
const LEGEND = [
  { status: "present", label: "Present", key: "present" },
  { status: "half_day", label: "Half day", key: "half" },
  { status: "leave", label: "Leave", key: "leave" },
  { status: "absent", label: "Absent", key: "absent" },
];
const HEADER = ["Date", "Status", "Check in", "Check out", "Overtime hours", "Notes"];
const pad = (n) => String(n).padStart(2, "0");

export function StaffAttendancePanel({ staff, records = [] }) {
  const [month, setMonth] = useState(currentMonth());
  const monthRecords = useMemo(() => records.filter((r) => String(r.date || "").startsWith(month)), [records, month]);
  const byDate = useMemo(() => Object.fromEntries(monthRecords.map((r) => [r.date, r])), [monthRecords]);
  const summary = attendanceSummary(monthRecords, month, staff);
  const total = daysInMonth(month);
  const offset = firstWeekday(month);

  const row = (r, date) => [date || r.date, r ? String(r.status).replace(/_/g, " ") : "not marked", r?.check_in || "", r?.check_out || "", r?.overtime_hours ?? "", r?.notes || ""];
  const downloadMonth = () => {
    const rows = [HEADER];
    for (let day = 1; day <= total; day += 1) {
      const date = `${month}-${pad(day)}`;
      rows.push(row(byDate[date], date));
    }
    downloadCsv(`${safeFilePart(staff?.name)}-attendance-${month}.csv`, rows);
  };
  const downloadAll = () => {
    const rows = [HEADER, ...[...records].sort((a, b) => String(a.date).localeCompare(String(b.date))).map((r) => row(r))];
    downloadCsv(`${safeFilePart(staff?.name)}-attendance-all.csv`, rows);
  };

  return (
    <div className="panel p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-sm font-semibold tracking-tight">Attendance</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">{formatMonth(month)} register</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Button variant="outline" size="icon" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month"><ChevronLeft className="h-4 w-4" /></Button>
          <Button variant="outline" size="icon" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Next month"><ChevronRight className="h-4 w-4" /></Button>
          <Button variant="outline" className="gap-1.5" onClick={downloadMonth}><Download className="h-3.5 w-3.5" /> Month</Button>
          <Button variant="outline" className="gap-1.5" onClick={downloadAll} disabled={!records.length}><Download className="h-3.5 w-3.5" /> All</Button>
        </div>
      </div>
      <div className="mt-4 grid max-w-[520px] grid-cols-7 gap-1.5 text-center">
        {["S", "M", "T", "W", "T", "F", "S"].map((day, i) => (
          <div key={i} className="text-[11px] font-semibold text-muted-foreground">{day}</div>
        ))}
        {Array.from({ length: offset }).map((_, i) => <div key={`pad-${i}`} />)}
        {Array.from({ length: total }).map((_, i) => {
          const date = `${month}-${pad(i + 1)}`;
          const record = byDate[date];
          return (
            <div
              key={date}
              title={`${date} · ${record ? String(record.status).replace(/_/g, " ") : "not marked"}`}
              className={cn(
                "flex aspect-square items-center justify-center rounded-md text-[12px] font-semibold ring-1 ring-inset",
                record ? DAY_STYLE[record.status] || "bg-muted text-muted-foreground ring-border" : "bg-muted/40 text-muted-foreground ring-border"
              )}
            >
              {i + 1}
            </div>
          );
        })}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border pt-3 text-[12px]">
        {LEGEND.map((item) => (
          <span key={item.status} className="inline-flex items-center gap-1.5">
            <span className={cn("h-2 w-2 rounded-full", DAY_STYLE[item.status].split(" ")[0])} />
            <span className="text-muted-foreground">{item.label}</span>
            <span className="num font-semibold">{summary[item.key]}</span>
          </span>
        ))}
        <span className="text-muted-foreground sm:ml-auto">
          Days payable <span className="num font-semibold text-foreground">{num(summary.payable)}</span>
        </span>
      </div>
    </div>
  );
}

export function StaffLedger({ rows = [], totals }) {
  return (
    <TableCard
      title="Salary ledger"
      subtitle="Earned from salary, attendance and added earnings, less what has been paid"
      action={
        <div className="text-right">
          <p className="eyebrow">Total due</p>
          <p className={`num font-display text-2xl ${totals.due > 0 ? "text-clay" : ""}`}>{inr(totals.due)}</p>
        </div>
      }
    >
      <table className="w-full min-w-[560px] text-left">
        <thead>
          <tr className="border-y border-border bg-muted/40 text-[11px] text-muted-foreground">
            <th className="px-5 py-2.5 font-semibold">Month</th>
            <th className="px-5 py-2.5 text-right font-semibold">Days</th>
            <th className="px-5 py-2.5 text-right font-semibold">Earned</th>
            <th className="px-5 py-2.5 text-right font-semibold">Paid</th>
            <th className="px-5 py-2.5 text-right font-semibold">Due</th>
            <th className="hidden px-5 py-2.5 font-semibold md:table-cell">Sheet</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((row) => (
            <tr key={row.month}>
              <td className="px-5 py-3 text-[13px] font-medium">{formatMonth(row.month)}</td>
              <td className="num px-5 py-3 text-right text-[13px] text-muted-foreground">{num(row.days)}</td>
              <td className="num px-5 py-3 text-right text-[13px]">{inr(row.earned)}</td>
              <td className="num px-5 py-3 text-right text-[13px] text-muted-foreground">{inr(row.paid)}</td>
              <td className={`num px-5 py-3 text-right text-[13px] font-semibold ${row.due > 0 ? "text-clay" : ""}`}>{inr(row.due)}</td>
              <td className="hidden px-5 py-3 md:table-cell">
                {row.sheet ? <StatusPill label={row.sheet.status || "draft"} /> : <span className="text-[12px] text-muted-foreground">—</span>}
              </td>
            </tr>
          ))}
          <tr className="bg-muted/30">
            <td className="px-5 py-3 text-[13px] font-semibold">Total</td>
            <td className="px-5 py-3" />
            <td className="num px-5 py-3 text-right text-[13px] font-semibold">{inr(totals.earned)}</td>
            <td className="num px-5 py-3 text-right text-[13px] font-semibold">{inr(totals.paid)}</td>
            <td className={`num px-5 py-3 text-right text-[13px] font-semibold ${totals.due > 0 ? "text-clay" : ""}`}>{inr(totals.due)}</td>
            <td className="hidden px-5 py-3 md:table-cell" />
          </tr>
        </tbody>
      </table>
    </TableCard>
  );
}

export function StaffEarningsPanel({ staff, earnings = [], onChanged }) {
  const [open, setOpen] = useState(false);
  const total = earnings.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  return (
    <>
      <TableCard
        title="Extra earnings"
        subtitle={earnings.length ? `${inr(total)} added on top of salary` : "Overtime, bonus and other earnings, paid or not"}
        action={<Button className="gap-1.5" onClick={() => setOpen(true)} disabled={!staff?.id}><Plus className="h-4 w-4" /> Add earning</Button>}
      >
        {earnings.length === 0 ? (
          <p className="px-5 py-10 text-center text-xs text-muted-foreground">No extra earnings added yet.</p>
        ) : (
          <table className="w-full min-w-[560px] text-left">
            <thead>
              <tr className="border-y border-border bg-muted/40 text-[11px] text-muted-foreground">
                <th className="px-5 py-2.5 font-semibold">Date</th>
                <th className="px-5 py-2.5 font-semibold">Type</th>
                <th className="px-5 py-2.5 font-semibold">For month</th>
                <th className="px-5 py-2.5 font-semibold">Details</th>
                <th className="px-5 py-2.5 text-right font-semibold">Amount</th>
                <th className="px-5 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {earnings.map((e) => (
                <tr key={e.id}>
                  <td className="num px-5 py-3 text-[13px]">{formatDate(e.date)}</td>
                  <td className="px-5 py-3"><StatusPill label={e.type || "other"} tone="blue" /></td>
                  <td className="px-5 py-3 text-[13px] text-muted-foreground">{e.month ? formatMonth(e.month) : "—"}</td>
                  <td className="px-5 py-3 text-[12px] text-muted-foreground">{[e.hours ? `${num(e.hours)} hours${e.rate ? ` × ${inr(e.rate)}` : ""}` : "", e.notes].filter(Boolean).join(" · ") || "—"}</td>
                  <td className="num px-5 py-3 text-right text-[13px] font-semibold">{inr(e.amount)}</td>
                  <td className="px-3 py-1.5"><div className="flex justify-end"><DeleteButton entity="StaffEarning" id={e.id} label="earning" onDeleted={onChanged} /></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </TableCard>
      <StaffEarningDialog open={open} onOpenChange={setOpen} staff={staff} onSaved={onChanged} />
    </>
  );
}

export function StaffPaymentsPanel({ staff, payroll = [], payments = [], onChanged }) {
  const [open, setOpen] = useState(false);
  const rows = useMemo(() => {
    const fromSheets = payroll
      .filter((p) => p.status === "paid")
      .map((p) => ({ key: `sheet-${p.id}`, date: p.paid_date || `${p.month}-01`, month: p.month, type: "salary", mode: "—", reference: "Payroll sheet", amount: Number(p.net_pay) || 0 }));
    const fromLedger = payments.map((p) => ({
      key: `pay-${p.id}`, id: p.id, date: p.date || `${p.month || ""}-01`, month: p.month, type: p.type || "other", mode: p.mode || "—", reference: p.reference || "—", amount: Number(p.amount) || 0,
    }));
    return [...fromSheets, ...fromLedger].sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }, [payroll, payments]);
  const total = rows.reduce((sum, row) => sum + row.amount, 0);

  return (
    <>
      <TableCard
        title="Payments"
        subtitle={rows.length ? `${inr(total)} paid in total` : "Nothing paid yet"}
        action={
          <Button className="gap-1.5" onClick={() => setOpen(true)} disabled={!staff?.id}>
            <Plus className="h-4 w-4" /> Add payment
          </Button>
        }
      >
        {rows.length === 0 ? (
          <p className="px-5 py-10 text-center text-xs text-muted-foreground">No salary or extra payments recorded for {staff?.name || "this staff member"} yet.</p>
        ) : (
          <table className="w-full min-w-[620px] text-left">
            <thead>
              <tr className="border-y border-border bg-muted/40 text-[11px] text-muted-foreground">
                <th className="px-5 py-2.5 font-semibold">Date</th>
                <th className="px-5 py-2.5 font-semibold">Type</th>
                <th className="px-5 py-2.5 font-semibold">For month</th>
                <th className="hidden px-5 py-2.5 font-semibold md:table-cell">Mode</th>
                <th className="hidden px-5 py-2.5 font-semibold lg:table-cell">Reference</th>
                <th className="px-5 py-2.5 text-right font-semibold">Amount</th>
                <th className="px-5 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((row) => (
                <tr key={row.key}>
                  <td className="num px-5 py-3 text-[13px]">{formatDate(row.date)}</td>
                  <td className="px-5 py-3"><StatusPill label={row.type} tone={row.type === "salary" ? "green" : row.type === "advance" ? "amber" : "blue"} /></td>
                  <td className="px-5 py-3 text-[13px] text-muted-foreground">{row.month ? formatMonth(row.month) : "—"}</td>
                  <td className="hidden px-5 py-3 text-[13px] capitalize text-muted-foreground md:table-cell">{row.mode}</td>
                  <td className="hidden px-5 py-3 text-[12px] text-muted-foreground lg:table-cell">{row.reference}</td>
                  <td className="num px-5 py-3 text-right text-[13px] font-semibold">{inr(row.amount)}</td>
                  <td className="px-3 py-1.5">
                    <div className="flex justify-end">
                      {row.id ? <DeleteButton entity="StaffPayment" id={row.id} label="payment" onDeleted={onChanged} /> : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </TableCard>
      <StaffPaymentDialog open={open} onOpenChange={setOpen} staff={staff} onSaved={onChanged} />
    </>
  );
}
