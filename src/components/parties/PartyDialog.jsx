import { useEffect, useState } from "react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import FormDialog from "@/components/common/FormDialog";
import { Field } from "@/components/common/small";
import Picker from "@/components/common/Picker";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

const BLANK = {
  name: "", contact_person: "", phone: "", email: "", gstin: "", billing_address: "", city: "", state: "", pincode: "",
  credit_limit: "", opening_balance: "", status: "active", notes: "",
};

export default function PartyDialog({ open, onOpenChange, record, onSaved }) {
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
      toast.error("Party name is required");
      return;
    }
    setSaving(true);
    const payload = { ...form, credit_limit: Number(form.credit_limit) || 0, opening_balance: Number(form.opening_balance) || 0 };
    try {
      if (record?.id) await base44.entities.Party.update(record.id, payload);
      else await base44.entities.Party.create(payload);
      toast.success(record?.id ? "Party updated" : "Party added");
      onOpenChange(false);
      onSaved?.();
    } catch {
      toast.error("Could not save this party");
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormDialog open={open} onOpenChange={onOpenChange} onSubmit={submit} submitting={saving} title={record?.id ? "Edit party" : "Add party"} description="Customers and builders you raise invoices against." wide>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Party name" className="sm:col-span-2">
          <Input id="party-name" value={form.name} onChange={set("name")} placeholder="Shreeji Interiors" />
        </Field>
        <Field label="Contact person"><Input id="party-contact" value={form.contact_person} onChange={set("contact_person")} /></Field>
        <Field label="Phone"><Input id="party-phone" value={form.phone} onChange={set("phone")} /></Field>
        <Field label="Email"><Input id="party-email" type="email" value={form.email} onChange={set("email")} /></Field>
        <Field label="GSTIN"><Input id="party-gstin" value={form.gstin} onChange={set("gstin")} placeholder="24ABCDE1234F1Z5" className="uppercase" /></Field>
        <Field label="Billing address" className="sm:col-span-2"><Textarea id="party-address" value={form.billing_address} onChange={set("billing_address")} rows={2} /></Field>
        <Field label="City"><Input id="party-city" value={form.city} onChange={set("city")} /></Field>
        <Field label="State"><Input id="party-state" value={form.state} onChange={set("state")} placeholder="Gujarat" /></Field>
        <Field label="Pincode"><Input id="party-pincode" value={form.pincode} onChange={set("pincode")} /></Field>
        <Field label="Status">
          <Picker value={form.status} onChange={setVal("status")} options={[{ value: "active", label: "Active" }, { value: "inactive", label: "Inactive" }]} />
        </Field>
        <Field label="Credit limit (₹)"><Input id="party-credit" type="number" min="0" value={form.credit_limit} onChange={set("credit_limit")} /></Field>
        <Field label="Opening balance (₹)"><Input id="party-opening" type="number" value={form.opening_balance} onChange={set("opening_balance")} /></Field>
        <Field label="Notes" className="sm:col-span-2"><Textarea id="party-notes" value={form.notes} onChange={set("notes")} rows={2} /></Field>
      </div>
    </FormDialog>
  );
}
