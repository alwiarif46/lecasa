import { useEffect, useState } from "react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import FormDialog from "@/components/common/FormDialog";
import { Field } from "@/components/common/small";
import Picker from "@/components/common/Picker";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { checkGstin } from "@/lib/ledger";

const BLANK = {
  name: "", contact_person: "", phone: "", email: "", gstin: "", billing_address: "", city: "", state: "", pincode: "",
  credit_limit: "", opening_balance: "", status: "active", notes: "",
};

export default function PartyDialog({ open, onOpenChange, record, onSaved, existing = null }) {
  const [form, setForm] = useState(BLANK);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setForm(record ? { ...BLANK, ...record } : BLANK);
  }, [open, record]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const setVal = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  const gst = checkGstin(form.gstin);
  // Filling a valid GSTIN fills the state too, unless one was typed already.
  const onGstin = (e) => {
    const value = e.target.value.toUpperCase().replace(/\s/g, "");
    const g = checkGstin(value);
    setForm((f) => ({ ...f, gstin: value, state: g.ok && g.state && !f.state ? g.state : f.state }));
  };

  const submit = async (e) => {
    e.preventDefault();
    const name = form.name.trim();
    if (!name) {
      toast.error("Party name is required");
      return;
    }
    if (!gst.ok) {
      toast.error(gst.error);
      return;
    }
    setSaving(true);
    let others = existing;
    try {
      if (!others) {
        const page = await base44.entities.Party.filter({}, { limit: 5000 });
        others = Array.isArray(page) ? page : page?.items ?? [];
      }
    } catch {
      others = [];
    }
    const dup = others.find((x) => x.id !== record?.id && (x.name.trim().toLowerCase() === name.toLowerCase() || (gst.gstin && String(x.gstin || "").toUpperCase() === gst.gstin)));
    if (dup) {
      setSaving(false);
      toast.error(`${dup.name} already has this ${dup.name.trim().toLowerCase() === name.toLowerCase() ? "name" : "GSTIN"}. Open that party instead of adding it twice.`);
      return;
    }
    const payload = { ...form, name, gstin: gst.gstin, credit_limit: Number(form.credit_limit) || 0, opening_balance: Number(form.opening_balance) || 0 };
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
        <Field label="GSTIN" hint={form.gstin ? (gst.ok ? (gst.state ? `Registered in ${gst.state}` : "") : gst.error) : "Leave empty if the party is not GST registered"}>
          <Input id="party-gstin" value={form.gstin} onChange={onGstin} placeholder="24ABCDE1234F1Z5" className="uppercase" maxLength={15} aria-invalid={!gst.ok} />
        </Field>
        <Field label="Billing address" className="sm:col-span-2"><Textarea id="party-address" value={form.billing_address} onChange={set("billing_address")} rows={2} /></Field>
        <Field label="City"><Input id="party-city" value={form.city} onChange={set("city")} /></Field>
        <Field label="State"><Input id="party-state" value={form.state} onChange={set("state")} placeholder="Gujarat" /></Field>
        <Field label="Pincode"><Input id="party-pincode" value={form.pincode} onChange={set("pincode")} /></Field>
        <Field label="Status">
          <Picker value={form.status} onChange={setVal("status")} options={[{ value: "active", label: "Active" }, { value: "inactive", label: "Inactive" }]} />
        </Field>
        <Field label="Credit limit (₹)"><Input id="party-credit" type="number" min="0" value={form.credit_limit} onChange={set("credit_limit")} /></Field>
        <Field label="Opening balance (₹)" hint="What they owed before you started using LeCasa. Use minus for an advance."><Input id="party-opening" type="number" value={form.opening_balance} onChange={set("opening_balance")} /></Field>
        <Field label="Notes" className="sm:col-span-2"><Textarea id="party-notes" value={form.notes} onChange={set("notes")} rows={2} /></Field>
      </div>
    </FormDialog>
  );
}
