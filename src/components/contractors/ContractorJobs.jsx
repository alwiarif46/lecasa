// Contractor jobs table, used on the site page and the contractor profile.
import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Plus, IndianRupee, ClipboardPen, Pencil } from "lucide-react";
import { TableCard } from "@/components/common/small";
import StatusPill from "@/components/common/StatusPill";
import { JobDialog, WorkLogDialog, ContractorPaymentDialog } from "@/components/contractors/ContractorDialogs";
import { Button } from "@/components/ui/button";
import { inr } from "@/lib/format";
import { basisOf, jobProgress, rateText } from "@/lib/contractors";

export default function ContractorJobs({ title = "Contractors", jobs, logs, payments, contractors, sites, site, contractor, onChanged, showSite, showContractor = true, fieldView = false }) {
  // fieldView: supervisors log work but see no money and cannot hire or pay.
  const [dialog, setDialog] = useState(null);
  const close = () => setDialog(null);
  const rows = jobs.map((j) => {
    const p = jobProgress(j, logs);
    const paid = payments.filter((x) => x.job_id === j.id).reduce((s, x) => s + (Number(x.amount) || 0), 0);
    return { j, p, paid, due: p.earned - paid };
  });
  const totals = rows.reduce((t, r) => ({ earned: t.earned + r.p.earned, paid: t.paid + r.paid, due: t.due + r.due }), { earned: 0, paid: 0, due: 0 });
  const payTarget = dialog?.type === "pay" ? contractors.find((c) => c.id === dialog.job.contractor_id) : null;

  return (
    <>
      <TableCard
        title={title}
        subtitle={!rows.length ? "No contractor work yet" : fieldView ? `${rows.length} crew${rows.length === 1 ? "" : "s"}` : `${inr(totals.earned)} earned · ${inr(totals.paid)} paid · ${inr(totals.due)} due`}
        action={fieldView ? null : <Button variant="outline" className="gap-1.5" onClick={() => setDialog({ type: "job" })}><Plus className="h-4 w-4" /> {site ? "Hire contractor" : "Add job"}</Button>}
      >
        {rows.length === 0 ? (
          <p className="px-5 py-8 text-center text-[13px] text-muted-foreground">{site ? "Hire an outside crew by the day, per sqft or for a fixed amount." : "No jobs yet. Hire this contractor for a site."}</p>
        ) : (
          <table className={`w-full text-left ${fieldView ? "min-w-[480px]" : "min-w-[720px]"}`}>
            <thead>
              <tr className="border-y border-border bg-muted/40 text-[11px] text-muted-foreground">
                <th className="px-5 py-2.5 font-semibold">{showContractor ? "Contractor" : "Site"}</th>
                <th className="px-5 py-2.5 font-semibold">Paid by</th>
                <th className="px-5 py-2.5 font-semibold">Done</th>
                {fieldView ? null : <th className="px-5 py-2.5 text-right font-semibold">Earned</th>}
                {fieldView ? null : <th className="px-5 py-2.5 text-right font-semibold">Paid</th>}
                {fieldView ? null : <th className="px-5 py-2.5 text-right font-semibold">Due</th>}
                <th className="px-5 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map(({ j, p, paid, due }) => (
                <tr key={j.id} className="align-top hover:bg-muted/40">
                  <td className="px-5 py-3">
                    {showContractor && fieldView ? (
                      <span className="text-[14px] font-semibold">{j.contractor_name}</span>
                    ) : showContractor ? (
                      <Link to="/contractors/$contractorId" params={{ contractorId: j.contractor_id }} className="text-[14px] font-semibold hover:underline">{j.contractor_name}</Link>
                    ) : (
                      <Link to="/sites/$siteId" params={{ siteId: j.site_id }} className="text-[14px] font-semibold hover:underline">{j.site_name}</Link>
                    )}
                    {showSite && showContractor ? <p className="text-[12px] text-muted-foreground">{j.site_name}</p> : null}
                    {j.scope ? <p className="mt-0.5 text-[12px] text-muted-foreground">{j.scope}</p> : null}
                    {j.status === "done" ? <StatusPill label="Finished" tone="gray" className="mt-1" /> : null}
                  </td>
                  <td className="px-5 py-3 text-[13px]">
                    <p className="font-medium">{basisOf(j.basis).label}</p>
                    {fieldView ? null : <p className="num text-[12px] text-muted-foreground">{rateText(j)}</p>}
                  </td>
                  <td className="px-5 py-3 text-[13px]">
                    <p className="num">{p.doneLabel}</p>
                    {p.pct !== null ? (
                      <div className="mt-1.5 h-1.5 w-24 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-clay" style={{ width: `${p.pct}%` }} /></div>
                    ) : null}
                  </td>
                  {fieldView ? null : <><td className="num px-5 py-3 text-right text-[13px]">{inr(p.earned)}</td>
                  <td className="num px-5 py-3 text-right text-[13px] text-muted-foreground">{inr(paid)}</td>
                  <td className={`num px-5 py-3 text-right text-[13px] font-semibold ${due > 0 ? "text-clay" : due < 0 ? "text-sky-700 dark:text-sky-400" : ""}`}>
                    {inr(due)}
                    {due < 0 ? <p className="text-[11px] font-medium">advance</p> : null}
                  </td></>}
                  <td className="px-3 py-2">
                    <div className="flex justify-end gap-1">
                      {j.status !== "done" ? <Button variant="outline" className="h-9 gap-1 px-2.5" onClick={() => setDialog({ type: "log", job: j })}><ClipboardPen className="h-4 w-4" /> Log</Button> : null}
                      {fieldView ? null : <Button variant="outline" className="h-9 gap-1 px-2.5" onClick={() => setDialog({ type: "pay", job: j, due })}><IndianRupee className="h-4 w-4" /> Pay</Button>}
                      {fieldView ? null : <button type="button" onClick={() => setDialog({ type: "job", job: j })} aria-label="Edit job" className="rounded-md p-2 text-muted-foreground hover:bg-muted"><Pencil className="h-4 w-4" /></button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </TableCard>
      <JobDialog open={dialog?.type === "job"} onOpenChange={close} record={dialog?.job} site={site} contractor={contractor} sites={sites} contractors={contractors} onSaved={onChanged} />
      <WorkLogDialog open={dialog?.type === "log"} onOpenChange={close} job={dialog?.job} logs={logs} hideMoney={fieldView} onSaved={onChanged} />
      <ContractorPaymentDialog open={dialog?.type === "pay"} onOpenChange={close} contractor={payTarget} job={dialog?.job} jobs={jobs} due={dialog?.due} onSaved={onChanged} />
    </>
  );
}
