import { useEffect, useState } from "react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import FormDialog from "@/components/common/FormDialog";
import { Field } from "@/components/common/small";
import Picker from "@/components/common/Picker";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

const BLANK = {
  name: "", role: "", department: "", phone: "", email: "", address: "", join_date: "", employment_type: "full_time",
  monthly_salary: "", daily_wage: "", status: "active", notes: "",
};

export default function StaffDialog({ open, onOpenChange, record, onSaved }) {
  const [form, setForm] = useState(BLANK);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setForm(record ? { ...BLANK, ...record } : BLANK);
  }, [open, record]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setVal = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast.error("Name is required");
      return;
    }
    setSaving(true);
    const payload = { ...form, monthly_salary: Number(form.monthly_salary) || 0, daily_wage: Number(form.daily_wage) || 0 };
    try {
      if (record?.id) await base44.entities.Staff.update(record.id, payload);
      else await base44.entities.Staff.create(payload);
      toast.success(record?.id ? "Staff updated" : "Staff added");
      onOpenChange(false);
      onSaved?.();
    } catch {
      toast.error("Could not save this staff member");
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} onSubmit={submit} submitting={saving} title={record?.id ? "Edit staff" : "Add staff"} description="Fabricators, fitters, helpers and office team." wide>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Full name" className="sm:col-span-2"><Input id="stf-name" value={form.name} onChange={set("name")} /></Field>
        <Field label="Designation"><Input id="stf-role" value={form.role} onChange={set("role")} placeholder="Fabricator" /></Field>
        <Field label="Department"><Input id="stf-dept" value={form.department} onChange={set("department")} placeholder="Production" /></Field>
        <Field label="Phone"><Input id="stf-phone" value={form.phone} onChange={set("phone")} /></Field>
        <Field label="Email"><Input id="stf-email" type="email" value={form.email} onChange={set("email")} /></Field>
        <Field label="Join date" hint="No pay is counted before this date."><Input id="stf-join" type="date" value={form.join_date} onChange={set("join_date")} /></Field>
        <Field label="Employment type">
          <Picker
            value={form.employment_type}
            onChange={setVal("employment_type")}
            options={[{ value: "full_time", label: "Full time" }, { value: "part_time", label: "Part time" }, { value: "contract", label: "Contract" }]}
          />
        </Field>
        <Field label="Monthly salary (₹)" hint="Paid days ÷ days in month × salary."><Input id="stf-salary" type="number" min="0" value={form.monthly_salary} onChange={set("monthly_salary")} /></Field>
        <Field label="Daily wage (₹)" hint="Used when there is no monthly salary."><Input id="stf-wage" type="number" min="0" value={form.daily_wage} onChange={set("daily_wage")} /></Field>
        <Field label="Status">
          <Picker value={form.status} onChange={setVal("status")} options={[{ value: "active", label: "Active" }, { value: "inactive", label: "Inactive" }]} />
        </Field>
        <Field label="Address"><Input id="stf-address" value={form.address} onChange={set("address")} /></Field>
        <Field label="Notes" className="sm:col-span-2"><Textarea id="stf-notes" value={form.notes} onChange={set("notes")} rows={2} /></Field>
      </div>
    </FormDialog>
  );
}
