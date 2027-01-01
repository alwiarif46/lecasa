// Owner only: approve payouts with PIN, see payout history, manage payees and payment links.
import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Banknote, Plus, RefreshCw, ShieldCheck, Landmark, Smartphone, Check, X, KeyRound } from "lucide-react";
import { toast } from "sonner";

import { IS_REMOTE, pay } from "@/api/remote";
import { page } from "@/routes/root";
import { PageHeader, TableCard, EmptyState, Field } from "@/components/common/small";
import StatusPill from "@/components/common/StatusPill";
import Picker from "@/components/common/Picker";
import FormDialog from "@/components/common/FormDialog";
import useCollection from "@/hooks/useCollection";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { currentMonth, formatDate, inr } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useCommissionData } from "@/components/commissions/Commissions";

export const PaymentsRoute = page("/payments", PaymentsPage);

const PROVIDER = { razorpay: "Razorpay", payu: "PayU" };
const STATUS_TONE = { awaiting_approval: "amber", sending: "blue", processing: "blue", processed: "green", failed: "red", reversed: "red", rejected: "gray" };
const PURPOSES = ["salary", "advance", "contractor", "commission", "vendor", "refund", "other"].map((v) => ({ value: v, label: v[0].toUpperCase() + v.slice(1) }));
const statusLabel = (s) => ({ awaiting_approval: "Waiting for you", sending: "Sending", processing: "With the bank", processed: "Paid", failed: "Failed", reversed: "Reversed", rejected: "Cancelled" })[s] || s;

function PaymentsPage() {
  const payouts = useCollection("Payout", { sort: "-created_date", limit: 500 });
  const payees = useCollection("Payee", { sort: "name", limit: 2000 });
  const links = useCollection("PaymentLink", { sort: "-created_date", limit: 200 });
  const [cfg, setCfg] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState("");
  const reload = () => [payouts, payees, links].forEach((c) => c.reload());

  useEffect(() => {
    if (IS_REMOTE) pay("pay_config").then(setCfg).catch(() => setCfg(null));
  }, []);

  if (!IS_REMOTE) {
    return (
      <div>
        <PageHeader eyebrow="Costs" title="Payments" description="Collect from clients by Razorpay or PayU links, and pay salaries, contractors and suppliers to their bank or UPI." />
        <EmptyState icon={Banknote} title="Works on the live site" description="Payments need the server and your gateway keys. This preview keeps data in the browser only." />
      </div>
    );
  }

  const waiting = payouts.items.filter((p) => p.status === "awaiting_approval");
  const history = payouts.items.filter((p) => p.status !== "awaiting_approval");
  const inFlight = history.some((p) => p.status === "processing");
  const sync = async (what) => {
    setBusy(what);
    try {
      const r = await pay(what === "payouts" ? "payout_sync" : "pay_link_sync");
      toast.success(`Checked ${r.checked} ${what === "payouts" ? "payout" : "link"}${r.checked === 1 ? "" : "s"}`);
      reload();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy("");
    }
  };
  const reject = async (p) => {
    try {
      await pay("payout_cancel", { id: p.id, reason: "Cancelled by owner" });
      toast.success("Payout cancelled");
      reload();
    } catch (err) {
      toast.error(err.message);
    }
  };
  const gw = cfg ? ["razorpay", "payu"].map((p) => ({ p, links: cfg[p].links, payouts: cfg[p].payouts, mode: cfg[p].mode })) : [];

  return (
    <div>
      <PageHeader
        eyebrow="Costs"
        title="Payments"
        description="Money in from clients through payment links, and money out to staff, contractors and suppliers. Every payout waits for your PIN."
        actions={<Button className="gap-1.5" onClick={() => setDialog({ type: "payout" })} disabled={!payees.items.length}><Banknote className="h-4 w-4" /> New payout</Button>}
      />

      {cfg ? (
        <div className="mb-5 flex flex-wrap gap-2 text-[12px]">
          {gw.map((g) => (
            <span key={g.p} className={cn("rounded-full px-3 py-1.5 ring-1 ring-inset", g.links || g.payouts ? "bg-card ring-border" : "bg-muted text-muted-foreground ring-transparent")}>
              <b>{PROVIDER[g.p]}</b> · links {g.links ? "on" : "off"} · payouts {g.payouts ? "on" : "off"}{g.links || g.payouts ? ` · ${g.mode}` : ""}
            </span>
          ))}
          <span className="rounded-full bg-card px-3 py-1.5 ring-1 ring-inset ring-border">Daily payout limit {inr(cfg.daily_payout_limit)}</span>
        </div>
      ) : null}

      <TableCard title="Waiting for your approval" subtitle={waiting.length ? `${waiting.length} payout${waiting.length === 1 ? "" : "s"} · ${inr(waiting.reduce((s, p) => s + Number(p.amount || 0), 0))}` : "Nothing to approve"}>
        {!waiting.length ? (
          <p className="border-t border-border px-5 py-6 text-center text-[13px] text-muted-foreground">Payout requests from you, Claude or the team appear here. Nothing is sent until you approve with your PIN.</p>
        ) : (
          <ul className="divide-y divide-border border-t border-border">
            {waiting.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold">{inr(p.amount)} to {p.payee_name}</p>
                  <p className="text-[12px] text-muted-foreground">{p.purpose}{p.month ? ` · ${p.month}` : ""} · {p.mode} by {PROVIDER[p.provider]} · asked by {p.requested_by}{p.note ? ` · ${p.note}` : ""}</p>
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" className="gap-1" onClick={() => reject(p)}><X className="h-4 w-4" /> Cancel</Button>
                  <Button className="gap-1" onClick={() => setDialog({ type: "approve", payout: p })}><ShieldCheck className="h-4 w-4" /> Approve and send</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </TableCard>

      <div className="mt-6">
        <TableCard title="Payouts" subtitle={`${history.length} sent or tried`} action={inFlight ? <Button variant="outline" className="gap-1.5" onClick={() => sync("payouts")} disabled={!!busy}><RefreshCw className="h-4 w-4" /> {busy === "payouts" ? "Checking…" : "Check status"}</Button> : null}>
          {!history.length ? (
            <p className="border-t border-border px-5 py-6 text-center text-[13px] text-muted-foreground">No payouts yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-[13px]">
                <thead>
                  <tr className="border-y border-border bg-muted/40 text-[11px] text-muted-foreground">
                    <th className="px-5 py-2.5 font-semibold">Payee</th>
                    <th className="px-5 py-2.5 font-semibold">For</th>
                    <th className="px-5 py-2.5 text-right font-semibold">Amount</th>
                    <th className="px-5 py-2.5 font-semibold">Status</th>
                    <th className="px-5 py-2.5 font-semibold">Bank ref</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {history.map((p) => (
                    <tr key={p.id} className="align-top">
                      <td className="px-5 py-3"><p className="font-semibold">{p.payee_name}</p><p className="text-[12px] text-muted-foreground">{formatDate(p.approved_at || p.created_date, { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone })} · {PROVIDER[p.provider]} {p.mode}</p></td>
                      <td className="px-5 py-3">{p.purpose}{p.month ? ` · ${p.month}` : ""}{p.note ? <p className="text-[12px] text-muted-foreground">{p.note}</p> : null}</td>
                      <td className="num px-5 py-3 text-right font-semibold">{inr(p.amount)}</td>
                      <td className="px-5 py-3"><StatusPill label={statusLabel(p.status)} tone={STATUS_TONE[p.status]} />{p.failure_reason ? <p className="mt-1 max-w-[220px] text-[12px] text-rose-600 dark:text-rose-400">{p.failure_reason}</p> : null}</td>
                      <td className="num px-5 py-3 text-[12px]">{p.utr || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </TableCard>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <TableCard title="Payees" subtitle="Bank accounts and UPI IDs money goes to" action={<Button variant="outline" className="gap-1.5" onClick={() => setDialog({ type: "payee" })}><Plus className="h-4 w-4" /> Add payee</Button>}>
          {!payees.items.length ? (
            <p className="border-t border-border px-5 py-6 text-center text-[13px] text-muted-foreground">Add your staff, contractors and suppliers' bank or UPI details.</p>
          ) : (
            <ul className="divide-y divide-border border-t border-border">
              {payees.items.map((p) => (
                <li key={p.id} className={cn("flex items-center justify-between gap-2 px-5 py-2.5", p.active === false && "opacity-50")}>
                  <span className="flex min-w-0 items-center gap-3">
                    {p.method === "upi" ? <Smartphone className="h-4 w-4 shrink-0 text-muted-foreground" /> : <Landmark className="h-4 w-4 shrink-0 text-muted-foreground" />}
                    <span className="min-w-0">
                      <span className="block truncate text-[14px] font-medium">{p.name}</span>
                      <span className="block text-[12px] text-muted-foreground">{p.method === "upi" ? p.vpa : `A/c ••••${p.account_last4} · ${p.ifsc}`} · {p.ref_type}</span>
                    </span>
                  </span>
                  <span className="flex gap-1">
                    <Button variant="outline" size="sm" onClick={() => setDialog({ type: "payout", payee: p })} disabled={p.active === false}>Pay</Button>
                    <Button variant="ghost" size="sm" onClick={() => setDialog({ type: "payee", record: p })}>Edit</Button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </TableCard>

        <TableCard title="Payment links" subtitle="Links sent to clients for invoices" action={links.items.some((l) => ["created", "partially_paid"].includes(l.status)) ? <Button variant="outline" className="gap-1.5" onClick={() => sync("links")} disabled={!!busy}><RefreshCw className="h-4 w-4" /> {busy === "links" ? "Checking…" : "Check"}</Button> : null}>
          {!links.items.length ? (
            <p className="border-t border-border px-5 py-6 text-center text-[13px] text-muted-foreground">Open an invoice and tap Razorpay link or PayU link.</p>
          ) : (
            <ul className="divide-y divide-border border-t border-border">
              {links.items.map((l) => (
                <li key={l.id} className="flex items-center justify-between gap-2 px-5 py-2.5">
                  <span className="min-w-0">
                    <Link to="/invoices/$invoiceId" params={{ invoiceId: l.invoice_id }} className="block truncate text-[14px] font-medium hover:underline">{l.invoice_number} · {l.party_name}</Link>
                    <span className="block text-[12px] text-muted-foreground">{PROVIDER[l.provider]} · {inr(l.amount)}{l.amount_recorded ? ` · ${inr(l.amount_recorded)} received` : ""}</span>
                  </span>
                  <StatusPill label={l.status.replace(/_/g, " ")} tone={{ created: "blue", partially_paid: "amber", paid: "green" }[l.status] || "gray"} />
                </li>
              ))}
            </ul>
          )}
        </TableCard>
      </div>

      <p className="mt-6 flex items-start gap-2 text-[12px] text-muted-foreground"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" /> Account numbers are stored encrypted and never shown again; only the last 4 digits appear. Successful payouts are added to the staff ledger, contractor payments or expenses automatically.</p>

      <PayeeDialog open={dialog?.type === "payee"} onOpenChange={(o) => !o && setDialog(null)} record={dialog?.record} onSaved={reload} />
      <PayoutDialog open={dialog?.type === "payout"} onOpenChange={(o) => !o && setDialog(null)} payees={payees.items.filter((p) => p.active !== false)} preset={dialog?.payee} cfg={cfg} onSaved={reload} />
      <ApproveDialog open={dialog?.type === "approve"} onOpenChange={(o) => !o && setDialog(null)} payout={dialog?.payout} onDone={reload} />
    </div>
  );
}

function PayeeDialog({ open, onOpenChange, record, onSaved }) {
  const staff = useCollection("Staff", { sort: "name", limit: 2000 });
  const contractors = useCollection("Contractor", { sort: "name", limit: 2000 });
  const suppliers = useCollection("Supplier", { sort: "name", limit: 2000 });
  const blank = { ref_type: "staff", ref_id: "", name: "", account_name: "", method: "bank", account_number: "", ifsc: "", vpa: "", phone: "", email: "", active: true };
  const [form, setForm] = useState(blank);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (open) setForm(record ? { ...blank, ...record, account_number: "" } : blank);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, record]);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const list = form.ref_type === "staff" ? staff.items : form.ref_type === "contractor" ? contractors.items : form.ref_type === "supplier" ? suppliers.items : [];
  const pick = (id) => {
    const hit = list.find((x) => x.id === id);
    setForm((f) => ({ ...f, ref_id: id, name: f.name || hit?.name || "", phone: f.phone || hit?.phone || "" }));
  };
  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payee = { id: record?.id, name: form.name, account_name: form.account_name, method: form.method, phone: form.phone, email: form.email, active: form.active !== false };
      if (form.ref_type !== "other" && form.ref_id && (!record || record.ref_id !== form.ref_id)) payee[form.ref_type] = form.ref_id;
      if (form.method === "bank") {
        payee.ifsc = form.ifsc;
        if (form.account_number) payee.account_number = form.account_number;
      } else payee.vpa = form.vpa;
      await pay("payee_save", { payee });
      toast.success(record ? "Payee updated" : "Payee added");
      onOpenChange(false);
      onSaved?.();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <FormDialog open={open} onOpenChange={onOpenChange} onSubmit={submit} submitting={saving} title={record ? "Edit payee" : "Add payee"} description="Where the money goes. Account numbers are encrypted and never shown again.">
      <div className="grid grid-cols-2 gap-4">
        {!record ? (
          <>
            <Field label="Who is this">
              <Picker id="pe-type" value={form.ref_type} onChange={(v) => setForm((f) => ({ ...f, ref_type: v, ref_id: "" }))} options={[{ value: "staff", label: "Staff" }, { value: "contractor", label: "Contractor" }, { value: "supplier", label: "Supplier" }, { value: "other", label: "Other" }]} />
            </Field>
            {form.ref_type !== "other" ? <Field label="Person or firm"><Picker id="pe-ref" value={form.ref_id} onChange={pick} placeholder="Choose" options={list.map((x) => ({ value: x.id, label: x.name }))} /></Field> : <div />}
          </>
        ) : null}
        <Field label="Payee name" className="col-span-2"><Input id="pe-name" value={form.name} onChange={set("name")} /></Field>
        <Field label="Pay to" className="col-span-2">
          <div className="grid grid-cols-2 gap-2">
            {[["bank", "Bank account", Landmark], ["upi", "UPI ID", Smartphone]].map(([v, l, I]) => (
              <button key={v} type="button" aria-pressed={form.method === v} onClick={() => setForm((f) => ({ ...f, method: v }))} className={cn("flex min-h-[44px] items-center justify-center gap-2 rounded-lg border text-[13px]", form.method === v ? "border-clay bg-clay/10 font-semibold" : "border-border hover:bg-muted")}>
                <I className="h-4 w-4" /> {l}
              </button>
            ))}
          </div>
        </Field>
        {form.method === "bank" ? (
          <>
            <Field label="Account number" hint={record?.account_last4 ? `Saved: ••••${record.account_last4}. Leave empty to keep it.` : undefined}><Input id="pe-acc" inputMode="numeric" autoComplete="off" value={form.account_number} onChange={set("account_number")} /></Field>
            <Field label="IFSC"><Input id="pe-ifsc" value={form.ifsc} onChange={set("ifsc")} placeholder="SBIN0001234" className="uppercase" /></Field>
            <Field label="Name on the account" className="col-span-2"><Input id="pe-accname" value={form.account_name} onChange={set("account_name")} /></Field>
          </>
        ) : (
          <Field label="UPI ID" className="col-span-2"><Input id="pe-vpa" value={form.vpa} onChange={set("vpa")} placeholder="name@okhdfcbank" /></Field>
        )}
        <Field label="Phone"><Input id="pe-phone" value={form.phone} onChange={set("phone")} /></Field>
        <Field label="Email"><Input id="pe-email" value={form.email} onChange={set("email")} /></Field>
        {record ? (
          <label className="col-span-2 flex min-h-[44px] items-center gap-3 rounded-lg border border-border px-3 text-[13px]">
            <input type="checkbox" checked={form.active !== false} onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))} className="h-4 w-4" /> Can be paid
          </label>
        ) : null}
      </div>
    </FormDialog>
  );
}

function PayoutDialog({ open, onOpenChange, payees, preset, cfg, onSaved }) {
  const jobs = useCollection("ContractorJob", { limit: 2000 });
  const comm = useCommissionData();
  const [form, setForm] = useState({ payee: "", amount: "", purpose: "other", month: currentMonth(), job: "", note: "", provider: "" });
  const [saving, setSaving] = useState(false);
  const providers = cfg ? ["razorpay", "payu"].filter((p) => cfg[p].payouts) : [];
  useEffect(() => {
    if (open) setForm({ payee: preset?.id || "", amount: "", purpose: preset?.ref_type === "staff" ? "salary" : preset?.ref_type === "contractor" ? "contractor" : preset?.ref_type === "supplier" ? "vendor" : "other", month: currentMonth(), job: "", note: "", provider: providers[0] || "" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, preset]);
  const pe = payees.find((p) => p.id === form.payee);
  const myJobs = useMemo(() => (pe?.ref_type === "contractor" ? jobs.items.filter((j) => j.contractor_id === pe.ref_id && j.status !== "done") : []), [pe, jobs.items]);
  const myComm = comm.rows.filter((r) => r.calc.due > 0.5 && (pe?.ref_type === "contractor" ? r.contractor_id === pe.ref_id : !r.contractor_id));
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setVal = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const submit = async (e) => {
    e.preventDefault();
    if (form.purpose === "commission" && !form.commission) return toast.error("Pick which commission this pays");
    setSaving(true);
    try {
      await pay("payout_request", { payout: { payee: form.payee, amount: Number(form.amount), purpose: form.purpose, month: ["salary", "advance"].includes(form.purpose) ? form.month : "", job: form.purpose === "commission" ? undefined : form.job || undefined, commission: form.purpose === "commission" ? form.commission : undefined, note: form.note, provider: form.provider || undefined } });
      toast.success("Payout ready. Approve it with your PIN to send.");
      onOpenChange(false);
      onSaved?.();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };
  return (
    <FormDialog open={open} onOpenChange={onOpenChange} onSubmit={submit} submitting={saving} title="New payout" description="This prepares the payment. Nothing is sent until you approve it." submitLabel="Prepare payout">
      <div className="grid grid-cols-2 gap-4">
        <Field label="Pay to" className="col-span-2"><Picker id="po-payee" value={form.payee} onChange={setVal("payee")} placeholder="Choose payee" options={payees.map((p) => ({ value: p.id, label: `${p.name} · ${p.method === "upi" ? p.vpa : `••••${p.account_last4}`}` }))} /></Field>
        <Field label="Amount (₹)"><Input id="po-amount" type="number" min="1" value={form.amount || ""} onChange={set("amount")} /></Field>
        <Field label="For"><Picker id="po-purpose" value={form.purpose} onChange={setVal("purpose")} options={PURPOSES} /></Field>
        {["salary", "advance"].includes(form.purpose) ? <Field label="Salary month"><Input id="po-month" type="month" value={form.month} onChange={set("month")} /></Field> : null}
        {form.purpose === "commission" ? (
          <Field label="Commission on" className="col-span-2">
            <Picker id="po-comm" value={form.commission || ""} onChange={(v) => { const r = myComm.find((x) => x.id === v); setForm((f) => ({ ...f, commission: v, amount: r ? String(Math.round(r.calc.due)) : f.amount })); }} placeholder={myComm.length ? "Choose" : "No commission due for this payee"} options={myComm.map((r) => ({ value: r.id, label: `${r.invoice_number} · ${r.party_name} · ${inr(r.calc.due)} due` }))} />
          </Field>
        ) : null}
        {myJobs.length && form.purpose !== "commission" ? <Field label="Against job"><Picker id="po-job" value={form.job} onChange={setVal("job")} placeholder="Any" options={myJobs.map((j) => ({ value: j.id, label: j.site_name }))} /></Field> : null}
        {providers.length > 1 ? <Field label="Send through"><Picker id="po-provider" value={form.provider} onChange={setVal("provider")} options={providers.map((p) => ({ value: p, label: PROVIDER[p] }))} /></Field> : null}
        <Field label="Note (shows on their bank statement, 30 letters)" className="col-span-2"><Input id="po-note" maxLength={30} value={form.note} onChange={set("note")} placeholder="Salary Dec 2026" /></Field>
      </div>
      {cfg && !providers.length ? <p className="mt-3 text-[12px] text-amber-700 dark:text-amber-400">No payout gateway is set up. Add RazorpayX or PayU Payouts keys in Cloudflare.</p> : null}
    </FormDialog>
  );
}

function ApproveDialog({ open, onOpenChange, payout, onDone }) {
  const [pin, setPin] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (open) setPin("");
  }, [open]);
  const submit = async (e) => {
    e.preventDefault();
    if (!/^\d{4}$/.test(pin)) return toast.error("Enter your 4-digit PIN");
    setSaving(true);
    try {
      const r = await pay("payout_approve", { id: payout.id, pin });
      if (r.status === "failed") toast.error(`Not sent: ${r.failure_reason}`);
      else toast.success(r.status === "processed" ? "Paid" : "Sent to the bank. Status updates when the bank confirms.");
      onOpenChange(false);
      onDone?.();
    } catch (err) {
      toast.error(err.message);
      setPin("");
    } finally {
      setSaving(false);
    }
  };
  if (!payout) return null;
  return (
    <FormDialog open={open} onOpenChange={onOpenChange} onSubmit={submit} submitting={saving} title="Approve and send" description={`${inr(payout.amount)} to ${payout.payee_name} by ${payout.mode} through ${PROVIDER[payout.provider]}. This cannot be undone once the bank processes it.`} submitLabel={`Send ${inr(payout.amount)}`}>
      <Field label="Your PIN">
        <span className="relative block">
          <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input id="approve-pin" type="password" inputMode="numeric" autoComplete="off" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 4))} className="h-12 pl-9 text-[16px] tracking-[0.4em]" autoFocus />
        </span>
      </Field>
      <p className="text-[12px] text-muted-foreground"><Check className="mr-1 inline h-3.5 w-3.5" />{payout.purpose}{payout.month ? ` · ${payout.month}` : ""} · asked by {payout.requested_by}</p>
    </FormDialog>
  );
}


