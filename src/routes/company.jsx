// Owner only: your company's name, address, GSTIN and bank details, as printed on documents.
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { page } from "@/routes/root";
import { Field, PageHeader } from "@/components/common/small";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { loadCompany, saveCompany } from "@/lib/company";
import { checkGstin } from "@/lib/ledger";

export const CompanyRoute = page("/company", CompanyPage);

const KEYS = ["name", "gstin", "address", "city", "state", "pincode", "phone", "email", "website", "bank_name", "bank_account_name", "bank_account", "bank_ifsc", "upi_id", "terms"];
const BLANK = Object.fromEntries(KEYS.map((k) => [k, ""]));

function CompanyPage() {
  const [form, setForm] = useState(BLANK);
  const [state, setState] = useState("loading");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let alive = true;
    loadCompany()
      .then((c) => alive && (setForm(Object.fromEntries(KEYS.map((k) => [k, c[k] || ""]))), setState("ready")))
      .catch(() => alive && setState("error"));
    return () => {
      alive = false;
    };
  }, []);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const upper = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value.toUpperCase().replace(/\s/g, "") }));
  const gst = checkGstin(form.gstin);
  const onGstin = (e) => {
    const value = e.target.value.toUpperCase().replace(/\s/g, "");
    const g = checkGstin(value);
    setForm((f) => ({ ...f, gstin: value, state: g.ok && g.state && !f.state ? g.state : f.state }));
  };
  const ifscOk = !form.bank_ifsc || /^[A-Z]{4}0[A-Z0-9]{6}$/.test(form.bank_ifsc);

  const submit = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) return toast.error("Company name is required");
    if (!gst.ok) return toast.error(gst.error);
    if (!ifscOk) return toast.error("IFSC should be 11 characters, like JAKA0ABCDEF");
    setSaving(true);
    try {
      await saveCompany(Object.fromEntries(KEYS.map((k) => [k, String(form[k]).trim()])));
      toast.success("Company details saved");
    } catch {
      toast.error("Could not save. Nothing was changed.");
    } finally {
      setSaving(false);
    }
  };

  const input = (k, props = {}) => <Input id={`co-${k}`} value={form[k]} onChange={set(k)} {...props} />;
  return (
    <>
      <PageHeader eyebrow="Settings" title="Company details" description="These print on your invoices, proformas, credit notes, challans and statements, old ones included." />
      {state === "loading" ? <p className="py-10 text-xs text-muted-foreground">Loading…</p> : state === "error" ? <p className="py-10 text-[13px] text-destructive">Could not load your company details. Reload the page.</p> : (
        <form onSubmit={submit} className="max-w-3xl space-y-5" noValidate>
          <section className="panel p-5">
            <h2 className="mb-4 font-heading text-sm font-semibold">Company</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Company name" hint="Exactly as on your GST certificate" className="sm:col-span-2">{input("name")}</Field>
              <Field label="GSTIN" hint={form.gstin ? (gst.ok ? (gst.state ? `Registered in ${gst.state}` : "") : gst.error) : "15 characters. Needed on tax invoices."}><Input id="co-gstin" value={form.gstin} onChange={onGstin} maxLength={15} aria-invalid={!gst.ok} /></Field>
              <Field label="Phone">{input("phone", { type: "tel" })}</Field>
              <Field label="Address" className="sm:col-span-2"><Textarea id="co-address" rows={2} value={form.address} onChange={set("address")} /></Field>
              <Field label="City">{input("city")}</Field>
              <Field label="State">{input("state")}</Field>
              <Field label="Pincode">{input("pincode", { inputMode: "numeric" })}</Field>
              <Field label="Email">{input("email", { type: "email" })}</Field>
              <Field label="Website">{input("website")}</Field>
            </div>
          </section>
          <section className="panel p-5">
            <h2 className="font-heading text-sm font-semibold">Bank details</h2>
            <p className="mb-4 mt-0.5 text-xs text-muted-foreground">Printed on invoices and proformas so clients know where to pay. Leave empty to leave them out.</p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Field label="Bank and branch">{input("bank_name")}</Field>
              <Field label="Account name" hint="Empty uses the company name">{input("bank_account_name")}</Field>
              <Field label="Account number">{input("bank_account", { inputMode: "numeric", autoComplete: "off" })}</Field>
              <Field label="IFSC" hint={ifscOk ? "" : "11 characters, like JAKA0ABCDEF"}><Input id="co-bank_ifsc" value={form.bank_ifsc} onChange={upper("bank_ifsc")} maxLength={11} aria-invalid={!ifscOk} /></Field>
              <Field label="UPI ID">{input("upi_id")}</Field>
            </div>
          </section>
          <section className="panel p-5">
            <Field label="Terms on invoices and proformas"><Textarea id="co-terms" rows={4} value={form.terms} onChange={set("terms")} /></Field>
          </section>
          <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save company details"}</Button>
        </form>
      )}
    </>
  );
}
