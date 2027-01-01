// Outside contractors: list with balances, and each contractor's profile.
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Plus, Hammer, ArrowLeft, Pencil, IndianRupee, Wallet, AlertCircle, Phone, ClipboardPen } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { page } from "@/routes/root";
import { PageHeader, TableCard, EmptyState, SearchField, StatCard } from "@/components/common/small";
import StatusPill from "@/components/common/StatusPill";
import DeleteButton from "@/components/common/DeleteButton";
import ContractorJobs from "@/components/contractors/ContractorJobs";
import { ContractorDialog, ContractorPaymentDialog, WorkLogDialog } from "@/components/contractors/ContractorDialogs";
import useCollection from "@/hooks/useCollection";
import { Button } from "@/components/ui/button";
import { currentMonth, formatDate, inr } from "@/lib/format";
import { basisOf, ledger, logAmount } from "@/lib/contractors";
import { CommissionTable, useCommissionData, commissionTotals } from "@/components/commissions/Commissions";

export const ContractorsRoute = page("/contractors", ContractorsPage);
export const ContractorProfileRoute = page("/contractors/$contractorId", ContractorProfilePage);

export function useContractorData() {
  const big = { limit: 5000 };
  const contractors = useCollection("Contractor", { ...big, sort: "name" });
  const jobs = useCollection("ContractorJob", big);
  const logs = useCollection("ContractorLog", { ...big, sort: "-date" });
  const payments = useCollection("ContractorPayment", { ...big, sort: "-date" });
  const sites = useCollection("Site", { ...big, sort: "name" });
  const reload = () => [contractors, jobs, logs, payments, sites].forEach((c) => c.reload());
  return {
    contractors: contractors.items, jobs: jobs.items, logs: logs.items, payments: payments.items, sites: sites.items,
    loading: contractors.loading || jobs.loading, reload,
  };
}

/* ---------- List ---------- */

function ContractorsPage() {
  const d = useContractorData();
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);

  const rows = useMemo(
    () =>
      d.contractors.map((c) => {
        const jobs = d.jobs.filter((j) => j.contractor_id === c.id);
        const l = ledger(jobs, d.logs, d.payments.filter((p) => p.contractor_id === c.id));
        const activeJobs = jobs.filter((j) => j.status !== "done");
        return { c, jobs, activeJobs, ...l };
      }),
    [d.contractors, d.jobs, d.logs, d.payments]
  );
  const filtered = rows.filter(({ c, activeJobs }) => {
    const q = search.trim().toLowerCase();
    return !q || [c.name, c.firm, c.trade, c.phone, ...activeJobs.map((j) => j.site_name)].filter(Boolean).join(" ").toLowerCase().includes(q);
  });
  const totalDue = rows.reduce((s, r) => s + Math.max(0, r.due), 0);
  const working = rows.filter((r) => r.activeJobs.length).length;
  const month = currentMonth();
  const monthCost = d.logs.filter((l) => String(l.date).startsWith(month)).reduce((s, l) => s + (Number(l.amount) || logAmount(d.jobs.find((j) => j.id === l.job_id), l)), 0);

  return (
    <>
      <PageHeader
        eyebrow="Sites"
        title="Contractors"
        description="Outside crews you hire by the day, per sqft or for a fixed amount, and what you owe them."
        actions={
          <>
            <Button variant="outline" className="gap-1.5" onClick={() => setLogOpen(true)} disabled={!d.jobs.length}><ClipboardPen className="h-4 w-4" /> Log work</Button>
            <Button className="gap-1.5" onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Add contractor</Button>
          </>
        }
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Working now" value={working} hint={`${rows.length} contractors on file`} icon={Hammer} />
        <StatCard label="Total due" value={inr(totalDue)} hint="Earned but not yet paid" icon={AlertCircle} tone={totalDue ? "clay" : undefined} />
        <StatCard label="Work this month" value={inr(monthCost)} hint="Value of work logged this month" icon={Wallet} />
      </div>
      <div className="mb-4 mt-6 flex justify-end"><SearchField value={search} onChange={setSearch} placeholder="Search name, trade, site" /></div>
      <TableCard>
        {d.loading && !rows.length ? (
          <p className="px-5 py-10 text-center text-xs text-muted-foreground">Loading contractors…</p>
        ) : filtered.length === 0 ? (
          <EmptyState icon={Hammer} title={rows.length ? "No contractors match" : "No contractors yet"} description={rows.length ? "Try another name or site." : "Add the outside fitters, sealant men and transporters you hire."} action={!rows.length ? <Button onClick={() => setOpen(true)}>Add contractor</Button> : null} />
        ) : (
          <table className="w-full min-w-[680px] text-left">
            <thead>
              <tr className="border-y border-border bg-muted/40 text-[11px] text-muted-foreground">
                <th className="px-5 py-2.5 font-semibold">Contractor</th>
                <th className="px-5 py-2.5 font-semibold">Working at</th>
                <th className="px-5 py-2.5 text-right font-semibold">Earned</th>
                <th className="px-5 py-2.5 text-right font-semibold">Paid</th>
                <th className="px-5 py-2.5 text-right font-semibold">Due</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map(({ c, activeJobs, earned, paid, due }) => (
                <tr key={c.id} className="align-top hover:bg-muted/40">
                  <td className="px-5 py-3">
                    <Link to="/contractors/$contractorId" params={{ contractorId: c.id }} className="text-[14px] font-semibold hover:underline">{c.name}</Link>
                    <p className="mt-0.5 text-[12px] text-muted-foreground">{[c.trade, c.firm, c.phone].filter(Boolean).join(" · ")}</p>
                    {c.status === "inactive" ? <StatusPill label="Not using" tone="gray" className="mt-1" /> : null}
                  </td>
                  <td className="px-5 py-3 text-[13px]">
                    {activeJobs.length ? activeJobs.map((j) => (
                      <p key={j.id}><Link to="/sites/$siteId" params={{ siteId: j.site_id }} className="font-medium hover:underline">{j.site_name}</Link> <span className="text-muted-foreground">· {basisOf(j.basis).label.toLowerCase()}</span></p>
                    )) : <span className="text-muted-foreground">Not on a site</span>}
                  </td>
                  <td className="num px-5 py-3 text-right text-[13px]">{inr(earned)}</td>
                  <td className="num px-5 py-3 text-right text-[13px] text-muted-foreground">{inr(paid)}</td>
                  <td className={`num px-5 py-3 text-right text-[13px] font-semibold ${due > 0 ? "text-clay" : ""}`}>{inr(due)}{due < 0 ? <p className="text-[11px] font-medium text-sky-700 dark:text-sky-400">advance</p> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </TableCard>
      <ContractorDialog open={open} onOpenChange={setOpen} onSaved={d.reload} />
      <WorkLogDialog open={logOpen} onOpenChange={setLogOpen} jobs={d.jobs} logs={d.logs} onSaved={d.reload} />
    </>
  );
}

/* ---------- Profile ---------- */

function ContractorProfilePage() {
  const { contractorId } = ContractorProfileRoute.useParams();
  const navigate = useNavigate();
  const d = useContractorData();
  const comm = useCommissionData();
  const [edit, setEdit] = useState(false);
  const [pay, setPay] = useState(false);
  const [c, setC] = useState(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    base44.entities.Contractor.get(contractorId).then(setC).catch(() => setMissing(true));
  }, [contractorId, d.contractors]);

  if (missing) {
    return (
      <div className="py-20 text-center">
        <p className="font-heading text-lg">Contractor not found</p>
        <Button asChild variant="outline" className="mt-5"><Link to="/contractors">Back to contractors</Link></Button>
      </div>
    );
  }
  if (!c) return <p className="py-20 text-center text-xs text-muted-foreground">Loading…</p>;

  const jobs = d.jobs.filter((j) => j.contractor_id === c.id);
  const payments = d.payments.filter((p) => p.contractor_id === c.id);
  const logs = d.logs.filter((l) => l.contractor_id === c.id);
  const l = ledger(jobs, d.logs, payments);
  const myCommission = comm.rows.filter((r) => r.contractor_id === c.id);
  const ct = commissionTotals(myCommission);

  return (
    <>
      <PageHeader
        eyebrow="Contractor"
        title={c.name}
        description={[c.trade, c.firm, c.team_size ? `crew of ${c.team_size}` : ""].filter(Boolean).join(" · ") || undefined}
        actions={
          <>
            <Button asChild variant="outline" className="gap-1.5"><Link to="/contractors"><ArrowLeft className="h-4 w-4" /> All contractors</Link></Button>
            <Button variant="outline" className="gap-1.5" onClick={() => setEdit(true)}><Pencil className="h-4 w-4" /> Edit</Button>
            <Button className="gap-1.5" onClick={() => setPay(true)}><IndianRupee className="h-4 w-4" /> Pay</Button>
          </>
        }
      />
      {c.phone ? <p className="-mt-4 mb-6 flex items-center gap-1.5 text-[13px] text-muted-foreground"><Phone className="h-3.5 w-3.5" /> {c.phone}</p> : null}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Earned" value={inr(l.earned)} hint="Work logged across all sites" icon={IndianRupee} />
        <StatCard label="Paid" value={inr(l.paid)} hint="Payments and advances" icon={Wallet} />
        <StatCard label={l.due < 0 ? "Advance with him" : "Due to him"} value={inr(Math.abs(l.due))} hint={l.due > 0 ? "Still to pay" : l.due < 0 ? "Paid ahead of work" : "Settled"} icon={AlertCircle} tone={l.due > 0 ? "clay" : undefined} />
      </div>
      <div className="mt-6">
        <ContractorJobs title="Jobs" jobs={jobs} logs={d.logs} payments={payments} contractors={d.contractors} sites={d.sites} contractor={c} showContractor={false} onChanged={d.reload} />
      </div>
      {myCommission.length ? (
        <div className="mt-6">
          <CommissionTable rows={myCommission} title={`Commission on orders he brought · ${inr(ct.due)} due`} showReferrer={false} onChanged={comm.reload} />
        </div>
      ) : null}

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <TableCard title="Work log" subtitle={`${logs.length} entries`}>
          {logs.length === 0 ? (
            <p className="px-5 py-8 text-center text-[13px] text-muted-foreground">No work logged yet.</p>
          ) : (
            <ul className="divide-y divide-border border-t border-border">
              {logs.map((x) => {
                const job = jobs.find((j) => j.id === x.job_id);
                const qty = job?.basis === "fixed" ? `${x.percent}% finished` : job?.basis === "sqft" ? `${x.sqft} sqft` : `${x.days} day${Number(x.days) === 1 ? "" : "s"}`;
                return (
                  <li key={x.id} className="flex items-start gap-3 px-5 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-[13.5px] font-medium">{qty} · {x.site_name}</p>
                      <p className="text-[12px] text-muted-foreground">{formatDate(x.date)}{x.workers ? ` · ${x.workers} workers` : ""}{x.note ? ` · ${x.note}` : ""}</p>
                    </div>
                    <span className="num text-[13px] font-semibold">{inr(x.amount || logAmount(job, x))}</span>
                    <DeleteButton entity="ContractorLog" id={x.id} label="work entry" onDeleted={d.reload} />
                  </li>
                );
              })}
            </ul>
          )}
        </TableCard>
        <TableCard title="Payments" subtitle={`${inr(l.paid)} in total`}>
          {payments.length === 0 ? (
            <p className="px-5 py-8 text-center text-[13px] text-muted-foreground">Nothing paid yet.</p>
          ) : (
            <ul className="divide-y divide-border border-t border-border">
              {payments.map((p) => (
                <li key={p.id} className="flex items-start gap-3 px-5 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-[13.5px] font-medium">{p.type === "advance" ? "Advance" : "Payment"}{p.site_name ? ` · ${p.site_name}` : ""}</p>
                    <p className="text-[12px] capitalize text-muted-foreground">{formatDate(p.date)} · {p.mode}{p.reference ? ` · ${p.reference}` : ""}</p>
                  </div>
                  <span className="num text-[13px] font-semibold">{inr(p.amount)}</span>
                  <DeleteButton entity="ContractorPayment" id={p.id} label="payment" onDeleted={d.reload} />
                </li>
              ))}
            </ul>
          )}
        </TableCard>
      </div>
      {c.notes ? <p className="panel mt-6 p-5 text-[13px] text-muted-foreground">{c.notes}</p> : null}
      <div className="mt-6 flex justify-end">
        <DeleteButton entity="Contractor" id={c.id} label="contractor" description="Removes the contractor card. Jobs, work log and payments stay on the sites." onDeleted={() => navigate({ to: "/contractors" })} />
      </div>
      <ContractorDialog open={edit} onOpenChange={setEdit} record={c} onSaved={d.reload} />
      <ContractorPaymentDialog open={pay} onOpenChange={setPay} contractor={c} jobs={d.jobs} due={l.due} onSaved={d.reload} />
    </>
  );
}
