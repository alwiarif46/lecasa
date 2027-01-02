// Money a staff member has earned on top of salary (overtime, bonus), recorded whether or not it is paid yet.
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import FormDialog from "@/components/common/FormDialog";
import { Field } from "@/components/common/small";
import Picker from "@/components/common/Picker";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { currentMonth, inr, todayISO } from "@/lib/format";

const TYPES = [
  { value: "overtime", label: "Overtime" },
  { value: "bonus", label: "Bonus" },
  { value: "reimbursement", label: "Reimbursement" },
  { value: "other", label: "Other" },
];
const blank = () => ({ type: "overtime", amount: "", hours: "", rate: "", date: todayISO(), month: currentMonth(), notes: "" });

export default function StaffEarningDialog({ open, onOpenChange, staff, onSaved }) {
  const [form, setForm] = useState(blank);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (open) setForm(blank());
  }, [open]);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  // Hours and rate are optional; filling both works out the amount.
  const setOvertime = (key) => (e) =>
    setForm((f) => {
      const next = { ...f, [key]: e.target.value };
      const total = Math.round((Number(next.hours) || 0) * (Number(next.rate) || 0) * 100) / 100;
      return total > 0 ? { ...next, amount: String(total) } : next;
    });
  const overtime = form.type === "overtime";

  const submit = async (e) => {
    e.preventDefault();
    if (!staff?.id) return;
    if (!(Number(form.amount) > 0)) return toast.error("Enter the amount earned");
    if (!form.month) return toast.error("Pick the month it belongs to");
    setSaving(true);
    try {
      await base44.entities.StaffEarning.create({
        staff_id: staff.id, staff_name: staff.name, type: form.type, amount: Number(form.amount), date: form.date || todayISO(), month: form.month, notes: form.notes,
        ...(overtime && Number(form.hours) > 0 ? { hours: Number(form.hours), rate: Number(form.rate) || 0 } : {}),
      });
      toast.success(`${inr(form.amount)} added to earnings`);
      onOpenChange(false);
      onSaved?.();
    } catch {
      toast.error("Could not add this earning");
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} onSubmit={submit} submitting={saving} title="Add earning" description={staff ? `${staff.name} · added to what is due, not marked as paid` : ""} submitLabel="Add earning">
      <div className="grid grid-cols-2 gap-4">
        <Field label="Type"><Picker value={form.type} onChange={(type) => setForm((f) => ({ ...f, type }))} options={TYPES} /></Field>
        <Field label="For month"><Input id="se-month" type="month" value={form.month} onChange={set("month")} /></Field>
        {overtime ? (
          <>
            <Field label="Hours (optional)"><Input id="se-hours" type="number" min="0" step="0.25" value={form.hours} onChange={setOvertime("hours")} /></Field>
            <Field label="Rate per hour (₹)"><Input id="se-rate" type="number" min="0" step="0.01" value={form.rate} onChange={setOvertime("rate")} /></Field>
          </>
        ) : null}
        <Field label="Amount (₹)"><Input id="se-amount" type="number" min="0" step="0.01" value={form.amount} onChange={set("amount")} /></Field>
        <Field label="Date"><Input id="se-date" type="date" value={form.date} onChange={set("date")} /></Field>
        <Field label="Notes" className="col-span-2"><Textarea id="se-notes" value={form.notes} onChange={set("notes")} rows={2} /></Field>
      </div>
    </FormDialog>
  );
}
