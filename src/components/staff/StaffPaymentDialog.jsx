import { useEffect, useState } from "react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import FormDialog from "@/components/common/FormDialog";
import { Field } from "@/components/common/small";
import Picker from "@/components/common/Picker";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { currentMonth, todayISO } from "@/lib/format";

const TYPES = [
  { value: "salary", label: "Salary" },
  { value: "advance", label: "Advance" },
  { value: "bonus", label: "Bonus" },
  { value: "overtime", label: "Overtime" },
  { value: "reimbursement", label: "Reimbursement" },
  { value: "other", label: "Other" },
];
const MODES = [
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI" },
  { value: "bank", label: "Bank transfer" },
  { value: "cheque", label: "Cheque" },
];
const blank = () => ({ amount: "", date: todayISO(), type: "salary", mode: "bank", month: currentMonth(), reference: "", notes: "" });

export default function StaffPaymentDialog({ open, onOpenChange, staff, onSaved }) {
  const [form, setForm] = useState(blank);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setForm(blank());
  }, [open]);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const setVal = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  const submit = async (e) => {
    e.preventDefault();
    if (!staff?.id) return;
    if (!(Number(form.amount) > 0)) {
      toast.error("Enter the amount paid");
      return;
    }
    setSaving(true);
    try {
      await base44.entities.StaffPayment.create({
        staff_id: staff.id, staff_name: staff.name, amount: Number(form.amount) || 0, date: form.date, type: form.type,
        mode: form.mode, month: form.month, reference: form.reference, notes: form.notes,
      });
      toast.success("Payment recorded");
      onOpenChange(false);
      onSaved?.();
    } catch {
      toast.error("Could not record this payment");
    } finally {
      setSaving(false);
    }
  };

  const hint = {
    salary: "Counts as salary paid out for that month.",
    advance: "Reduces what is due. Payroll deducts it automatically.",
    bonus: "Counts as paid. Settles the same kind of extra earning for that month, and anything beyond it is added to earnings.",
    overtime: "Counts as paid. Settles the same kind of extra earning for that month, and anything beyond it is added to earnings.",
    reimbursement: "Counts as paid. Settles the same kind of extra earning for that month, and anything beyond it is added to earnings.",
    other: "Counts as paid. Settles the same kind of extra earning for that month, and anything beyond it is added to earnings.",
  }[form.type];

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} onSubmit={submit} submitting={saving} title="Record a payment" description={staff ? `${staff.name} · anything paid beyond the salary sheet` : ""} submitLabel="Record payment">
      <div className="grid grid-cols-2 gap-4">
        <Field label="Amount (₹)"><Input id="sp-amount" type="number" min="0" value={form.amount} onChange={set("amount")} autoFocus /></Field>
        <Field label="Date"><Input id="sp-date" type="date" value={form.date} onChange={set("date")} /></Field>
        <Field label="Type" hint={hint}><Picker value={form.type} onChange={setVal("type")} options={TYPES} /></Field>
        <Field label="For month" hint="Which salary month it belongs to."><Input id="sp-month" type="month" value={form.month} onChange={set("month")} /></Field>
        <Field label="Mode"><Picker value={form.mode} onChange={setVal("mode")} options={MODES} /></Field>
        <Field label="Reference"><Input id="sp-ref" value={form.reference} onChange={set("reference")} placeholder="UTR / voucher no." /></Field>
        <Field label="Notes" className="col-span-2"><Textarea id="sp-notes" value={form.notes} onChange={set("notes")} rows={2} /></Field>
      </div>
    </FormDialog>
  );
}
