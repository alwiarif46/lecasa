// Your company on printed documents: the heading, and the bank details, terms and signature at the foot.
import { Link } from "@tanstack/react-router";
import { Logo } from "@/components/brand/Logo";
import { companyAddress, companyContact, hasBank, useCompany } from "@/lib/company";

export function CompanyHead() {
  const c = useCompany();
  return (
    <div className="flex min-w-0 flex-wrap items-start gap-x-5 gap-y-3">
      <Logo className="h-24" />
      <div className="max-w-[300px] text-[12px] leading-relaxed text-muted-foreground">
        {c?.name ? (
          <>
            <p className="text-sm font-semibold text-foreground">{c.name}</p>
            {companyAddress(c) ? <p>{companyAddress(c)}</p> : null}
            {c.gstin ? <p className="num uppercase">GSTIN {c.gstin}</p> : null}
            {companyContact(c) ? <p>{companyContact(c)}</p> : null}
          </>
        ) : (
          <>
            <p>UPVC doors and windows</p>
            {c ? <Link to="/company" className="font-semibold text-clay underline print:hidden">Add your company name, address and GSTIN</Link> : null}
          </>
        )}
      </div>
    </div>
  );
}

/** bank false leaves out the bank details and terms (credit notes). */
export function CompanyFoot({ bank = true }) {
  const c = useCompany();
  if (!c?.name) return null;
  const rows = [["Bank", c.bank_name], ["Account name", c.bank_account_name || c.name], ["Account no.", c.bank_account], ["IFSC", c.bank_ifsc], ["UPI", c.upi_id]].filter(([, v]) => v);
  return (
    <div className="mt-8 grid grid-cols-1 gap-8 border-t border-border pt-5 text-[12px] sm:grid-cols-2 print:grid-cols-2" style={{ breakInside: "avoid" }}>
      <div className="space-y-4">
        {bank && hasBank(c) ? (
          <div>
            <p className="eyebrow mb-1.5">Pay to</p>
            {rows.map(([k, v]) => <p key={k}><span className="inline-block w-24 text-muted-foreground">{k}</span><span className="num font-medium">{v}</span></p>)}
          </div>
        ) : null}
        {bank && c.terms ? (
          <div>
            <p className="eyebrow mb-1.5">Terms</p>
            <p className="whitespace-pre-wrap leading-relaxed text-muted-foreground">{c.terms}</p>
          </div>
        ) : null}
      </div>
      <div className="flex flex-col justify-end text-right">
        <p className="font-semibold">For {c.name}</p>
        <p className="mt-14 text-muted-foreground">Authorised signatory</p>
      </div>
    </div>
  );
}
