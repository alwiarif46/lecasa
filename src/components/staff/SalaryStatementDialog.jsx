// Download salary statements between two dates, for one employee or everyone.
import { useEffect, useState } from "react";
import { FileDown, FileSpreadsheet } from "lucide-react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import { Field } from "@/components/common/small";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { todayISO } from "@/lib/format";
import { salaryStatement } from "@/lib/salaryStatement";
import { exportSalaryCsv, exportSalaryPdf } from "@/lib/staffExport";
import { cn } from "@/lib/utils";

const rowsOf = (p) => (Array.isArray(p) ? p : p?.items ?? []);

function presets(today) {
  const [y, m] = today.split("-").map(Number);
  const iso = (d) => d.toISOString().slice(0, 10);
  const fy = m >= 4 ? y : y - 1;
  return [
    { label: "All time", from: "", to: today },
    { label: "This month", from: `${today.slice(0, 7)}-01`, to: today },
    { label: "Last month", from: iso(new Date(Date.UTC(y, m - 2, 1))), to: iso(new Date(Date.UTC(y, m - 1, 0))) },
    { label: `FY ${String(fy).slice(2)}-${String(fy + 1).slice(2)}`, from: `${fy}-04-01`, to: today },
    { label: `Year ${y - 1}`, from: `${y - 1}-01-01`, to: `${y - 1}-12-31` },
  ];
}

async function load(staff) {
  const get = (entity, sort) => base44.entities[entity].filter({ staff_id: staff.id }, { sort, limit: 5000 }).then(rowsOf);
  const [attendance, payroll, payments, earnings] = await Promise.all([get("Attendance", "-date"), get("Payroll", "-month"), get("StaffPayment", "-date"), get("StaffEarning", "-date")]);
  return { staff, attendance, payroll, payments, earnings };
}

/** staff: the employees to include. Inactive ones with nothing to show in the period are left out. */
export default function SalaryStatementDialog({ open, onOpenChange, staff = [] }) {
  const today = todayISO();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState(today);
  const [busy, setBusy] = useState("");
  useEffect(() => {
    if (!open) return;
    setFrom("");
    setTo(todayISO());
  }, [open]);

  const download = async (kind) => {
    const end = to || today;
    if (from && from > end) return toast.error("The From date is after the To date");
    setBusy(kind);
    try {
      const list = [];
      for (const s of staff) {
        const statement = salaryStatement({ ...(await load(s)), from, to: end });
        if (staff.length === 1 || s.status !== "inactive" || statement.rows.length || statement.opening) list.push(statement);
      }
      if (!list.length) return toast.error("There is nobody to include");
      (kind === "pdf" ? exportSalaryPdf : exportSalaryCsv)(list, { from, to: end });
      toast.success(list.length === 1 ? `Statement downloaded for ${list[0].staff.name}` : `Statements downloaded for ${list.length} employees`);
      onOpenChange(false);
    } catch {
      toast.error("Could not make the statement. Nothing was downloaded.");
    } finally {
      setBusy("");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Salary statement</DialogTitle>
          <DialogDescription>{staff.length === 1 ? `${staff[0].name} · earned, paid and balance` : "All employees in one file. In the PDF, each one starts on a new page."}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Period">
          {presets(today).map((x) => {
            const on = x.from === from && x.to === to;
            return (
              <button key={x.label} type="button" aria-pressed={on} onClick={() => { setFrom(x.from); setTo(x.to); }} className={cn("rounded-full border px-3 py-1.5 text-[12.5px] font-semibold transition-colors", on ? "border-foreground bg-foreground text-background" : "border-border text-muted-foreground hover:text-foreground")}>{x.label}</button>
            );
          })}
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field label="From" hint="Empty means from the beginning"><Input id="ss-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
          <Field label="To"><Input id="ss-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" className="gap-1.5" disabled={!!busy || !staff.length} onClick={() => download("csv")}><FileSpreadsheet className="h-4 w-4" /> {busy === "csv" ? "Preparing…" : "Excel"}</Button>
          <Button className="gap-1.5" disabled={!!busy || !staff.length} onClick={() => download("pdf")}><FileDown className="h-4 w-4" /> {busy === "pdf" ? "Preparing…" : "PDF"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
