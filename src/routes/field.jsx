// Screens for field logins: report on own sites, and own history.
import { useMemo, useState } from "react";
import { ClipboardPen, Flag, Plus, CheckCircle2, Circle, MapPin, ChevronLeft, ChevronRight, History, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import { page } from "@/routes/root";
import { PageHeader, TableCard, EmptyState, StatCard } from "@/components/common/small";
import StatusPill from "@/components/common/StatusPill";
import { UpdateDialog, IssueDialog, PendingDialog } from "@/components/sites/SiteDialogs";
import useCollection from "@/hooks/useCollection";
import useAuth from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { currentMonth, formatDate, formatMonth, inr, todayISO } from "@/lib/format";
import { shiftMonth } from "@/lib/payroll";
import { basisOf, ledger, logAmount } from "@/lib/contractors";
import { fmtDistance } from "@/lib/geo";
import { identityOf, scopeSiteIds } from "@/lib/auth";
import { isOpenIssue, isOverdue, stageLabel } from "@/lib/sites";
import { cn } from "@/lib/utils";

export const ReportRoute = page("/report", ReportPage);
export const MyHistoryRoute = page("/my", MyHistoryPage);

const big = { limit: 5000 };

/* ---------- Report on site ---------- */

function ReportPage() {
  const { user } = useAuth();
  const me = identityOf(user);
  const today = todayISO();
  const sites = useCollection("Site", { ...big, sort: "name" });
  const team = useCollection("SiteAssignment", big);
  const jobs = useCollection("ContractorJob", big);
  const issues = useCollection("SiteIssue", big);
  const pending = useCollection("SitePending", { ...big, sort: "due_date" });
  const updates = useCollection("SiteUpdate", { ...big, sort: "-date" });
  const staff = useCollection("Staff", { ...big, sort: "name" });
  const [dialog, setDialog] = useState(null);
  const close = () => setDialog(null);
  const reload = () => [sites, issues, pending, updates].forEach((c) => c.reload());

  const scope = scopeSiteIds(user, team.items, jobs.items);
  const mine = sites.items.filter((s) => scope.has(s.id) && s.status !== "completed");

  const tick = async (p) => {
    await base44.entities.SitePending.update(p.id, p.done ? { done: false, done_date: "", done_by: "" } : { done: true, done_date: today, done_by: me?.name || "" });
    toast.success(p.done ? "Marked not done" : "Marked done");
    pending.reload();
  };

  if (!me) return <EmptyState icon={MapPin} title="No field profile" description="This login is not linked to a staff member or contractor." />;

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader eyebrow="Sites" title="Report on site" description="Post today's progress, raise anything that is stopping work, and tick pending items you closed." />
      {!mine.length ? (
        <EmptyState icon={MapPin} title="No site assigned" description="Ask the office to assign you to a site." />
      ) : (
        <div className="space-y-4">
          {mine.map((s) => {
            const open = issues.items.filter((i) => i.site_id === s.id && isOpenIssue(i));
            const todo = pending.items.filter((p) => p.site_id === s.id && !p.done);
            const myLast = updates.items.find((u) => u.site_id === s.id && u.staff_id === me.id);
            const postedToday = myLast?.date === today;
            return (
              <div key={s.id} className="panel overflow-hidden">
                <div className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[17px] font-semibold">{s.name}</p>
                      <p className="text-[12px] text-muted-foreground">{[s.address, s.city].filter(Boolean).join(", ")} · {stageLabel(s.stage)}</p>
                    </div>
                    <span className="num font-display text-[24px] leading-none">{Math.round(Number(s.progress) || 0)}%</span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-clay" style={{ width: `${Math.min(100, Number(s.progress) || 0)}%` }} /></div>
                  <p className={cn("mt-2 text-[12px]", postedToday ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400")}>
                    {postedToday ? "You posted today's update" : myLast ? `Your last update: ${formatDate(myLast.date)}` : "You have not posted an update here yet"}
                  </p>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    <Button className="h-12 flex-col gap-0.5 px-1 text-[12px] sm:flex-row sm:gap-1.5 sm:text-[14px]" onClick={() => setDialog({ type: "update", site: s })}><ClipboardPen className="h-4 w-4" /> Update</Button>
                    <Button variant="outline" className="h-12 flex-col gap-0.5 px-1 text-[12px] sm:flex-row sm:gap-1.5 sm:text-[14px]" onClick={() => setDialog({ type: "issue", site: s })}><Flag className="h-4 w-4" /> Issue</Button>
                    <Button variant="outline" className="h-12 flex-col gap-0.5 px-1 text-[12px] sm:flex-row sm:gap-1.5 sm:text-[14px]" onClick={() => setDialog({ type: "pending", site: s })}><Plus className="h-4 w-4" /> Pending</Button>
                  </div>
                </div>

                {open.length ? (
                  <div className="border-t border-border px-4 py-3">
                    <p className="text-[12px] font-semibold text-muted-foreground">Open issues</p>
                    <ul className="mt-1.5 space-y-1.5">
                      {open.map((i) => (
                        <li key={i.id} className="flex items-start gap-2 text-[13px]">
                          <AlertTriangle className={cn("mt-0.5 h-4 w-4 shrink-0", i.blocking ? "text-rose-600" : "text-amber-600")} />
                          <span>{i.blocking ? <b>Blocking: </b> : null}{i.title}{i.assigned_staff_name ? <span className="text-muted-foreground"> · with {i.assigned_staff_name}</span> : null}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                <div className="border-t border-border px-4 py-3">
                  <p className="text-[12px] font-semibold text-muted-foreground">Pending at this site ({todo.length})</p>
                  {!todo.length ? (
                    <p className="mt-1 text-[13px] text-muted-foreground">Nothing pending.</p>
                  ) : (
                    <ul className="mt-1">
                      {todo.map((p) => (
                        <li key={p.id}>
                          <button type="button" onClick={() => tick(p)} className="flex min-h-[44px] w-full items-center gap-3 rounded-md px-1 text-left text-[14px] hover:bg-muted" aria-label={`Mark ${p.title} done`}>
                            {p.done ? <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" /> : <Circle className="h-5 w-5 shrink-0 text-muted-foreground" />}
                            <span className="min-w-0 flex-1">
                              <span className="block">{p.title}</span>
                              <span className={cn("block text-[12px]", isOverdue(p, today) ? "font-semibold text-rose-600 dark:text-rose-400" : "text-muted-foreground")}>
                                {p.owner_staff_name || "No one responsible"}{p.due_date ? ` · due ${formatDate(p.due_date)}` : ""}
                              </span>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <UpdateDialog open={dialog?.type === "update"} onOpenChange={close} site={dialog?.site} staff={staff.items} reporter={me} onSaved={reload} />
      <IssueDialog open={dialog?.type === "issue"} onOpenChange={close} site={dialog?.site} sites={mine} staff={staff.items} reporter={me} onSaved={reload} />
      <PendingDialog open={dialog?.type === "pending"} onOpenChange={close} site={dialog?.site} staff={staff.items} onSaved={reload} />
    </div>
  );
}

/* ---------- My history ---------- */

function MyHistoryPage() {
  const { user } = useAuth();
  const me = identityOf(user);
  const [month, setMonth] = useState(currentMonth());
  const range = { $gte: `${month}-01`, $lte: `${month}-31` };
  const checkins = useCollection("SiteCheckin", { ...big, query: { person_id: me?.id || "-", date: range }, sort: "-at" });
  const attendance = useCollection("Attendance", { ...big, query: { staff_id: me?.type === "staff" ? me.id : "-", date: range }, sort: "-date" });
  const jobs = useCollection("ContractorJob", { ...big, query: { contractor_id: me?.type === "contractor" ? me.id : "-" } });
  const logs = useCollection("ContractorLog", { ...big, query: { contractor_id: me?.type === "contractor" ? me.id : "-" }, sort: "-date" });
  const pays = useCollection("ContractorPayment", { ...big, query: { contractor_id: me?.type === "contractor" ? me.id : "-" }, sort: "-date" });

  const byDay = useMemo(() => {
    const g = {};
    checkins.items.forEach((c) => (g[c.date] ||= []).push(c));
    return Object.entries(g).sort((a, b) => b[0].localeCompare(a[0]));
  }, [checkins.items]);

  if (!me) return <EmptyState icon={History} title="No field profile" description="This login is not linked to a staff member or contractor." />;

  const present = attendance.items.filter((a) => a.status === "present").length;
  const half = attendance.items.filter((a) => a.status === "half_day").length;
  const away = checkins.items.filter((c) => c.within === false).length;
  const all = ledger(jobs.items, logs.items, pays.items);
  const monthLogs = logs.items.filter((l) => String(l.date).startsWith(month));
  const monthPays = pays.items.filter((p) => String(p.date).startsWith(month));
  const jobOf = Object.fromEntries(jobs.items.map((j) => [j.id, j]));

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader eyebrow="Me" title="My history" description={me.type === "contractor" ? "Your check-ins, work logged and payments." : "Your check-ins and attendance."} />

      <div className="mb-4 flex items-center justify-between gap-2">
        <Button variant="outline" size="icon" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft className="h-4 w-4" /></Button>
        <p className="font-semibold">{formatMonth(month)}</p>
        <Button variant="outline" size="icon" aria-label="Next month" disabled={month >= currentMonth()} onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight className="h-4 w-4" /></Button>
      </div>

      {me.type === "staff" ? (
        <div className="grid grid-cols-3 gap-3">
          <StatCard label="Present" value={present} hint="days" />
          <StatCard label="Half days" value={half} />
          <StatCard label="Away check-ins" value={away} tone={away ? "clay" : undefined} />
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-3">
          <StatCard label="Earned" value={inr(all.earned)} hint="all jobs" />
          <StatCard label="Paid" value={inr(all.paid)} />
          <StatCard label={all.due < 0 ? "Advance" : "Due to you"} value={inr(Math.abs(all.due))} tone={all.due > 0 ? "clay" : undefined} />
        </div>
      )}

      <div className="mt-6">
        <TableCard title="Check-ins" subtitle={`${checkins.items.length} this month`}>
          {!byDay.length ? (
            <p className="border-t border-border px-5 py-6 text-center text-[13px] text-muted-foreground">No check-ins this month.</p>
          ) : (
            <ul className="divide-y divide-border border-t border-border">
              {byDay.map(([date, rows]) => (
                <li key={date} className="px-5 py-3">
                  <p className="text-[13px] font-semibold">{formatDate(date)}</p>
                  {[...rows].reverse().map((c) => (
                    <p key={c.id} className="mt-0.5 flex flex-wrap justify-between gap-2 text-[13px]">
                      <span>{c.kind === "in" ? "In" : "Out"} <span className="num">{c.time}</span> · {c.site_name}</span>
                      <span className={cn("num", c.within === false ? "font-semibold text-rose-600 dark:text-rose-400" : "text-muted-foreground")}>{fmtDistance(c.distance_m)}</span>
                    </p>
                  ))}
                </li>
              ))}
            </ul>
          )}
        </TableCard>
      </div>

      {me.type === "contractor" ? (
        <>
          <div className="mt-6">
            <TableCard title="Work logged" subtitle={`${inr(monthLogs.reduce((s, l) => s + (jobOf[l.job_id] ? logAmount(jobOf[l.job_id], l) : Number(l.amount) || 0), 0))} this month`}>
              {!monthLogs.length ? (
                <p className="border-t border-border px-5 py-6 text-center text-[13px] text-muted-foreground">No work logged this month.</p>
              ) : (
                <ul className="divide-y divide-border border-t border-border">
                  {monthLogs.map((l) => {
                    const j = jobOf[l.job_id];
                    const qty = j?.basis === "sqft" ? `${l.sqft} sqft` : j?.basis === "fixed" ? `${l.percent}% done` : `${l.days} day${Number(l.days) === 1 ? "" : "s"}`;
                    return (
                      <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 text-[13px]">
                        <span><b>{formatDate(l.date)}</b> · {l.site_name} · {qty}{j ? <span className="text-muted-foreground"> ({basisOf(j.basis).label})</span> : null}</span>
                        <span className="num font-semibold">{inr(j ? logAmount(j, l) : l.amount)}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </TableCard>
          </div>
          <div className="mt-6">
            <TableCard title="Payments received" subtitle={`${inr(monthPays.reduce((s, p) => s + (Number(p.amount) || 0), 0))} this month`}>
              {!monthPays.length ? (
                <p className="border-t border-border px-5 py-6 text-center text-[13px] text-muted-foreground">No payments this month.</p>
              ) : (
                <ul className="divide-y divide-border border-t border-border">
                  {monthPays.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 text-[13px]">
                      <span><b>{formatDate(p.date)}</b> · {p.site_name || "General"} <StatusPill label={p.type === "advance" ? "Advance" : "Payment"} tone={p.type === "advance" ? "blue" : "green"} className="ml-1" /></span>
                      <span className="num font-semibold">{inr(p.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </TableCard>
          </div>
        </>
      ) : (
        <div className="mt-6">
          <TableCard title="Attendance" subtitle={`${attendance.items.length} days marked`}>
            {!attendance.items.length ? (
              <p className="border-t border-border px-5 py-6 text-center text-[13px] text-muted-foreground">No attendance marked this month.</p>
            ) : (
              <ul className="divide-y divide-border border-t border-border">
                {attendance.items.map((a) => (
                  <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 text-[13px]">
                    <span><b>{formatDate(a.date)}</b>{a.check_in ? <span className="num text-muted-foreground"> · {a.check_in}{a.check_out ? ` to ${a.check_out}` : ""}</span> : null}</span>
                    <StatusPill label={String(a.status).replace(/_/g, " ")} />
                  </li>
                ))}
              </ul>
            )}
          </TableCard>
        </div>
      )}
    </div>
  );
}


