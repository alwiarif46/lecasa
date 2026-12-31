import { useEffect, useState } from "react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import FormDialog from "@/components/common/FormDialog";
import { Field } from "@/components/common/small";
import Picker from "@/components/common/Picker";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { inr, todayISO } from "@/lib/format";
import { PAY_BASIS, TRADES, basisOf, jobProgress, logAmount, rateText } from "@/lib/contractors";
import { cn } from "@/lib/utils";

const fail = (err, what) => toast.error(err?.code === "quota" ? "Storage is full. Move to the shared database to keep adding." : `Could not save this ${what}`);

/* ---------- Contractor ---------- */

const BLANK = { name: "", firm: "", trade: "Fitter", phone: "", team_size: "", default_basis: "day", default_rate: "", id_proof: "", status: "active", notes: "" };

export function ContractorDialog({ open, onOpenChange, record, onSaved }) {
  const [form, setForm] = useState(BLANK);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (open) setForm(record ? { ...BLANK, ...record } : BLANK);
  }, [open, record]);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setVal = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return toast.error("Contractor name is required");
    setSaving(true);
    try {
      const payload = { ...form, name: form.name.trim(), team_size: Number(form.team_size) || 0, default_rate: Number(form.default_rate) || 0 };
      const saved = record?.id ? await base44.entities.Contractor.update(record.id, payload) : await base44.entities.Contractor.create(payload);
      toast.success(record?.id ? "Contractor updated" : "Contractor added");
      onOpenChange(false);
      onSaved?.(saved);
    } catch (err) {
      fail(err, "contractor");
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} onSubmit={submit} submitting={saving} title={record?.id ? "Edit contractor" : "Add contractor"} description="An outside person or crew you hire for site work, not on your payroll." wide>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Contractor name"><Input id="con-name" value={form.name} onChange={set("name")} placeholder="Rafiq Dar" /></Field>
        <Field label="Firm or crew name"><Input id="con-firm" value={form.firm} onChange={set("firm")} placeholder="Optional" /></Field>
        <Field label="Trade"><Picker value={form.trade} onChange={setVal("trade")} options={TRADES} /></Field>
        <Field label="Phone"><Input id="con-phone" value={form.phone} onChange={set("phone")} /></Field>
        <Field label="Usual crew size"><Input id="con-team" type="number" min="0" value={form.team_size} onChange={set("team_size")} /></Field>
        <Field label="ID proof"><Input id="con-id" value={form.id_proof} onChange={set("id_proof")} placeholder="Aadhaar last 4, PAN" /></Field>
        <Field label="Usual pay basis"><Picker value={form.default_basis} onChange={setVal("default_basis")} options={PAY_BASIS} /></Field>
        <Field label={`Usual ${basisOf(form.default_basis).rateLabel.toLowerCase()}`}><Input id="con-rate" type="number" min="0" value={form.default_rate} onChange={set("default_rate")} /></Field>
        <Field label="Status"><Picker value={form.status} onChange={setVal("status")} options={[{ value: "active", label: "Active" }, { value: "inactive", label: "Not using" }]} /></Field>
        <Field label="Notes"><Textarea id="con-notes" value={form.notes} onChange={set("notes")} rows={2} /></Field>
      </div>
    </FormDialog>
  );
}

/* ---------- Job (a contractor's work at one site) ---------- */

export function JobDialog({ open, onOpenChange, record, site, contractor, sites = [], contractors = [], onSaved }) {
  const blank = () => ({
    site_id: site?.id || "",
    contractor_id: contractor?.id || "",
    basis: contractor?.default_basis || "day",
    rate: contractor?.default_rate || "",
    planned_qty: "",
    scope: "",
    start_date: todayISO(),
    status: "active",
  });
  const [form, setForm] = useState(blank);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (open) setForm(record ? { ...blank(), ...record } : blank());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, record, site?.id, contractor?.id]);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setVal = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const pickContractor = (id) => {
    const c = contractors.find((x) => x.id === id);
    setForm((f) => ({ ...f, contractor_id: id, basis: record ? f.basis : c?.default_basis || f.basis, rate: record ? f.rate : c?.default_rate || f.rate }));
  };
  const basis = basisOf(form.basis);
  const estimate = form.basis === "fixed" ? Number(form.rate) || 0 : (Number(form.rate) || 0) * (Number(form.planned_qty) || 0);

  const submit = async (e) => {
    e.preventDefault();
    if (!form.site_id) return toast.error("Pick the site");
    if (!form.contractor_id) return toast.error("Pick the contractor");
    if (!(Number(form.rate) > 0)) return toast.error(`Enter the ${basis.rateLabel.toLowerCase()}`);
    setSaving(true);
    try {
      const payload = {
        ...form,
        rate: Number(form.rate) || 0,
        planned_qty: form.basis === "fixed" ? 0 : Number(form.planned_qty) || 0,
        site_name: sites.find((s) => s.id === form.site_id)?.name || site?.name || "",
        contractor_name: contractors.find((c) => c.id === form.contractor_id)?.name || contractor?.name || "",
      };
      if (record?.id) await base44.entities.ContractorJob.update(record.id, payload);
      else await base44.entities.ContractorJob.create(payload);
      toast.success(record?.id ? "Job updated" : `${payload.contractor_name} hired for ${payload.site_name}`);
      onOpenChange(false);
      onSaved?.();
    } catch (err) {
      fail(err, "job");
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} onSubmit={submit} submitting={saving} title={record?.id ? "Edit contractor job" : "Hire contractor for a site"} description="Agree the work and how it is paid." submitLabel={record?.id ? "Save" : "Hire"}>
      <div className="grid grid-cols-2 gap-4">
        {!site ? <Field label="Site" className="col-span-2"><Picker value={form.site_id} onChange={setVal("site_id")} placeholder="Choose site" options={sites.filter((s) => s.status !== "completed").map((s) => ({ value: s.id, label: s.name }))} /></Field> : null}
        {!contractor ? <Field label="Contractor" className="col-span-2"><Picker value={form.contractor_id} onChange={pickContractor} placeholder={contractors.length ? "Choose contractor" : "Add a contractor first"} options={contractors.filter((c) => c.status !== "inactive").map((c) => ({ value: c.id, label: `${c.name}${c.trade ? ` · ${c.trade}` : ""}` }))} /></Field> : null}
        <Field label="Work" className="col-span-2"><Input id="job-scope" value={form.scope} onChange={set("scope")} placeholder="Fix 24 windows, floors 3 to 5" /></Field>
        <div className="col-span-2">
          <p className="mb-1.5 text-[12.5px] font-semibold">Paid by</p>
          <div className="grid grid-cols-3 gap-1.5">
            {PAY_BASIS.map((b) => (
              <button key={b.value} type="button" onClick={() => setVal("basis")(b.value)} aria-pressed={form.basis === b.value} className={cn("min-h-[44px] rounded-md px-2 text-[13px] font-semibold ring-1 ring-inset", form.basis === b.value ? "bg-primary text-primary-foreground ring-primary" : "bg-card text-muted-foreground ring-border hover:bg-muted")}>
                {b.label}
              </button>
            ))}
          </div>
        </div>
        <Field label={basis.rateLabel}><Input id="job-rate" type="number" min="0" value={form.rate} onChange={set("rate")} /></Field>
        {form.basis !== "fixed" ? <Field label={basis.qtyLabel} hint="Optional, for progress and estimate"><Input id="job-qty" type="number" min="0" value={form.planned_qty} onChange={set("planned_qty")} /></Field> : <Field label="Start date"><Input id="job-start" type="date" value={form.start_date} onChange={set("start_date")} /></Field>}
        {form.basis !== "fixed" ? <Field label="Start date"><Input id="job-start2" type="date" value={form.start_date} onChange={set("start_date")} /></Field> : null}
        <Field label="Status"><Picker value={form.status} onChange={setVal("status")} options={[{ value: "active", label: "Working" }, { value: "done", label: "Finished" }]} /></Field>
        {estimate ? <p className="col-span-2 rounded-lg bg-muted/60 px-3 py-2.5 text-[13px]"><span className="text-muted-foreground">Expected cost: </span><span className="num font-semibold">{inr(estimate)}</span></p> : null}
      </div>
    </FormDialog>
  );
}

/* ---------- Work log ---------- */

export function WorkLogDialog({ open, onOpenChange, job, jobs = [], logs = [], hideMoney = false, onSaved }) {
  const [jobId, setJobId] = useState("");
  const [form, setForm] = useState({ date: todayISO(), days: "1", sqft: "", percent: "", workers: "", note: "" });
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (open) {
      setJobId(job?.id || "");
      setForm({ date: todayISO(), days: "1", sqft: "", percent: "", workers: "", note: "" });
    }
  }, [open, job]);
  const current = jobs.find((j) => j.id === jobId) || job;
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const progress = current ? jobProgress(current, logs) : null;
  const amount = current ? logAmount(current, form) : 0;

  const submit = async (e) => {
    e.preventDefault();
    if (!current) return toast.error("Pick the job");
    const qty = current.basis === "fixed" ? Number(form.percent) : current.basis === "sqft" ? Number(form.sqft) : Number(form.days);
    if (!(qty > 0)) return toast.error(current.basis === "fixed" ? "Enter how much more is finished, in %" : current.basis === "sqft" ? "Enter sqft done" : "Enter days worked");
    if (current.basis === "fixed" && progress.pct + qty > 100) return toast.error(`Only ${100 - progress.pct}% left on this job`);
    setSaving(true);
    try {
      await base44.entities.ContractorLog.create({
        job_id: current.id, contractor_id: current.contractor_id, contractor_name: current.contractor_name, site_id: current.site_id, site_name: current.site_name,
        date: form.date,
        days: current.basis === "day" ? Number(form.days) : 0,
        sqft: current.basis === "sqft" ? Number(form.sqft) : 0,
        percent: current.basis === "fixed" ? Number(form.percent) : 0,
        workers: Number(form.workers) || 0,
        amount,
        note: form.note.trim(),
      });
      toast.success(hideMoney ? "Work logged" : `Logged · ${inr(amount)} earned`);
      onOpenChange(false);
      onSaved?.();
    } catch (err) {
      fail(err, "work entry");
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} onSubmit={submit} submitting={saving} title="Log contractor work" description={current ? `${current.contractor_name} · ${current.site_name} · ${rateText(current)}` : "Record work done"} submitLabel="Log work">
      <div className="grid grid-cols-2 gap-4">
        {!job ? <Field label="Job" className="col-span-2"><Picker value={jobId} onChange={setJobId} placeholder="Choose job" options={jobs.filter((j) => j.status !== "done").map((j) => ({ value: j.id, label: `${j.contractor_name} · ${j.site_name} · ${rateText(j)}` }))} /></Field> : null}
        <Field label="Date"><Input id="log-date" type="date" value={form.date} onChange={set("date")} /></Field>
        {current?.basis === "sqft" ? (
          <Field label="Sqft done"><Input id="log-sqft" type="number" min="0" value={form.sqft} onChange={set("sqft")} /></Field>
        ) : current?.basis === "fixed" ? (
          <Field label="More finished (%)" hint={`${progress.pct}% done so far`}><Input id="log-pct" type="number" min="0" max="100" value={form.percent} onChange={set("percent")} /></Field>
        ) : (
          <Field label="Days" hint="0.5 for half a day"><Input id="log-days" type="number" min="0" value={form.days} onChange={set("days")} /></Field>
        )}
        <Field label="Workers in crew"><Input id="log-workers" type="number" min="0" value={form.workers} onChange={set("workers")} placeholder="Optional" /></Field>
        <Field label="Note" className="col-span-2"><Textarea id="log-note" value={form.note} onChange={set("note")} rows={2} placeholder="Floor 3 windows fixed" /></Field>
        {current && !hideMoney ? (
          <p className="col-span-2 rounded-lg bg-muted/60 px-3 py-2.5 text-[13px]">
            <span className="text-muted-foreground">This entry earns </span><span className="num font-semibold">{inr(amount)}</span>
            <span className="text-muted-foreground"> · job total so far {inr(progress.earned)}</span>
          </p>
        ) : null}
      </div>
    </FormDialog>
  );
}

/* ---------- Payment ---------- */

const MODES = [
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI" },
  { value: "bank", label: "Bank transfer" },
  { value: "cheque", label: "Cheque" },
];

export function ContractorPaymentDialog({ open, onOpenChange, contractor, job, jobs = [], due, onSaved }) {
  const blank = () => ({ amount: due > 0 ? String(due) : "", date: todayISO(), mode: "cash", type: "payment", job_id: job?.id || "", reference: "", notes: "" });
  const [form, setForm] = useState(blank);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (open) setForm(blank());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, contractor?.id, job?.id]);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setVal = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const mine = jobs.filter((j) => j.contractor_id === contractor?.id);

  const submit = async (e) => {
    e.preventDefault();
    if (!(Number(form.amount) > 0)) return toast.error("Enter the amount paid");
    setSaving(true);
    try {
      const j = mine.find((x) => x.id === form.job_id);
      await base44.entities.ContractorPayment.create({
        ...form, amount: Number(form.amount), contractor_id: contractor.id, contractor_name: contractor.name,
        job_id: form.job_id === "none" ? "" : form.job_id, site_id: j?.site_id || "", site_name: j?.site_name || "",
      });
      toast.success(`Paid ${inr(form.amount)} to ${contractor.name}`);
      onOpenChange(false);
      onSaved?.();
    } catch (err) {
      fail(err, "payment");
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} onSubmit={submit} submitting={saving} title="Pay contractor" description={contractor ? `${contractor.name}${due ? ` · ${inr(due)} due` : ""}` : ""} submitLabel="Record payment">
      <div className="grid grid-cols-2 gap-4">
        <Field label="Amount (₹)"><Input id="cp-amount" type="number" min="0" value={form.amount} onChange={set("amount")} autoFocus /></Field>
        <Field label="Date"><Input id="cp-date" type="date" value={form.date} onChange={set("date")} /></Field>
        <Field label="Type"><Picker value={form.type} onChange={setVal("type")} options={[{ value: "payment", label: "Payment for work" }, { value: "advance", label: "Advance" }]} /></Field>
        <Field label="Mode"><Picker value={form.mode} onChange={setVal("mode")} options={MODES} /></Field>
        {!job && mine.length ? <Field label="For job" className="col-span-2"><Picker value={form.job_id} onChange={setVal("job_id")} placeholder="Any job (overall balance)" options={[{ value: "none", label: "Any job (overall balance)" }, ...mine.map((j) => ({ value: j.id, label: `${j.site_name} · ${rateText(j)}` }))]} /></Field> : null}
        <Field label="Reference" className="col-span-2"><Input id="cp-ref" value={form.reference} onChange={set("reference")} placeholder="UTR / voucher no." /></Field>
      </div>
    </FormDialog>
  );
}
