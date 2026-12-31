import { useEffect, useState } from "react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import FormDialog from "@/components/common/FormDialog";
import { Field } from "@/components/common/small";
import { Input } from "@/components/ui/input";
import { inr } from "@/lib/format";

export default function PayrollEditDialog({ open, onOpenChange, record, onSaved }) {
  const [form, setForm] = useState({ allowances: "", overtime_amount: "", deductions: "", advance: "" });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open && record) {
      setForm({
        allowances: record.allowances ?? "",
        overtime_amount: record.overtime_amount ?? "",
        deductions: record.deductions ?? "",
        advance: record.advance ?? "",
      });
    }
  }, [open, record]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const basic = Number(record?.basic) || 0;
  const net = basic + (Number(form.allowances) || 0) + (Number(form.overtime_amount) || 0) - (Number(form.deductions) || 0) - (Number(form.advance) || 0);

  const submit = async (e) => {
    e.preventDefault();
    if (!record?.id) return;
    setSaving(true);
    try {
      await base44.entities.Payroll.update(record.id, {
        allowances: Number(form.allowances) || 0,
        overtime_amount: Number(form.overtime_amount) || 0,
        deductions: Number(form.deductions) || 0,
        advance: Number(form.advance) || 0,
        net_pay: Math.max(0, net),
      });
      toast.success("Payroll updated");
      onOpenChange(false);
      onSaved?.();
    } catch {
      toast.error("Could not update payroll");
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} onSubmit={submit} submitting={saving} title="Adjust pay" description={record ? `${record.staff_name} · ${record.month}` : ""}>
      <div className="grid grid-cols-2 gap-4">
        <Field label="Basic (₹)"><Input id="pr-basic" value={basic} disabled className="bg-muted/50" /></Field>
        <Field label="Allowances (₹)"><Input id="pr-allow" type="number" min="0" value={form.allowances} onChange={set("allowances")} /></Field>
        <Field label="Overtime (₹)"><Input id="pr-ot" type="number" min="0" value={form.overtime_amount} onChange={set("overtime_amount")} /></Field>
        <Field label="Deductions (₹)"><Input id="pr-ded" type="number" min="0" value={form.deductions} onChange={set("deductions")} /></Field>
        <Field label="Advance (₹)" hint="Advances recorded under Payments are already counted."><Input id="pr-adv" type="number" min="0" value={form.advance} onChange={set("advance")} /></Field>
      </div>
      <div className="rounded-lg bg-muted/60 px-3 py-2.5 text-[13px]">
        <span className="text-muted-foreground">Net payable: </span>
        <span className="num font-semibold text-foreground">{inr(Math.max(0, net))}</span>
      </div>
    </FormDialog>
  );
}
