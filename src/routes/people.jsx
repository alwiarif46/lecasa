// Staff list, staff profile, attendance register and payroll.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Plus, HardHat, Pencil, ChevronRight, ArrowLeft, IndianRupee, Wallet, AlertCircle, CalendarCheck, CheckCheck, Check, Sparkles, UserPlus, FileDown } from "lucide-react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import { page } from "@/routes/root";
import { PageHeader, TableCard, EmptyState, SearchField, StatCard } from "@/components/common/small";
import StatusPill from "@/components/common/StatusPill";
import DeleteButton from "@/components/common/DeleteButton";
import SalaryStatementDialog from "@/components/staff/SalaryStatementDialog";
import StaffDialog from "@/components/staff/StaffDialog";
import { StaffAttendancePanel, StaffEarningsPanel, StaffLedger, StaffPaymentsPanel } from "@/components/staff/StaffPanels";
import PayrollEditDialog from "@/components/payroll/PayrollEditDialog";
import useCollection from "@/hooks/useCollection";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { currentMonth, formatDate, formatMonth, inr, num, todayISO } from "@/lib/format";
import { attendanceSummary, buildMonthlyLedger, monthlyEarning } from "@/lib/payroll";

export const StaffRoute = page("/staff", StaffPage);
export const StaffProfileRoute = page("/staff/$staffId", StaffProfilePage);
export const AttendanceRoute = page("/attendance", AttendancePage);
export const PayrollRoute = page("/payroll", PayrollPage);

const list = (p) => (Array.isArray(p) ? p : p?.items ?? []);
const iconBtn = "rounded-md p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground";
const th = "px-5 py-2.5 font-semibold";

/* ---------- Staff list ---------- */

function StaffPage() {
  const { items, loading, reload } = useCollection("Staff", { limit: 1000, sort: "name" });
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [statementOpen, setStatementOpen] = useState(false);
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((s) => [s.name, s.role, s.department, s.phone].filter(Boolean).join(" ").toLowerCase().includes(q));
  }, [items, search]);
  const active = items.filter((s) => s.status !== "inactive");
  const monthlyCost = active.reduce((sum, s) => sum + (Number(s.monthly_salary) || 0), 0);
  const add = () => {
    setEditing(null);
    setOpen(true);
  };

  return (
    <>
      <PageHeader eyebrow="People" title="Staff" description="Fabricators, fitters, helpers and office team. Open anyone to see their attendance and dues." actions={<><Button variant="outline" className="gap-1.5" onClick={() => setStatementOpen(true)} disabled={!items.length}><FileDown className="h-4 w-4" /> Salary statements</Button><Button className="gap-1.5" onClick={add}><Plus className="h-4 w-4" /> Add staff</Button></>} />
      <div className="mb-5 flex flex-wrap items-center gap-x-8 gap-y-3">
        <div><p className="eyebrow">On rolls</p><p className="num font-display text-3xl">{active.length}</p></div>
        <div className="h-8 w-px bg-border" />
        <div><p className="eyebrow">Monthly salary cost</p><p className="num font-display text-3xl">{inr(monthlyCost)}</p></div>
        <div className="w-full sm:ml-auto sm:w-auto"><SearchField value={search} onChange={setSearch} placeholder="Search staff" /></div>
      </div>
      <TableCard>
        {loading ? (
          <p className="px-5 py-10 text-center text-xs text-muted-foreground">Loading staff…</p>
        ) : filtered.length === 0 ? (
          <EmptyState icon={HardHat} title={items.length ? "No staff match your search" : "No staff yet"} description={items.length ? "Try a different name or designation." : "Add your team to mark attendance and run payroll."} action={!items.length ? <Button onClick={add}>Add staff</Button> : null} />
        ) : (
          <table className="w-full min-w-[640px] text-left">
            <thead>
              <tr className="border-y border-border bg-muted/40 text-[11px] text-muted-foreground">
                <th className={th}>Name</th>
                <th className={th}>Designation</th>
                <th className={`hidden md:table-cell ${th}`}>Phone</th>
                <th className={`hidden lg:table-cell ${th}`}>Joined</th>
                <th className={`${th} text-right`}>Salary</th>
                <th className={th}>Status</th>
                <th className={th} />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((s) => (
                <tr key={s.id} className="hover:bg-muted/40">
                  <td className="px-5 py-3">
                    <Link to="/staff/$staffId" params={{ staffId: s.id }} className="text-[13px] font-semibold hover:underline">{s.name}</Link>
                    <p className="mt-0.5 text-[12px] capitalize text-muted-foreground">{(s.employment_type || "full_time").replace("_", " ")}{s.department ? ` · ${s.department}` : ""}</p>
                  </td>
                  <td className="px-5 py-3 text-[13px] text-muted-foreground">{s.role || "—"}</td>
                  <td className="num hidden px-5 py-3 text-[13px] text-muted-foreground md:table-cell">{s.phone || "—"}</td>
                  <td className="num hidden px-5 py-3 text-[13px] text-muted-foreground lg:table-cell">{formatDate(s.join_date)}</td>
                  <td className="num px-5 py-3 text-right text-[13px] font-medium">{s.monthly_salary ? inr(s.monthly_salary) : s.daily_wage ? `${inr(s.daily_wage)}/day` : "—"}</td>
                  <td className="px-5 py-3"><StatusPill label={s.status || "active"} /></td>
                  <td className="px-3 py-1.5">
                    <div className="flex items-center justify-end">
                      <button type="button" onClick={() => { setEditing(s); setOpen(true); }} aria-label="Edit staff" className={iconBtn}><Pencil className="h-4 w-4" strokeWidth={1.7} /></button>
                      <DeleteButton entity="Staff" id={s.id} label="staff member" onDeleted={reload} />
                      <Link to="/staff/$staffId" params={{ staffId: s.id }} aria-label={`Open ${s.name}`} className={iconBtn}><ChevronRight className="h-4 w-4" /></Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </TableCard>
      <SalaryStatementDialog open={statementOpen} onOpenChange={setStatementOpen} staff={items} />
      <StaffDialog open={open} onOpenChange={setOpen} record={editing} onSaved={reload} />
    </>
  );
}

/* ---------- Staff profile ---------- */

function StaffProfilePage() {
  const { staffId } = StaffProfileRoute.useParams();
  const navigate = useNavigate();
  const [staff, setStaff] = useState(null);
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const [editOpen, setEditOpen] = useState(false);
  const [statementOpen, setStatementOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    base44.entities.Staff.get(staffId)
      .then((r) => alive && setStaff(r))
      .catch(() => alive && setStaff(null))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [staffId, version]);

  const { items: attendance } = useCollection("Attendance", { query: { staff_id: staffId }, sort: "-date", limit: 5000 });
  const { items: payroll } = useCollection("Payroll", { query: { staff_id: staffId }, sort: "-month", limit: 500 });
  const { items: payments, reload: reloadPayments } = useCollection("StaffPayment", { query: { staff_id: staffId }, sort: "-date", limit: 2000 });
  const { items: earnings, reload: reloadEarnings } = useCollection("StaffEarning", { query: { staff_id: staffId }, sort: "-date", limit: 2000 });

  const ledger = useMemo(() => (staff ? buildMonthlyLedger(staff, attendance, payroll, payments, earnings) : []), [staff, attendance, payroll, payments, earnings]);
  const totals = useMemo(() => {
    const earned = ledger.reduce((sum, row) => sum + row.earned, 0);
    const paid = ledger.reduce((sum, row) => sum + row.paid, 0);
    return { earned, paid, due: earned - paid };
  }, [ledger]);

  if (loading && !staff) return <p className="py-20 text-center text-xs text-muted-foreground">Loading staff profile…</p>;
  if (!staff) {
    return (
      <div className="py-20 text-center">
        <p className="font-heading text-lg">Staff member not found</p>
        <Button asChild variant="outline" className="mt-5"><Link to="/staff">Back to staff</Link></Button>
      </div>
    );
  }

  const month = currentMonth();
  const monthSummary = attendanceSummary(attendance.filter((a) => String(a.date || "").startsWith(month)), month, staff);
  const subtitle = [staff.role, staff.department, staff.phone].filter(Boolean).join(" · ");

  return (
    <>
      <PageHeader
        eyebrow="Staff profile"
        title={staff.name}
        description={subtitle || "Attendance, salary and payments"}
        actions={
          <>
            <Button asChild variant="outline" className="gap-1.5"><Link to="/staff"><ArrowLeft className="h-4 w-4" /> All staff</Link></Button>
            <Button variant="outline" className="gap-1.5" onClick={() => setStatementOpen(true)}><FileDown className="h-4 w-4" /> Statement</Button>
            <Button variant="outline" className="gap-1.5" onClick={() => setEditOpen(true)}><Pencil className="h-4 w-4" /> Edit</Button>
            <DeleteButton entity="Staff" id={staff.id} label="staff member" description="Their attendance and payments stay in the register but the profile is removed." onDeleted={() => navigate({ to: "/staff" })} />
          </>
        }
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total earned" value={inr(totals.earned)} hint="Salary plus bonuses and adjustments" icon={IndianRupee} />
        <StatCard label="Total paid" value={inr(totals.paid)} hint="Paid salary sheets and recorded payments" icon={Wallet} />
        <StatCard label="Total due" value={inr(totals.due)} hint={totals.due > 0 ? "Still payable to this staff member" : "Nothing pending"} icon={AlertCircle} tone={totals.due > 0 ? "clay" : undefined} />
        <StatCard label="Paid days this month" value={num(monthSummary.payable)} hint={`${num(monthSummary.days)} worked · joined ${formatDate(staff.join_date)}`} icon={CalendarCheck} />
      </div>
      <div className="mt-6"><StaffLedger rows={ledger} totals={totals} /></div>
      <div className="mt-6"><StaffEarningsPanel staff={staff} earnings={earnings} onChanged={reloadEarnings} /></div>
      <div className="mt-6"><StaffAttendancePanel staff={staff} records={attendance} /></div>
      <div className="mt-6"><StaffPaymentsPanel staff={staff} payroll={payroll} payments={payments} onChanged={reloadPayments} /></div>
      <SalaryStatementDialog open={statementOpen} onOpenChange={setStatementOpen} staff={[staff]} />
      <StaffDialog open={editOpen} onOpenChange={setEditOpen} record={staff} onSaved={() => setVersion((v) => v + 1)} />
    </>
  );
}

/* ---------- Attendance ---------- */

const OPTIONS = [
  { value: "present", label: "Present", active: "bg-emerald-600 text-white ring-emerald-600" },
  { value: "half_day", label: "Half day", active: "bg-amber-500 text-white ring-amber-500" },
  { value: "leave", label: "Leave", active: "bg-sky-600 text-white ring-sky-600" },
  { value: "absent", label: "Absent", active: "bg-rose-600 text-white ring-rose-600" },
];

function AttendancePage() {
  const { items: staff, loading: staffLoading } = useCollection("Staff", { sort: "name", limit: 1000 });
  const [date, setDate] = useState(todayISO());
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    base44.entities.Attendance.filter({ date }, { limit: 1000 })
      .then((p) => alive && setRecords(list(p)))
      .catch(() => alive && toast.error("Could not load the register"))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [date, version]);

  const activeStaff = staff.filter((s) => s.status !== "inactive" && (!s.join_date || s.join_date <= date));
  const byStaff = Object.fromEntries(records.map((r) => [r.staff_id, r]));
  const markedActive = activeStaff.filter((s) => byStaff[s.id]).length;
  const counts = Object.fromEntries(OPTIONS.map((o) => [o.value, records.filter((r) => r.status === o.value).length]));

  const mark = async (member, status) => {
    setBusy(true);
    try {
      const existing = byStaff[member.id];
      if (existing) await base44.entities.Attendance.update(existing.id, { status });
      else await base44.entities.Attendance.create({ staff_id: member.id, staff_name: member.name, date, status });
      reload();
    } catch {
      toast.error("Could not save attendance");
    } finally {
      setBusy(false);
    }
  };

  const markAllPresent = async () => {
    const missing = activeStaff.filter((s) => !byStaff[s.id]);
    if (!missing.length) return toast.info("Everyone already has a mark for this day");
    setBusy(true);
    try {
      await base44.entities.Attendance.bulkCreate(missing.map((s) => ({ staff_id: s.id, staff_name: s.name, date, status: "present" })));
      toast.success(`${missing.length} marked present`);
      reload();
    } catch {
      toast.error("Could not mark attendance");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader eyebrow="People" title="Attendance" description="Mark the shop floor in a few taps. Payroll reads from this register." actions={<Button className="gap-1.5" onClick={markAllPresent} disabled={busy || !activeStaff.length}><CheckCheck className="h-4 w-4" /> Mark all present</Button>} />
      <div className="mb-5 flex flex-wrap items-end gap-4">
        <div>
          <p className="eyebrow mb-1.5">Date</p>
          <Input id="att-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-[180px]" />
        </div>
        <div className="flex flex-wrap gap-2">
          {OPTIONS.map((o) => (
            <span key={o.value} className="inline-flex items-center gap-1.5 rounded-full bg-card px-3 py-1.5 text-[12px] ring-1 ring-inset ring-border">
              <span className="text-muted-foreground">{o.label}</span>
              <span className="num font-semibold">{counts[o.value] || 0}</span>
            </span>
          ))}
        </div>
        <div className="sm:ml-auto sm:text-right">
          <p className="eyebrow">Not marked</p>
          <p className="num font-display text-3xl">{activeStaff.length - markedActive}</p>
        </div>
      </div>
      <div className="panel overflow-hidden">
        {staffLoading || loading ? (
          <p className="px-5 py-10 text-center text-xs text-muted-foreground">Loading the register…</p>
        ) : activeStaff.length === 0 ? (
          <EmptyState icon={CalendarCheck} title="No active staff on this date" description="Add your team first, then come back to mark attendance." />
        ) : (
          <ul className="divide-y divide-border">
            {activeStaff.map((member) => {
              const current = byStaff[member.id]?.status;
              return (
                <li key={member.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                  <div className="min-w-0 flex-1">
                    <Link to="/staff/$staffId" params={{ staffId: member.id }} className="text-[14px] font-semibold hover:underline">{member.name}</Link>
                    <p className="mt-0.5 text-[12px] text-muted-foreground">{member.role || "—"}{member.department ? ` · ${member.department}` : ""}</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {OPTIONS.map((o) => (
                      <button
                        key={o.value}
                        type="button"
                        disabled={busy}
                        onClick={() => mark(member, o.value)}
                        aria-pressed={current === o.value}
                        className={cn(
                          "min-h-[40px] rounded-md px-3 text-[12px] font-semibold ring-1 ring-inset transition-colors disabled:opacity-60",
                          current === o.value ? o.active : "bg-card text-muted-foreground ring-border hover:bg-muted hover:text-foreground"
                        )}
                      >
                        {o.label}
                      </button>
                    ))}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </>
  );
}

/* ---------- Payroll ---------- */

function PayrollPage() {
  const [month, setMonth] = useState(currentMonth());
  const { items: payroll, loading, error, reload } = useCollection("Payroll", { query: { month }, sort: "staff_name", limit: 1000 });
  const { items: staff } = useCollection("Staff", { sort: "name", limit: 1000 });
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null);

  const eligible = staff.filter((s) => s.status !== "inactive" && (!s.join_date || s.join_date.slice(0, 7) <= month));
  const missing = eligible.filter((s) => !payroll.some((p) => p.staff_id === s.id));
  const total = payroll.reduce((sum, p) => sum + (Number(p.net_pay) || 0), 0);
  const paid = payroll.filter((p) => p.status === "paid");
  const paidTotal = paid.reduce((sum, p) => sum + (Number(p.net_pay) || 0), 0);

  const generate = async (members) => {
    if (!members.length) return toast.error("Add staff before generating payroll");
    setBusy(true);
    try {
      const fresh = list(await base44.entities.Payroll.filter({ month }, { limit: 1000 }));
      const todo = members.filter((m) => !fresh.some((p) => p.staff_id === m.id));
      const records = [];
      for (const member of todo) {
        const [attendance, advances] = await Promise.all([
          base44.entities.Attendance.filter({ staff_id: member.id, date: { $gte: `${month}-01`, $lte: `${month}-31` } }, { limit: 100 }),
          base44.entities.StaffPayment.filter({ staff_id: member.id, month, type: "advance" }, { limit: 100 }),
        ]);
        const mine = list(attendance);
        const summary = attendanceSummary(mine, month, member);
        const basic = monthlyEarning(member, mine, month);
        const advance = list(advances).reduce((s, p) => s + (Number(p.amount) || 0), 0);
        records.push({
          staff_id: member.id, staff_name: member.name, month, days_present: summary.days, days_payable: summary.payable,
          basic, allowances: 0, overtime_amount: 0, deductions: 0, advance, net_pay: Math.max(0, basic - advance), status: "draft",
        });
      }
      if (records.length) await base44.entities.Payroll.bulkCreate(records);
      toast.success(records.length ? `Payroll ready for ${records.length} staff · ${formatMonth(month)}` : "Payroll already generated");
      reload();
    } catch {
      toast.error("Could not generate payroll");
    } finally {
      setBusy(false);
    }
  };

  const markPaid = async (record) => {
    try {
      await base44.entities.Payroll.update(record.id, { status: "paid", paid_date: todayISO() });
      toast.success(`${record.staff_name} marked paid`);
      reload();
    } catch {
      toast.error("Could not update this record");
    }
  };

  return (
    <>
      <PageHeader
        eyebrow="People"
        title="Payroll"
        description="Salary sheets built from the attendance register, month by month. Advances recorded for the month are deducted."
        actions={
          payroll.length === 0 ? (
            <Button className="gap-1.5" onClick={() => generate(eligible)} disabled={busy || loading || !!error}><Sparkles className="h-4 w-4" /> {busy ? "Generating…" : `Generate ${formatMonth(month)}`}</Button>
          ) : missing.length ? (
            <Button variant="outline" className="gap-1.5" onClick={() => generate(missing)} disabled={busy}><UserPlus className="h-4 w-4" /> Add {missing.length} missing staff</Button>
          ) : null
        }
      />
      <div className="mb-5 flex flex-wrap items-end gap-x-8 gap-y-4">
        <div>
          <p className="eyebrow mb-1.5">Month</p>
          <Input id="pay-month" type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="w-[180px]" />
        </div>
        <div><p className="eyebrow">Net payable</p><p className="num font-display text-3xl">{inr(total)}</p></div>
        <div className="h-8 w-px bg-border" />
        <div><p className="eyebrow">Paid out</p><p className="num font-display text-3xl">{inr(paidTotal)}</p></div>
        <div className="h-8 w-px bg-border" />
        <div><p className="eyebrow">Pending</p><p className="num font-display text-3xl">{payroll.length - paid.length}</p></div>
      </div>
      <TableCard title={`Salary sheet · ${formatMonth(month)}`} subtitle={payroll.length ? `${payroll.length} staff on this run` : "Not generated yet"}>
        {loading ? (
          <p className="px-5 py-10 text-center text-xs text-muted-foreground">Loading payroll…</p>
        ) : error ? (
          <p className="px-5 py-10 text-center text-xs text-destructive">Could not load payroll. Reload before generating.</p>
        ) : payroll.length === 0 ? (
          <EmptyState icon={Wallet} title={`No payroll for ${formatMonth(month)}`} description="Generate the month to pull paid days from attendance and pay from each staff member's salary or daily wage." action={<Button onClick={() => generate(eligible)} disabled={busy}>{busy ? "Generating…" : "Generate payroll"}</Button>} />
        ) : (
          <table className="w-full min-w-[760px] text-left">
            <thead>
              <tr className="border-y border-border bg-muted/40 text-[11px] text-muted-foreground">
                <th className={th}>Staff</th>
                <th className={`${th} text-right`}>Paid days</th>
                <th className={`${th} text-right`}>Basic</th>
                <th className={`${th} text-right`}>Additions</th>
                <th className={`${th} text-right`}>Deductions</th>
                <th className={`${th} text-right`}>Net pay</th>
                <th className={th}>Status</th>
                <th className={th} />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {payroll.map((p) => (
                <tr key={p.id} className="hover:bg-muted/40">
                  <td className="px-5 py-3 text-[13px] font-semibold">
                    <Link to="/staff/$staffId" params={{ staffId: p.staff_id }} className="hover:underline">{p.staff_name}</Link>
                  </td>
                  <td className="num px-5 py-3 text-right text-[13px] text-muted-foreground">{num(p.days_payable)}</td>
                  <td className="num px-5 py-3 text-right text-[13px]">{inr(p.basic)}</td>
                  <td className="num px-5 py-3 text-right text-[13px] text-muted-foreground">{inr((Number(p.allowances) || 0) + (Number(p.overtime_amount) || 0))}</td>
                  <td className="num px-5 py-3 text-right text-[13px] text-muted-foreground">{inr((Number(p.deductions) || 0) + (Number(p.advance) || 0))}</td>
                  <td className="num px-5 py-3 text-right text-[13px] font-semibold">{inr(p.net_pay)}</td>
                  <td className="px-5 py-3"><StatusPill label={p.status || "draft"} /></td>
                  <td className="px-3 py-1.5">
                    <div className="flex items-center justify-end">
                      {p.status !== "paid" ? (
                        <>
                          <button type="button" onClick={() => setEditing(p)} aria-label="Adjust pay" className={iconBtn}><Pencil className="h-4 w-4" strokeWidth={1.7} /></button>
                          <button type="button" onClick={() => markPaid(p)} aria-label="Mark paid" className="rounded-md p-2 text-muted-foreground hover:bg-emerald-50 hover:text-emerald-700"><Check className="h-4 w-4" strokeWidth={2} /></button>
                          <DeleteButton entity="Payroll" id={p.id} label="salary sheet" description="Removes this draft so it can be generated again." onDeleted={reload} />
                        </>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </TableCard>
      <PayrollEditDialog open={!!editing} onOpenChange={(v) => !v && setEditing(null)} record={editing} onSaved={reload} />
    </>
  );
}
