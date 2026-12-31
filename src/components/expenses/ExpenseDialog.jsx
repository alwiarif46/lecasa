import { useEffect, useState } from "react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import FormDialog from "@/components/common/FormDialog";
import { Field } from "@/components/common/small";
import Picker from "@/components/common/Picker";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { todayISO } from "@/lib/format";

const MODES = [
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI" },
  { value: "bank", label: "Bank transfer" },
  { value: "cheque", label: "Cheque" },
  { value: "credit", label: "On credit" },
];

const blank = () => ({ date: todayISO(), description: "", category_id: "", amount: "", paid_to: "", mode: "cash", reference: "", notes: "" });

export default function ExpenseDialog({ open, onOpenChange, record, categories = [], defaultCategoryId, onSaved }) {
  const [form, setForm] = useState(blank);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (record) setForm({ ...blank(), ...record, amount: record.amount ?? "" });
    else setForm({ ...blank(), category_id: defaultCategoryId || categories[0]?.id || "" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, record]);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const setVal = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));

  const submit = async (e) => {
    e.preventDefault();
    if (!form.description.trim()) return toast.error("Add what this expense was for");
    if (!form.category_id) return toast.error("Pick a category, or add one first");
    if (!(Number(form.amount) > 0)) return toast.error("Enter the amount spent");
    const category = categories.find((c) => c.id === form.category_id);
    setSaving(true);
    try {
      const payload = {
        date: form.date,
        description: form.description.trim(),
        category_id: form.category_id,
        // Keep the old name if the category was deleted since.
        category_name: category?.name || record?.category_name || "",
        amount: Number(form.amount) || 0,
        paid_to: form.paid_to,
        mode: form.mode,
        reference: form.reference,
        notes: form.notes,
      };
      if (record?.id) await base44.entities.Expense.update(record.id, payload);
      else await base44.entities.Expense.create(payload);
      toast.success(record?.id ? "Expense updated" : "Expense added");
      onOpenChange(false);
      onSaved?.();
    } catch {
      toast.error("Could not save this expense");
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} onSubmit={submit} submitting={saving} title={record?.id ? "Edit expense" : "Add expense"} description="Factory spend, filed under the category it belongs to.">
      <div className="grid grid-cols-2 gap-4">
        <Field label="What was it for" className="col-span-2"><Input id="exp-desc" value={form.description} onChange={set("description")} placeholder="Glass cutting blades" /></Field>
        <Field label="Category">
          <Picker
            value={form.category_id}
            onChange={setVal("category_id")}
            placeholder={categories.length ? "Select category" : "Add a category first"}
            options={categories.map((c) => ({ value: c.id, label: c.name }))}
          />
        </Field>
        <Field label="Amount (₹)"><Input id="exp-amount" type="number" min="0" value={form.amount} onChange={set("amount")} /></Field>
        <Field label="Date"><Input id="exp-date" type="date" value={form.date} onChange={set("date")} /></Field>
        <Field label="Paid to"><Input id="exp-paidto" value={form.paid_to} onChange={set("paid_to")} placeholder="Vendor or person" /></Field>
        <Field label="Mode"><Picker value={form.mode} onChange={setVal("mode")} options={MODES} /></Field>
        <Field label="Reference"><Input id="exp-ref" value={form.reference} onChange={set("reference")} placeholder="Bill no. / UTR" /></Field>
        <Field label="Notes" className="col-span-2"><Textarea id="exp-notes" value={form.notes} onChange={set("notes")} rows={2} /></Field>
      </div>
    </FormDialog>
  );
}
