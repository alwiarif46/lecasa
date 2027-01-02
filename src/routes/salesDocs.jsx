// Proforma invoices, credit notes and delivery challans: list, make, view and print.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { ArrowLeft, Plus, Printer, Trash2, FileSignature, FileMinus, Truck, Send, Check, Ban, ArrowRightLeft, Pencil, PackageCheck, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import { page } from "@/routes/root";
import { PageHeader, TableCard, EmptyState, SearchField, Field } from "@/components/common/small";
import StatusPill from "@/components/common/StatusPill";
import Picker from "@/components/common/Picker";
import useCollection from "@/hooks/useCollection";
import { CompanyFoot } from "@/components/docs/CompanyBlock";
import { useCompany } from "@/lib/company";
import { DocItems, DocPaper, DocTotals, Line, partyAddress } from "@/components/docs/DocPaper";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { formatDate, inr, todayISO } from "@/lib/format";
import { computeTotals, invoiceBalance, lineAmount, paymentStatus } from "@/lib/invoice";
import { CHALLAN_PURPOSE, CREDIT_REASONS, challanPurposeLabel, creditNoteTotals, creditReasonLabel, creditableLines, nextDocNumber, splitCredit } from "@/lib/docs";
import { GST_RATES, UNITS, blankItem } from "@/routes/invoices";
import { cn } from "@/lib/utils";

export const ProformasRoute = page("/proformas", ProformaList);
export const NewProformaRoute = page("/proformas/new", ProformaForm);
export const ProformaDetailRoute = page("/proformas/$docId", ProformaDetail);
export const CreditNotesRoute = page("/credit-notes", CreditNoteList);
export const NewCreditNoteRoute = page("/credit-notes/new", CreditNoteForm);
export const CreditNoteDetailRoute = page("/credit-notes/$docId", CreditNoteDetail);
export const ChallansRoute = page("/challans", ChallanList);
export const NewChallanRoute = page("/challans/new", ChallanForm);
export const ChallanDetailRoute = page("/challans/$docId", ChallanDetail);

const list = (p) => (Array.isArray(p) ? p : p?.items ?? []);
const ALL = { sort: "-created_date", limit: 5000 };
const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const plusDays = (iso, d) => {
  const t = new Date(`${iso}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + d);
  return t.toISOString().slice(0, 10);
};
const useSearch = () => useRouterState({ select: (s) => s.location.search || {} });

/** Back button: to the party the user came from, else the list. */
function BackTo({ search, list: listPath, listLabel }) {
  if (search.party) return <Button asChild variant="outline" className="gap-1.5"><Link to="/parties/$partyId" params={{ partyId: String(search.party) }} search={{ tab: "documents" }}><ArrowLeft className="h-4 w-4" /> Party</Link></Button>;
  if (search.invoice) return <Button asChild variant="outline" className="gap-1.5"><Link to="/invoices/$invoiceId" params={{ invoiceId: String(search.invoice) }}><ArrowLeft className="h-4 w-4" /> Invoice</Link></Button>;
  return <Button asChild variant="outline" className="gap-1.5"><Link to={listPath}><ArrowLeft className="h-4 w-4" /> {listLabel}</Link></Button>;
}

function useDoc(entity, id) {
  const [doc, setDoc] = useState(null);
  const [loading, setLoading] = useState(true);
  const [v, setV] = useState(0);
  const reload = useCallback(() => setV((x) => x + 1), []);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    base44.entities[entity].get(id).then((d) => alive && setDoc(d)).catch(() => alive && setDoc(null)).finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [entity, id, v]);
  return { doc, loading, reload, setDoc };
}

function Missing({ what, to }) {
  return (
    <div className="py-20 text-center">
      <p className="font-heading text-lg">{what} not found</p>
      <Button asChild variant="outline" className="mt-5"><Link to={to}>Back</Link></Button>
    </div>
  );
}

function Confirm({ open, onOpenChange, title, body, action, busy, onConfirm, danger = true }) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{body}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Go back</AlertDialogCancel>
          <AlertDialogAction onClick={(e) => { e.preventDefault(); onConfirm(); }} disabled={busy} className={danger ? "bg-destructive text-destructive-foreground" : ""}>{busy ? "Working…" : action}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/* ================= Shared list ================= */

function DocList({ entity, eyebrow, title, description, numberField, dateField, newTo, detailTo, icon, emptyText, columns }) {
  const { items, loading } = useCollection(entity, { limit: 5000 });
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const statuses = useMemo(() => ["all", ...new Set(items.map((d) => d.status).filter(Boolean))], [items]);
  const rows = items
    .filter((d) => (status === "all" || d.status === status) && (!q.trim() || [d[numberField], d.party_name, d.invoice_number].filter(Boolean).join(" ").toLowerCase().includes(q.trim().toLowerCase())))
    .sort((a, b) => String(b[dateField] || "").localeCompare(String(a[dateField] || "")) || String(b[numberField]).localeCompare(String(a[numberField])));
  return (
    <>
      <PageHeader eyebrow={eyebrow} title={title} description={description} actions={<Button asChild className="gap-1.5"><Link to={newTo}><Plus className="h-4 w-4" /> New</Link></Button>} />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap gap-1.5">
          {statuses.map((s) => (
            <button key={s} type="button" aria-pressed={status === s} onClick={() => setStatus(s)} className={cn("rounded-full border px-3 py-1.5 text-[12.5px] font-semibold capitalize", status === s ? "border-foreground bg-foreground text-background" : "border-border text-muted-foreground hover:text-foreground")}>{s}</button>
          ))}
        </div>
        <div className="w-full sm:ml-auto sm:w-auto"><SearchField value={q} onChange={setQ} placeholder="Search number or party" /></div>
      </div>
      <TableCard>
        {loading ? (
          <p className="px-5 py-10 text-center text-xs text-muted-foreground">Loading…</p>
        ) : rows.length === 0 ? (
          <EmptyState icon={icon} title={items.length ? "Nothing matches" : `No ${title.toLowerCase()} yet`} description={items.length ? "Try another search or status." : emptyText} action={!items.length ? <Button asChild><Link to={newTo}>Make the first one</Link></Button> : null} />
        ) : (
          <table className="w-full min-w-[640px] text-left">
            <thead>
              <tr className="border-y border-border bg-muted/40 text-[11px] text-muted-foreground">
                <th className="px-5 py-2.5 font-semibold">Number</th>
                <th className="px-5 py-2.5 font-semibold">Party</th>
                <th className="px-5 py-2.5 font-semibold">Date</th>
                {columns.map((c) => <th key={c.label} className={cn("px-5 py-2.5 font-semibold", c.right && "text-right")}>{c.label}</th>)}
                <th className="px-5 py-2.5 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((d) => (
                <tr key={d.id} className="relative hover:bg-muted/40">
                  <td className="px-5 py-3"><Link to={detailTo} params={{ docId: d.id }} className="num text-[13px] font-semibold after:absolute after:inset-0">{d[numberField]}</Link></td>
                  <td className="px-5 py-3 text-[13px]">{d.party_name || "—"}</td>
                  <td className="num px-5 py-3 text-[13px] text-muted-foreground">{formatDate(d[dateField])}</td>
                  {columns.map((c) => <td key={c.label} className={cn("px-5 py-3 text-[13px]", c.right && "num text-right")}>{c.value(d)}</td>)}
                  <td className="px-5 py-3"><StatusPill label={d.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </TableCard>
    </>
  );
}

function ProformaList() {
  return (
    <DocList entity="Proforma" eyebrow="Sales" title="Proformas" description="Quotations with GST, sent before the order is confirmed. They do not touch stock or the party's ledger." numberField="proforma_number" dateField="proforma_date" newTo="/proformas/new" detailTo="/proformas/$docId" icon={FileSignature} emptyText="Send a priced quote, then turn it into a tax invoice in one click."
      columns={[{ label: "Valid till", value: (d) => formatDate(d.valid_until) }, { label: "Total", right: true, value: (d) => inr(d.total) }]} />
  );
}
function CreditNoteList() {
  return (
    <DocList entity="CreditNote" eyebrow="Sales" title="Credit notes" description="Returns, damage, rate corrections and discounts after the sale. Each one reduces the invoice it is against and reverses its GST." numberField="note_number" dateField="date" newTo="/credit-notes/new" detailTo="/credit-notes/$docId" icon={FileMinus} emptyText="Make a credit note from an invoice when goods come back or the rate changes."
      columns={[{ label: "Against", value: (d) => d.invoice_number || "—" }, { label: "Reason", value: (d) => creditReasonLabel(d.reason) }, { label: "Amount", right: true, value: (d) => inr(d.total) }]} />
  );
}
function ChallanList() {
  return (
    <DocList entity="DeliveryChallan" eyebrow="Sales" title="Delivery challans" description="Goes with the goods. Proof of what was sent, when, and who received it. It does not change stock or money." numberField="challan_number" dateField="challan_date" newTo="/challans/new" detailTo="/challans/$docId" icon={Truck} emptyText="Print a challan for the driver when material leaves the factory."
      columns={[{ label: "Purpose", value: (d) => challanPurposeLabel(d.purpose) }, { label: "Vehicle", value: (d) => d.vehicle_number || "—" }]} />
  );
}

/* ================= Item editor (proforma) ================= */

function ItemsEditor({ items, setItems, products }) {
  const update = (i, patch) => setItems((rows) => rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const pick = (i, id) => {
    const p = products.find((x) => x.id === id);
    if (!p) return update(i, { product_id: "" });
    update(i, { product_id: p.id, description: p.name, hsn_code: p.hsn_code || "", unit: p.unit || "sqft", rate: p.selling_price || "", gst_rate: Number(p.gst_rate ?? 18) });
  };
  return (
    <div className="panel overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-5 py-4">
        <h2 className="font-heading text-sm font-semibold tracking-tight">Line items</h2>
        <Button type="button" variant="outline" className="gap-1" onClick={() => setItems((r) => [...r, blankItem()])}><Plus className="h-4 w-4" /> Add row</Button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-left">
          <thead>
            <tr className="border-y border-border bg-muted/40 text-[11px] text-muted-foreground">
              <th className="px-5 py-2.5 font-semibold">Item</th>
              <th className="px-3 py-2.5 font-semibold">Description</th>
              <th className="px-3 py-2.5 font-semibold">HSN</th>
              <th className="px-3 py-2.5 text-right font-semibold">Qty</th>
              <th className="px-3 py-2.5 font-semibold">Unit</th>
              <th className="px-3 py-2.5 text-right font-semibold">Rate</th>
              <th className="px-3 py-2.5 font-semibold">GST</th>
              <th className="px-3 py-2.5 text-right font-semibold">Amount</th>
              <th />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {items.map((row, i) => (
              <tr key={i}>
                <td className="px-5 py-2.5"><Picker value={row.product_id} onChange={(v) => pick(i, v)} placeholder="Pick item" className="w-[160px] text-[13px]" options={products.map((p) => ({ value: p.id, label: p.name }))} /></td>
                <td className="px-3 py-2.5"><Input value={row.description} onChange={(e) => update(i, { description: e.target.value })} placeholder="Sliding window 4x5 ft" className="w-[190px]" aria-label={`Description row ${i + 1}`} /></td>
                <td className="px-3 py-2.5"><Input value={row.hsn_code} onChange={(e) => update(i, { hsn_code: e.target.value })} className="w-[90px]" aria-label={`HSN row ${i + 1}`} /></td>
                <td className="px-3 py-2.5"><Input type="number" min="0" step="any" value={row.qty} onChange={(e) => update(i, { qty: e.target.value })} className="w-[84px] text-right" aria-label={`Quantity row ${i + 1}`} /></td>
                <td className="px-3 py-2.5"><Picker value={row.unit} onChange={(v) => update(i, { unit: v })} options={UNITS} className="w-[90px]" /></td>
                <td className="px-3 py-2.5"><Input type="number" min="0" step="any" value={row.rate} onChange={(e) => update(i, { rate: e.target.value })} className="w-[104px] text-right" aria-label={`Rate row ${i + 1}`} /></td>
                <td className="px-3 py-2.5"><Picker value={String(row.gst_rate)} onChange={(v) => update(i, { gst_rate: Number(v) })} options={GST_RATES} className="w-[84px]" /></td>
                <td className="num px-3 py-2.5 text-right text-[13px] font-semibold">{inr(lineAmount(row), 2)}</td>
                <td className="px-3 py-2.5">
                  <button type="button" onClick={() => setItems((rows) => (rows.length === 1 ? [blankItem()] : rows.filter((_, j) => j !== i)))} aria-label="Remove row" className="rounded-md p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"><Trash2 className="h-4 w-4" strokeWidth={1.7} /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ================= Proforma ================= */

function ProformaForm() {
  const navigate = useNavigate();
  const search = useSearch();
  const editId = search.edit ? String(search.edit) : "";
  const { items: parties } = useCollection("Party", { limit: 2000, sort: "name" });
  const { items: products } = useCollection("Product", { limit: 2000, sort: "name" });
  const today = todayISO();
  const [partyId, setPartyId] = useState(search.party ? String(search.party) : "");
  const [date, setDate] = useState(today);
  const [validUntil, setValidUntil] = useState(plusDays(today, 15));
  const [taxMode, setTaxMode] = useState("intra");
  const [discountValue, setDiscountValue] = useState("");
  const [notes, setNotes] = useState("Prices valid till the date above. 50% advance with the order, balance before dispatch. Installation extra unless stated.");
  const [items, setItems] = useState([blankItem()]);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(null);

  useEffect(() => {
    if (!editId) return;
    base44.entities.Proforma.get(editId).then((d) => {
      if (["converted", "cancelled"].includes(d.status)) {
        toast.error("A converted or cancelled proforma cannot be edited");
        navigate({ to: "/proformas/$docId", params: { docId: d.id } });
        return;
      }
      setEditing(d);
      setPartyId(d.party_id || "");
      setDate(d.proforma_date || today);
      setValidUntil(d.valid_until || "");
      setTaxMode(d.tax_mode || "intra");
      setDiscountValue(d.discount ? String(d.discount) : "");
      setNotes(d.notes || "");
      setItems((d.items || []).length ? d.items.map((l) => ({ ...blankItem(), ...l })) : [blankItem()]);
    }).catch(() => toast.error("Proforma not found"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId]);

  const party = parties.find((p) => p.id === partyId);
  const rows = items.filter((i) => String(i.description || "").trim() && Number(i.qty) > 0 && Number(i.rate) > 0);
  const subtotal = computeTotals(rows, 0, taxMode).subtotal;
  const discount = Math.min(Number(discountValue) || 0, subtotal);
  const totals = computeTotals(rows, discount, taxMode);

  const submit = async (e) => {
    e.preventDefault();
    if (!partyId) return toast.error("Pick the party");
    if (!rows.length) return toast.error("Add at least one item with a description, quantity and rate");
    setSaving(true);
    try {
      const data = {
        party_id: party.id, party_name: party.name, party_gstin: party.gstin || "", party_address: partyAddress(party), place_of_supply: party.state || "",
        proforma_date: date, valid_until: validUntil, tax_mode: taxMode,
        items: rows.map((r) => ({ ...r, qty: Number(r.qty), rate: Number(r.rate), amount: lineAmount(r) })),
        subtotal: totals.subtotal, discount, taxable_value: totals.taxable, cgst: totals.cgst, sgst: totals.sgst, igst: totals.igst, total: totals.total, notes,
      };
      let saved;
      if (editing) saved = await base44.entities.Proforma.update(editing.id, data);
      else {
        const existing = list(await base44.entities.Proforma.filter({}, ALL));
        saved = await base44.entities.Proforma.create({ ...data, proforma_number: nextDocNumber("PI", existing.map((d) => d.proforma_number), new Date(`${date}T00:00:00`)), status: "draft" });
      }
      toast.success(editing ? "Proforma updated" : `Proforma ${saved.proforma_number} made`);
      navigate({ to: "/proformas/$docId", params: { docId: saved.id }, search: search.party ? { party: String(search.party) } : {} });
    } catch {
      toast.error("Could not save this proforma");
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader eyebrow="Sales" title={editing ? `Edit ${editing.proforma_number}` : "New proforma"} description="A priced quotation with GST. Nothing moves in stock or the ledger until you convert it." actions={<BackTo search={search} list="/proformas" listLabel="Proformas" />} />
      <form onSubmit={submit} className="space-y-6">
        <div className="panel grid grid-cols-1 gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Party" className="lg:col-span-2"><Picker value={partyId} onChange={setPartyId} placeholder="Choose party" options={parties.map((p) => ({ value: p.id, label: p.name }))} /></Field>
          <Field label="Date"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Valid till"><Input type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} /></Field>
          <Field label="Tax type" className="lg:col-span-2"><Picker value={taxMode} onChange={setTaxMode} options={[{ value: "intra", label: "Within state · CGST + SGST" }, { value: "inter", label: "Other state · IGST" }]} /></Field>
        </div>
        <ItemsEditor items={items} setItems={setItems} products={products} />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
          <div className="panel p-5 lg:col-span-3"><Field label="Terms and notes"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={5} /></Field></div>
          <div className="panel p-5 lg:col-span-2">
            <div className="space-y-2.5 text-[14px]">
              <Line label="Subtotal" value={inr(totals.subtotal, 2)} />
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Discount (₹)</span>
                <Input type="number" min="0" step="any" value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} className="h-9 w-28 text-right" aria-label="Discount in rupees" />
              </div>
              <Line label="Taxable value" value={inr(totals.taxable, 2)} />
              {taxMode === "intra" ? (<><Line label="CGST" value={inr(totals.cgst, 2)} /><Line label="SGST" value={inr(totals.sgst, 2)} /></>) : <Line label="IGST" value={inr(totals.igst, 2)} />}
              <div className="flex items-baseline justify-between border-t border-border pt-3">
                <span className="font-heading text-sm font-semibold">Total (rounded)</span>
                <span className="num font-display text-3xl">{inr(totals.total)}</span>
              </div>
            </div>
            <Button type="submit" className="mt-5 w-full" disabled={saving}>{saving ? "Saving…" : editing ? "Save changes" : "Make proforma"}</Button>
          </div>
        </div>
      </form>
    </>
  );
}

function ProformaDetail() {
  const { docId } = ProformaDetailRoute.useParams();
  const search = useSearch();
  const { doc, loading, reload } = useDoc("Proforma", docId);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  if (loading && !doc) return <p className="py-20 text-center text-xs text-muted-foreground">Loading…</p>;
  if (!doc) return <Missing what="Proforma" to="/proformas" />;
  const today = todayISO();
  const expired = doc.valid_until && doc.valid_until < today && !["converted", "cancelled"].includes(doc.status);
  const shown = expired ? "expired" : doc.status;
  const open = !["converted", "cancelled"].includes(doc.status);
  const setStatus = async (status, msg) => {
    setBusy(true);
    try {
      await base44.entities.Proforma.update(doc.id, { status });
      toast.success(msg);
      setConfirm(false);
      reload();
    } catch {
      toast.error("Could not update this proforma");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="print:hidden">
        <PageHeader
          eyebrow="Proforma invoice"
          title={doc.proforma_number}
          description={`${doc.party_name} · ${formatDate(doc.proforma_date)}`}
          actions={
            <>
              <BackTo search={search} list="/proformas" listLabel="Proformas" />
              <Button variant="outline" className="gap-1.5" onClick={() => window.print()}><Printer className="h-4 w-4" /> Print</Button>
              {open ? <Button asChild variant="outline" className="gap-1.5"><Link to="/proformas/new" search={{ edit: doc.id }}><Pencil className="h-4 w-4" /> Edit</Link></Button> : null}
              {doc.status === "draft" ? <Button variant="outline" className="gap-1.5" disabled={busy} onClick={() => setStatus("sent", "Marked as sent")}><Send className="h-4 w-4" /> Mark sent</Button> : null}
              {["draft", "sent"].includes(doc.status) ? <Button variant="outline" className="gap-1.5" disabled={busy} onClick={() => setStatus("accepted", "Marked as accepted")}><Check className="h-4 w-4" /> Accepted</Button> : null}
              {open ? <Button asChild className="gap-1.5"><Link to="/invoices/new" search={{ proforma: doc.id }}><ArrowRightLeft className="h-4 w-4" /> Make tax invoice</Link></Button> : null}
              {doc.invoice_id ? <Button asChild className="gap-1.5"><Link to="/invoices/$invoiceId" params={{ invoiceId: doc.invoice_id }}>Open {doc.invoice_number}</Link></Button> : null}
            </>
          }
        />
      </div>
      <DocPaper
        kind="Proforma invoice"
        number={doc.proforma_number}
        status={shown}
        banner={doc.status === "converted" ? `Converted to tax invoice ${doc.invoice_number}.` : doc.status === "cancelled" ? "Cancelled." : expired ? `Validity ended on ${formatDate(doc.valid_until)}. Edit the date before sending again.` : null}
        party={{ name: doc.party_name, address: doc.party_address, gstin: doc.party_gstin }}
        meta={[{ label: "Date", value: formatDate(doc.proforma_date) }, { label: "Valid till", value: formatDate(doc.valid_until) }, { label: "Place of supply", value: doc.place_of_supply }]}
        notes={doc.notes}
        footer={<><CompanyFoot /><p className="mt-6 text-center text-[11px] text-muted-foreground">This is a proforma invoice, not a tax invoice. GST is charged on the tax invoice.</p></>}
      >
        <DocItems items={doc.items} />
        <DocTotals doc={doc} />
      </DocPaper>
      {open ? (
        <div className="mx-auto mt-6 flex max-w-3xl justify-end print:hidden">
          <Button variant="outline" className="gap-1.5" onClick={() => setConfirm(true)}><Ban className="h-4 w-4" /> Cancel proforma</Button>
        </div>
      ) : null}
      <Confirm open={confirm} onOpenChange={setConfirm} title={`Cancel ${doc.proforma_number}?`} body="It stays in the list as cancelled and can no longer be converted." action="Cancel proforma" busy={busy} onConfirm={() => setStatus("cancelled", "Proforma cancelled")} />
    </>
  );
}

/* ================= Credit note ================= */

function CreditNoteForm() {
  const navigate = useNavigate();
  const search = useSearch();
  const { items: invoices } = useCollection("Invoice", { limit: 5000 });
  const [invoiceId, setInvoiceId] = useState(search.invoice ? String(search.invoice) : "");
  const [invoice, setInvoice] = useState(null);
  const [priorNotes, setPriorNotes] = useState([]);
  const [qty, setQty] = useState({});
  const [reason, setReason] = useState("return");
  const [date, setDate] = useState(todayISO());
  const [restock, setRestock] = useState(true);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setInvoice(null);
    setQty({});
    if (!invoiceId) return;
    Promise.all([base44.entities.Invoice.get(invoiceId), base44.entities.CreditNote.filter({ invoice_id: invoiceId }, ALL).then(list)])
      .then(([inv, cns]) => {
        setInvoice(inv);
        setPriorNotes(cns);
      })
      .catch(() => toast.error("That invoice was not found"));
  }, [invoiceId]);

  const lines = useMemo(() => (invoice ? creditableLines(invoice, priorNotes) : []), [invoice, priorNotes]);
  const chosen = lines.map((l) => ({ ...l, qty: Math.min(Number(qty[l.line]) || 0, l.max_qty) })).filter((l) => l.qty > 0);
  const totals = invoice ? creditNoteTotals(invoice, chosen) : null;
  const moveStock = ["return", "damage"].includes(reason);
  const split = invoice && totals ? splitCredit(invoice, totals.total) : { onInvoice: 0, overflow: 0 };

  const pickable = invoices.filter((i) => i.status !== "cancelled" && (!search.party || i.party_id === String(search.party)));

  const submit = async (e) => {
    e.preventDefault();
    if (!invoice) return toast.error("Pick the invoice this credit note is against");
    if (!chosen.length) return toast.error("Enter the quantity to credit on at least one line");
    setSaving(true);
    let cn;
    try {
      // Re-read so two people can't over-credit the same invoice.
      const [fresh, cnsNow, all] = await Promise.all([base44.entities.Invoice.get(invoice.id), base44.entities.CreditNote.filter({ invoice_id: invoice.id }, ALL).then(list), base44.entities.CreditNote.filter({}, ALL).then(list)]);
      if (fresh.status === "cancelled") throw new Error("That invoice was cancelled.");
      const room = creditableLines(fresh, cnsNow);
      if (chosen.some((l) => l.qty > (room[l.line]?.max_qty ?? 0) + 1e-9)) throw new Error("Another credit note was made on this invoice meanwhile. Reopen and check the quantities.");
      const t = creditNoteTotals(fresh, chosen);
      const sp = splitCredit(fresh, t.total);
      cn = await base44.entities.CreditNote.create({
        note_number: nextDocNumber("CN", all.map((c) => c.note_number), new Date(`${date}T00:00:00`)),
        date, invoice_id: fresh.id, invoice_number: fresh.invoice_number, invoice_date: fresh.invoice_date,
        party_id: fresh.party_id || "", party_name: fresh.party_name, party_gstin: fresh.party_gstin || "", party_address: fresh.party_address || "", place_of_supply: fresh.place_of_supply || "",
        reason, tax_mode: fresh.tax_mode, restock: moveStock && restock,
        items: t.items.map((l) => ({ line: l.line, product_id: l.product_id || "", description: l.description, hsn_code: l.hsn_code || "", qty: Number(l.qty), unit: l.unit, rate: Number(l.rate), gst_rate: Number(l.gst_rate), amount: l.amount })),
        subtotal: t.subtotal, discount: t.discount, taxable_value: t.taxable, cgst: t.cgst, sgst: t.sgst, igst: t.igst, total: t.total,
        applied_to_invoice: sp.onInvoice, to_advance: sp.overflow, status: "active", notes,
      });
      const credited = r2((Number(fresh.credited_amount) || 0) + sp.onInvoice);
      await base44.entities.Invoice.update(fresh.id, { credited_amount: credited, status: paymentStatus(fresh, Number(fresh.paid_amount) || 0, Number(fresh.settled_discount) || 0, credited) });
      if (sp.overflow >= 0.5) {
        const adv = await base44.entities.Advance.create({
          party_id: fresh.party_id || "", party_name: fresh.party_name, amount: sp.overflow, applied_amount: 0, date, source: "credit_note", credit_note_id: cn.id,
          reference: cn.note_number, notes: `Credit on ${fresh.invoice_number}, which was already paid`, status: "active",
        });
        await base44.entities.CreditNote.update(cn.id, { advance_id: adv.id });
      }
    } catch (err) {
      toast.error(err?.message || "Could not make this credit note");
      setSaving(false);
      return;
    }
    if (moveStock && restock) {
      for (const l of chosen.filter((x) => x.product_id)) {
        try {
          const p = await base44.entities.Product.get(l.product_id);
          await base44.entities.Product.update(p.id, { stock_qty: (Number(p.stock_qty) || 0) + Number(l.qty) });
          await base44.entities.StockMovement.create({ product_id: p.id, product_name: p.name, type: "in", quantity: Number(l.qty), unit: l.unit, reference: `${cn.note_number} (return on ${invoice.invoice_number})`, party_name: invoice.party_name, date });
        } catch {
          toast.error(`Credit note saved, but stock was not updated for ${l.description}. Check Stock.`);
        }
      }
    }
    toast.success(`Credit note ${cn.note_number} made`);
    navigate({ to: "/credit-notes/$docId", params: { docId: cn.id }, search: search.party ? { party: String(search.party) } : {} });
  };

  return (
    <>
      <PageHeader eyebrow="Sales" title="New credit note" description="Pick the invoice, then how much of each line to credit. Rates and GST come from the invoice, so the tax reversed matches the tax charged." actions={<BackTo search={search} list="/credit-notes" listLabel="Credit notes" />} />
      <form onSubmit={submit} className="space-y-6">
        <div className="panel grid grid-cols-1 gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Against invoice" className="lg:col-span-2">
            <Picker value={invoiceId} onChange={setInvoiceId} placeholder="Choose invoice" options={pickable.sort((a, b) => String(b.invoice_date).localeCompare(String(a.invoice_date))).map((i) => ({ value: i.id, label: `${i.invoice_number} · ${i.party_name} · ${inr(i.total)}` }))} />
          </Field>
          <Field label="Date"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Reason"><Picker value={reason} onChange={setReason} options={CREDIT_REASONS} /></Field>
        </div>

        {invoice ? (
          <div className="panel overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
              <div>
                <h2 className="font-heading text-sm font-semibold">Lines on {invoice.invoice_number}</h2>
                <p className="text-[12px] text-muted-foreground">{invoice.party_name} · {formatDate(invoice.invoice_date)} · still owed {inr(invoiceBalance(invoice))}</p>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={() => setQty(Object.fromEntries(lines.map((l) => [l.line, l.max_qty])))}>Credit everything left</Button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left">
                <thead>
                  <tr className="border-y border-border bg-muted/40 text-[11px] text-muted-foreground">
                    <th className="px-5 py-2.5 font-semibold">Description</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Invoiced</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Credited before</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Rate</th>
                    <th className="px-3 py-2.5 text-right font-semibold">Credit now</th>
                    <th className="px-5 py-2.5 text-right font-semibold">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {lines.map((l) => {
                    const v = Math.min(Number(qty[l.line]) || 0, l.max_qty);
                    return (
                      <tr key={l.line} className={l.max_qty <= 0 ? "opacity-50" : ""}>
                        <td className="px-5 py-2.5 text-[13px]">{l.description}<span className="ml-2 text-[11.5px] text-muted-foreground">{l.gst_rate}% GST</span></td>
                        <td className="num px-3 py-2.5 text-right text-[13px]">{l.invoiced_qty} {l.unit}</td>
                        <td className="num px-3 py-2.5 text-right text-[13px] text-muted-foreground">{l.credited_qty || "—"}</td>
                        <td className="num px-3 py-2.5 text-right text-[13px]">{inr(l.rate, 2)}</td>
                        <td className="px-3 py-2.5 text-right">
                          <Input type="number" min="0" max={l.max_qty} step="any" disabled={l.max_qty <= 0} value={qty[l.line] ?? ""} onChange={(e) => setQty((q) => ({ ...q, [l.line]: e.target.value }))} className="ml-auto h-9 w-24 text-right" aria-label={`Quantity to credit for ${l.description}`} />
                          {Number(qty[l.line]) > l.max_qty ? <p className="mt-1 text-[11px] text-rose-600">Max {l.max_qty}</p> : null}
                        </td>
                        <td className="num px-5 py-2.5 text-right text-[13px] font-semibold">{v ? inr(v * Number(l.rate), 2) : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="panel p-8 text-center text-[13px] text-muted-foreground">Choose an invoice to see its lines.</div>
        )}

        {invoice ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
            <div className="panel space-y-4 p-5 lg:col-span-3">
              {moveStock ? (
                <label className="flex items-start gap-2.5 text-[13px]">
                  <input type="checkbox" checked={restock} onChange={(e) => setRestock(e.target.checked)} className="mt-0.5 h-4 w-4" />
                  <span><span className="font-semibold">Put the goods back into stock</span><span className="block text-[12px] text-muted-foreground">Only lines picked from Stock items move. Untick if the goods are scrap.</span></span>
                </label>
              ) : null}
              <Field label="Notes"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder="What came back, condition, who approved" /></Field>
            </div>
            <div className="panel p-5 lg:col-span-2">
              <div className="space-y-2.5 text-[14px]">
                <Line label="Subtotal" value={inr(totals.subtotal, 2)} />
                {totals.discount > 0 ? <Line label="Invoice discount carried" value={`−${inr(totals.discount, 2)}`} /> : null}
                <Line label="Taxable value" value={inr(totals.taxable, 2)} />
                {invoice.tax_mode === "inter" ? <Line label="IGST reversed" value={inr(totals.igst, 2)} /> : (<><Line label="CGST reversed" value={inr(totals.cgst, 2)} /><Line label="SGST reversed" value={inr(totals.sgst, 2)} /></>)}
                <div className="flex items-baseline justify-between border-t border-border pt-3">
                  <span className="font-heading text-sm font-semibold">Credit total</span>
                  <span className="num font-display text-3xl">{inr(totals.total)}</span>
                </div>
                {totals.total > 0 ? (
                  <p className="rounded-md bg-muted/60 p-2.5 text-[12px] text-muted-foreground">
                    {split.overflow >= 0.5
                      ? `${inr(split.onInvoice)} comes off this invoice. The other ${inr(split.overflow)} was already paid, so it becomes an advance ${invoice.party_name} can use on the next invoice.`
                      : `The invoice balance drops to ${inr(invoiceBalance(invoice) - split.onInvoice)}.`}
                  </p>
                ) : null}
              </div>
              <Button type="submit" className="mt-5 w-full" disabled={saving || !chosen.length}>{saving ? "Saving…" : "Make credit note"}</Button>
            </div>
          </div>
        ) : null}
      </form>
    </>
  );
}

function CreditNoteDetail() {
  const { docId } = CreditNoteDetailRoute.useParams();
  const search = useSearch();
  const { doc, loading, reload } = useDoc("CreditNote", docId);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  if (loading && !doc) return <p className="py-20 text-center text-xs text-muted-foreground">Loading…</p>;
  if (!doc) return <Missing what="Credit note" to="/credit-notes" />;
  const cancelled = doc.status === "cancelled";

  const cancel = async () => {
    setBusy(true);
    try {
      const fresh = await base44.entities.CreditNote.get(doc.id);
      if (fresh.status === "cancelled") return reload();
      if (fresh.advance_id) {
        const adv = await base44.entities.Advance.get(fresh.advance_id);
        if ((Number(adv.applied_amount) || 0) >= 0.5) throw new Error(`${inr(adv.applied_amount)} of the advance from this credit note was already used on another invoice. Undo that first.`);
        await base44.entities.Advance.update(adv.id, { status: "cancelled" });
      }
      const inv = await base44.entities.Invoice.get(fresh.invoice_id);
      const credited = Math.max(0, r2((Number(inv.credited_amount) || 0) - (Number(fresh.applied_to_invoice) || 0)));
      await base44.entities.Invoice.update(inv.id, { credited_amount: credited, status: paymentStatus(inv, Number(inv.paid_amount) || 0, Number(inv.settled_discount) || 0, credited) });
      await base44.entities.CreditNote.update(fresh.id, { status: "cancelled" });
      if (fresh.restock) {
        for (const l of (fresh.items || []).filter((x) => x.product_id)) {
          try {
            const p = await base44.entities.Product.get(l.product_id);
            await base44.entities.Product.update(p.id, { stock_qty: (Number(p.stock_qty) || 0) - Number(l.qty) });
            await base44.entities.StockMovement.create({ product_id: p.id, product_name: p.name, type: "out", quantity: Number(l.qty), unit: l.unit, reference: `${fresh.note_number} cancelled`, party_name: fresh.party_name, date: todayISO() });
          } catch {
            toast.error(`Stock not reversed for ${l.description}. Check Stock.`);
          }
        }
      }
      toast.success("Credit note cancelled and the invoice balance restored");
      setConfirm(false);
      reload();
    } catch (err) {
      toast.error(err?.message || "Could not cancel this credit note");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="print:hidden">
        <PageHeader
          eyebrow="Credit note"
          title={doc.note_number}
          description={`${doc.party_name} · against ${doc.invoice_number} · ${formatDate(doc.date)}`}
          actions={
            <>
              <BackTo search={search} list="/credit-notes" listLabel="Credit notes" />
              <Button variant="outline" className="gap-1.5" onClick={() => window.print()}><Printer className="h-4 w-4" /> Print</Button>
              <Button asChild variant="outline" className="gap-1.5"><Link to="/invoices/$invoiceId" params={{ invoiceId: doc.invoice_id }}>Open {doc.invoice_number}</Link></Button>
            </>
          }
        />
      </div>
      <DocPaper
        kind="Credit note"
        number={doc.note_number}
        status={doc.status}
        banner={cancelled ? "Cancelled. The invoice balance and stock were put back." : null}
        party={{ name: doc.party_name, address: doc.party_address, gstin: doc.party_gstin }}
        meta={[{ label: "Date", value: formatDate(doc.date) }, { label: "Original invoice", value: `${doc.invoice_number} · ${formatDate(doc.invoice_date)}` }, { label: "Reason", value: creditReasonLabel(doc.reason) }, { label: "Place of supply", value: doc.place_of_supply }]}
        notes={doc.notes}
        footer={<CompanyFoot bank={false} />}
      >
        <DocItems items={doc.items} />
        <DocTotals
          doc={doc}
          totalLabel="Credit total"
          extra={
            <div className="space-y-1.5 border-t border-border pt-2 text-[12.5px] print:hidden">
              <Line label="Off the invoice" value={inr(doc.applied_to_invoice)} />
              {Number(doc.to_advance) > 0 ? <Line label="Kept as advance" value={inr(doc.to_advance)} /> : null}
              {doc.restock ? <p className="text-right text-[11.5px] text-muted-foreground">Goods went back into stock</p> : null}
            </div>
          }
        />
      </DocPaper>
      {!cancelled ? (
        <div className="mx-auto mt-6 flex max-w-3xl justify-end print:hidden">
          <Button variant="outline" className="gap-1.5" onClick={() => setConfirm(true)}><Undo2 className="h-4 w-4" /> Cancel credit note</Button>
        </div>
      ) : null}
      <Confirm open={confirm} onOpenChange={setConfirm} title={`Cancel ${doc.note_number}?`} body={`${doc.invoice_number} goes back to owing this amount${doc.restock ? ", and the returned goods leave stock again" : ""}. The number is kept as cancelled.`} action="Cancel credit note" busy={busy} onConfirm={cancel} />
    </>
  );
}

/* ================= Delivery challan ================= */

const blankLine = () => ({ description: "", qty: 1, unit: "pcs" });

function ChallanForm() {
  const navigate = useNavigate();
  const search = useSearch();
  const { items: parties } = useCollection("Party", { limit: 2000, sort: "name" });
  const { items: invoices } = useCollection("Invoice", { limit: 5000 });
  const { items: sites } = useCollection("Site", { limit: 2000, sort: "name" });
  const [partyId, setPartyId] = useState(search.party ? String(search.party) : "");
  const [invoiceId, setInvoiceId] = useState(search.invoice ? String(search.invoice) : "");
  const [siteId, setSiteId] = useState("");
  const [date, setDate] = useState(todayISO());
  const [purpose, setPurpose] = useState("supply");
  const [vehicle, setVehicle] = useState("");
  const [driver, setDriver] = useState("");
  const [driverPhone, setDriverPhone] = useState("");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [items, setItems] = useState([blankLine()]);
  const [saving, setSaving] = useState(false);

  const party = parties.find((p) => p.id === partyId);
  const invoice = invoices.find((i) => i.id === invoiceId);
  const partySites = sites.filter((s) => !partyId || s.party_id === partyId);

  // Picking an invoice fills the party and the goods.
  useEffect(() => {
    if (!invoice) return;
    if (invoice.party_id) setPartyId(invoice.party_id);
    setItems((invoice.items || []).map((l) => ({ description: l.description, qty: l.qty, unit: l.unit || "pcs" })));
  }, [invoice?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const s = sites.find((x) => x.id === siteId);
    setAddress(s ? [s.name, s.address, s.city].filter(Boolean).join(", ") : party ? partyAddress(party) : "");
  }, [siteId, party?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const update = (i, patch) => setItems((rows) => rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const rows = items.filter((l) => String(l.description || "").trim() && Number(l.qty) > 0);

  const submit = async (e) => {
    e.preventDefault();
    if (!partyId) return toast.error("Pick the party");
    if (!rows.length) return toast.error("Add at least one item with a quantity");
    setSaving(true);
    try {
      const existing = list(await base44.entities.DeliveryChallan.filter({}, ALL));
      const site = sites.find((s) => s.id === siteId);
      const saved = await base44.entities.DeliveryChallan.create({
        challan_number: nextDocNumber("DC", existing.map((d) => d.challan_number), new Date(`${date}T00:00:00`)),
        challan_date: date, purpose, party_id: party.id, party_name: party.name, party_gstin: party.gstin || "", party_address: partyAddress(party),
        delivery_address: address, site_id: site?.id || "", site_name: site?.name || "", invoice_id: invoice?.id || "", invoice_number: invoice?.invoice_number || "",
        vehicle_number: vehicle.toUpperCase(), driver_name: driver, driver_phone: driverPhone,
        items: rows.map((l) => ({ description: l.description, qty: Number(l.qty), unit: l.unit })), status: "dispatched", notes,
      });
      toast.success(`Challan ${saved.challan_number} made`);
      navigate({ to: "/challans/$docId", params: { docId: saved.id }, search: search.party ? { party: String(search.party) } : search.invoice ? { invoice: String(search.invoice) } : {} });
    } catch {
      toast.error("Could not save this challan");
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader eyebrow="Sales" title="New delivery challan" description="Prints for the driver and gets signed by the person receiving. Stock and money are not changed: the invoice does that." actions={<BackTo search={search} list="/challans" listLabel="Challans" />} />
      <form onSubmit={submit} className="space-y-6">
        <div className="panel grid grid-cols-1 gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Party" className="lg:col-span-2"><Picker value={partyId} onChange={(v) => { setPartyId(v); setSiteId(""); }} placeholder="Choose party" options={parties.map((p) => ({ value: p.id, label: p.name }))} /></Field>
          <Field label="Date"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Purpose"><Picker value={purpose} onChange={setPurpose} options={CHALLAN_PURPOSE} /></Field>
          <Field label="Against invoice (optional)" className="lg:col-span-2" hint="Fills in the goods from the invoice">
            <Picker value={invoiceId} onChange={setInvoiceId} placeholder="None" options={[{ value: "", label: "None" }, ...invoices.filter((i) => i.status !== "cancelled" && (!partyId || i.party_id === partyId)).map((i) => ({ value: i.id, label: `${i.invoice_number} · ${inr(i.total)}` }))]} />
          </Field>
          <Field label="To site (optional)" className="lg:col-span-2">
            <Picker value={siteId} onChange={setSiteId} placeholder="None" options={[{ value: "", label: "None" }, ...partySites.map((s) => ({ value: s.id, label: s.name }))]} />
          </Field>
          <Field label="Deliver to" className="sm:col-span-2 lg:col-span-4"><Textarea rows={2} value={address} onChange={(e) => setAddress(e.target.value)} /></Field>
          <Field label="Vehicle number"><Input value={vehicle} onChange={(e) => setVehicle(e.target.value)} placeholder="JK01AB1234" className="uppercase" /></Field>
          <Field label="Driver"><Input value={driver} onChange={(e) => setDriver(e.target.value)} /></Field>
          <Field label="Driver phone"><Input value={driverPhone} onChange={(e) => setDriverPhone(e.target.value)} inputMode="tel" /></Field>
        </div>
        <div className="panel overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-5 py-4">
            <h2 className="font-heading text-sm font-semibold">Goods sent</h2>
            <Button type="button" variant="outline" className="gap-1" onClick={() => setItems((r) => [...r, blankLine()])}><Plus className="h-4 w-4" /> Add row</Button>
          </div>
          <table className="w-full text-left">
            <thead>
              <tr className="border-y border-border bg-muted/40 text-[11px] text-muted-foreground">
                <th className="px-5 py-2.5 font-semibold">Description</th>
                <th className="px-3 py-2.5 text-right font-semibold">Qty</th>
                <th className="px-3 py-2.5 font-semibold">Unit</th>
                <th />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {items.map((l, i) => (
                <tr key={i}>
                  <td className="px-5 py-2.5"><Input value={l.description} onChange={(e) => update(i, { description: e.target.value })} placeholder="Casement window 4x5 ft, white" aria-label={`Goods row ${i + 1}`} /></td>
                  <td className="px-3 py-2.5"><Input type="number" min="0" step="any" value={l.qty} onChange={(e) => update(i, { qty: e.target.value })} className="ml-auto w-24 text-right" aria-label={`Quantity row ${i + 1}`} /></td>
                  <td className="px-3 py-2.5"><Picker value={l.unit} onChange={(v) => update(i, { unit: v })} options={UNITS} className="w-[90px]" /></td>
                  <td className="px-3 py-2.5"><button type="button" onClick={() => setItems((r) => (r.length === 1 ? [blankLine()] : r.filter((_, j) => j !== i)))} aria-label="Remove row" className="rounded-md p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"><Trash2 className="h-4 w-4" strokeWidth={1.7} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="panel flex flex-wrap items-end gap-4 p-5">
          <Field label="Notes" className="min-w-[260px] flex-1"><Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Handle glass with care" /></Field>
          <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Make challan"}</Button>
        </div>
      </form>
    </>
  );
}

function ChallanDetail() {
  const { docId } = ChallanDetailRoute.useParams();
  const search = useSearch();
  const { doc, loading, reload } = useDoc("DeliveryChallan", docId);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [receiver, setReceiver] = useState("");
  if (loading && !doc) return <p className="py-20 text-center text-xs text-muted-foreground">Loading…</p>;
  if (!doc) return <Missing what="Challan" to="/challans" />;
  const setStatus = async (status, extra = {}, msg = "Updated") => {
    setBusy(true);
    try {
      await base44.entities.DeliveryChallan.update(doc.id, { status, ...extra });
      toast.success(msg);
      setConfirm(false);
      reload();
    } catch {
      toast.error("Could not update this challan");
    } finally {
      setBusy(false);
    }
  };
  const open = doc.status === "dispatched";
  return (
    <>
      <div className="print:hidden">
        <PageHeader
          eyebrow="Delivery challan"
          title={doc.challan_number}
          description={`${doc.party_name} · ${formatDate(doc.challan_date)}`}
          actions={
            <>
              <BackTo search={search} list="/challans" listLabel="Challans" />
              <Button variant="outline" className="gap-1.5" onClick={() => window.print()}><Printer className="h-4 w-4" /> Print</Button>
              {doc.invoice_id ? <Button asChild variant="outline" className="gap-1.5"><Link to="/invoices/$invoiceId" params={{ invoiceId: doc.invoice_id }}>Open {doc.invoice_number}</Link></Button> : null}
            </>
          }
        />
      </div>
      <DocPaper
        kind="Delivery challan"
        number={doc.challan_number}
        status={doc.status}
        banner={doc.status === "delivered" ? `Delivered${doc.received_by ? ` · received by ${doc.received_by}` : ""}${doc.delivered_on ? ` on ${formatDate(doc.delivered_on)}` : ""}.` : doc.status === "cancelled" ? "Cancelled." : null}
        party={{ label: "Consignee", name: doc.party_name, address: doc.delivery_address || doc.party_address, gstin: doc.party_gstin }}
        meta={[
          { label: "Date", value: formatDate(doc.challan_date) },
          { label: "Purpose", value: challanPurposeLabel(doc.purpose) },
          { label: "Invoice", value: doc.invoice_number },
          { label: "Site", value: doc.site_name },
          { label: "Vehicle", value: doc.vehicle_number },
          { label: "Driver", value: [doc.driver_name, doc.driver_phone].filter(Boolean).join(" · ") },
        ]}
        notes={doc.notes}
        footer={
          <div className="mt-12 grid grid-cols-2 gap-10 text-[12px] text-muted-foreground">
            <div className="border-t border-border pt-2"><SignedFor /></div>
            <div className="border-t border-border pt-2 text-right">Received in good condition · name, sign and date</div>
          </div>
        }
      >
        <DocItems items={doc.items} money={false} />
        {doc.purpose !== "supply" ? <p className="mt-4 text-[11.5px] text-muted-foreground">Not a sale. Goods sent for {challanPurposeLabel(doc.purpose).toLowerCase()}.</p> : null}
      </DocPaper>
      {open ? (
        <div className="mx-auto mt-6 flex max-w-3xl flex-wrap items-end justify-end gap-3 print:hidden">
          <Field label="Received by"><Input value={receiver} onChange={(e) => setReceiver(e.target.value)} placeholder="Name at site" className="w-56" /></Field>
          <Button className="gap-1.5" disabled={busy} onClick={() => setStatus("delivered", { received_by: receiver.trim(), delivered_on: todayISO() }, "Marked delivered")}><PackageCheck className="h-4 w-4" /> Mark delivered</Button>
          <Button variant="outline" className="gap-1.5" disabled={busy} onClick={() => setConfirm(true)}><Ban className="h-4 w-4" /> Cancel</Button>
        </div>
      ) : doc.status === "delivered" && doc.purpose === "approval" ? (
        <div className="mx-auto mt-6 flex max-w-3xl justify-end print:hidden">
          <Button variant="outline" className="gap-1.5" disabled={busy} onClick={() => setStatus("returned", { returned_on: todayISO() }, "Marked returned")}><Undo2 className="h-4 w-4" /> Goods came back</Button>
        </div>
      ) : null}
      <Confirm open={confirm} onOpenChange={setConfirm} title={`Cancel ${doc.challan_number}?`} body="It stays in the list as cancelled." action="Cancel challan" busy={busy} onConfirm={() => setStatus("cancelled", {}, "Challan cancelled")} />
    </>
  );
}

function SignedFor() {
  return <>For {useCompany()?.name || "LeCasa"}</>;
}
