// The printed page shared by proformas, credit notes and delivery challans (same look as the invoice).
import StatusPill from "@/components/common/StatusPill";
import { inr } from "@/lib/format";

export function DocPaper({ kind, number, status, banner, party, meta = [], children, notes, footer }) {
  return (
    <div className="panel mx-auto max-w-3xl p-6 sm:p-9">
      {banner ? <p className="mb-5 rounded-lg bg-muted px-3 py-2 text-center text-[13px] font-semibold">{banner}</p> : null}
      <div className="flex flex-wrap items-start justify-between gap-6 border-b border-border pb-6">
        <div>
          <p className="font-display text-3xl tracking-tight">LeCasa</p>
          <p className="mt-1 text-[12px] text-muted-foreground">UPVC doors and windows</p>
        </div>
        <div className="text-right">
          <p className="eyebrow">{kind}</p>
          <p className="num mt-1 text-sm font-semibold">{number}</p>
          {status ? <div className="mt-2 flex justify-end"><StatusPill label={status} /></div> : null}
        </div>
      </div>
      <div className="grid grid-cols-1 gap-6 py-6 sm:grid-cols-2">
        <div>
          <p className="eyebrow">{party?.label || "Billed to"}</p>
          <p className="mt-2 text-sm font-semibold">{party?.name || "—"}</p>
          {party?.address ? <p className="mt-1 max-w-[280px] text-[13px] leading-relaxed text-muted-foreground">{party.address}</p> : null}
          {party?.gstin ? <p className="num mt-1 text-[12px] uppercase text-muted-foreground">GSTIN {party.gstin}</p> : null}
        </div>
        <div className="space-y-1.5 text-[13px] sm:text-right">
          {meta.filter((m) => m && m.value).map((m) => (
            <div key={m.label} className="flex justify-between gap-6 sm:justify-end">
              <span className="text-muted-foreground">{m.label}</span>
              <span className="num font-medium">{m.value}</span>
            </div>
          ))}
        </div>
      </div>
      {children}
      {notes ? <p className="mt-6 whitespace-pre-wrap border-t border-border pt-4 text-[13px] leading-relaxed text-muted-foreground">{notes}</p> : null}
      {footer}
    </div>
  );
}

/** Item table; money columns are left out for a delivery challan. */
export function DocItems({ items = [], money = true }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[480px] text-left">
        <thead>
          <tr className="border-y border-border bg-muted/40 text-[11px] text-muted-foreground">
            <th className="py-2.5 pr-3 font-semibold">#</th>
            <th className="py-2.5 pr-3 font-semibold">Description</th>
            {money ? <th className="px-2 py-2.5 font-semibold">HSN</th> : null}
            <th className="px-2 py-2.5 text-right font-semibold">Qty</th>
            {money ? <th className="px-2 py-2.5 text-right font-semibold">Rate</th> : null}
            {money ? <th className="px-2 py-2.5 text-right font-semibold">GST</th> : null}
            {money ? <th className="py-2.5 pl-3 text-right font-semibold">Amount</th> : null}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {items.map((item, i) => (
            <tr key={i}>
              <td className="num py-3 pr-3 text-[12px] text-muted-foreground">{i + 1}</td>
              <td className="py-3 pr-3 text-[13px] font-medium">{item.description}</td>
              {money ? <td className="num px-2 py-3 text-[12px] text-muted-foreground">{item.hsn_code || "—"}</td> : null}
              <td className="num px-2 py-3 text-right text-[13px]">{item.qty} {item.unit}</td>
              {money ? <td className="num px-2 py-3 text-right text-[13px]">{inr(item.rate, 2)}</td> : null}
              {money ? <td className="num px-2 py-3 text-right text-[12px] text-muted-foreground">{item.gst_rate}%</td> : null}
              {money ? <td className="num py-3 pl-3 text-right text-[13px] font-semibold">{inr(item.amount, 2)}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DocTotals({ doc, totalLabel = "Total", extra }) {
  return (
    <div className="mt-6 flex justify-end">
      <div className="w-full max-w-[300px] space-y-2 text-[13px]">
        <Line label="Subtotal" value={inr(doc.subtotal, 2)} />
        {Number(doc.discount) > 0 ? <Line label="Discount" value={`−${inr(doc.discount, 2)}`} /> : null}
        <Line label="Taxable value" value={inr(doc.taxable_value ?? doc.subtotal, 2)} />
        {Number(doc.cgst) > 0 ? (
          <>
            <Line label="CGST" value={inr(doc.cgst, 2)} />
            <Line label="SGST" value={inr(doc.sgst, 2)} />
          </>
        ) : null}
        {Number(doc.igst) > 0 ? <Line label="IGST" value={inr(doc.igst, 2)} /> : null}
        <div className="flex items-baseline justify-between border-t border-border pt-2.5">
          <span className="font-heading text-sm font-semibold">{totalLabel}</span>
          <span className="num font-display text-2xl">{inr(doc.total)}</span>
        </div>
        {extra}
      </div>
    </div>
  );
}

export function Line({ label, value, strong }) {
  return (
    <div className={`flex justify-between ${strong ? "font-semibold" : ""}`}>
      <span className={strong ? "" : "text-muted-foreground"}>{label}</span>
      <span className="num">{value}</span>
    </div>
  );
}

export const partyAddress = (p) => [p?.billing_address, p?.city, p?.state, p?.pincode].filter(Boolean).join(", ");
