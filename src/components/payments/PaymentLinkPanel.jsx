// On an invoice: make a Razorpay or PayU link for the balance, share it, and see when it is paid.
import { useEffect, useState } from "react";
import { Link2, Copy, RefreshCw, MessageCircle, Ban } from "lucide-react";
import { toast } from "sonner";
import { base44 } from "@/api/base44Client";
import { IS_REMOTE, pay } from "@/api/remote";
import StatusPill from "@/components/common/StatusPill";
import { Button } from "@/components/ui/button";
import { inr } from "@/lib/format";

const NAME = { razorpay: "Razorpay", payu: "PayU" };
const TONE = { created: "blue", partially_paid: "amber", paid: "green", expired: "gray", cancelled: "gray" };

export default function PaymentLinkPanel({ invoice, balance, partyPhone, onPaid }) {
  const [links, setLinks] = useState([]);
  const [cfg, setCfg] = useState(null);
  const [busy, setBusy] = useState("");

  const load = () => base44.entities.PaymentLink.filter({ invoice_id: invoice.id }, { sort: "-created_date", limit: 20 }).then(setLinks).catch(() => setLinks([]));
  useEffect(() => {
    if (!IS_REMOTE) return;
    load();
    pay("pay_config").then(setCfg).catch(() => setCfg(null));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoice.id]);

  if (!IS_REMOTE) {
    return <p className="mt-4 rounded-lg bg-muted px-3 py-2 text-[12px] text-muted-foreground print:hidden">Razorpay and PayU payment links work on the live site.</p>;
  }
  const enabled = cfg ? ["razorpay", "payu"].filter((p) => cfg[p].links) : [];
  const open = links.filter((l) => ["created", "partially_paid"].includes(l.status));

  const make = async (provider, notify) => {
    setBusy(provider);
    try {
      const l = await pay("pay_link_create", { invoice: invoice.id, provider, notify });
      toast.success(l.reused ? "This link is still open" : `${NAME[provider]} link ready`);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy("");
    }
  };
  const check = async () => {
    setBusy("check");
    try {
      const r = await pay("pay_link_sync", { invoice: invoice.id });
      const paid = r.links.filter((l) => l.status === "paid" || l.status === "partially_paid").length;
      toast.success(paid ? "Payment found and recorded" : "No new payment yet");
      await load();
      onPaid?.();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy("");
    }
  };
  const cancel = async (l) => {
    try {
      await pay("pay_link_cancel", { id: l.id });
      toast.success("Link cancelled");
      load();
    } catch (err) {
      toast.error(err.message);
    }
  };
  const copy = async (url) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    } catch {
      toast.message(url);
    }
  };
  const wa = (l) => {
    const text = `Dear ${invoice.party_name}, please pay ${inr(l.amount)} for invoice ${invoice.invoice_number} from LeCasa here: ${l.url}`;
    const phone = String(partyPhone || "").replace(/\D/g, "").slice(-10);
    return `https://wa.me/${phone ? `91${phone}` : ""}?text=${encodeURIComponent(text)}`;
  };

  return (
    <div className="panel mx-auto mt-5 max-w-3xl p-5 print:hidden">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-heading text-sm font-semibold">Collect online</h2>
          <p className="text-[12px] text-muted-foreground">{balance > 0 ? `Send the client a link for ${inr(balance)}. When they pay, it is recorded on this invoice.` : "Paid in full."}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {open.length ? <Button variant="outline" className="gap-1.5" onClick={check} disabled={!!busy}><RefreshCw className="h-4 w-4" /> {busy === "check" ? "Checking…" : "Check payment"}</Button> : null}
          {balance > 0 && cfg
            ? enabled.map((p) => (
                <Button key={p} className="gap-1.5" onClick={() => make(p, true)} disabled={!!busy}>
                  <Link2 className="h-4 w-4" /> {busy === p ? "Creating…" : `${NAME[p]} link`}
                </Button>
              ))
            : null}
        </div>
      </div>
      {cfg && !enabled.length ? <p className="mt-3 text-[12px] text-amber-700 dark:text-amber-400">No gateway is set up yet. Add Razorpay or PayU keys in Cloudflare (see SETUP.md).</p> : null}
      {links.length ? (
        <ul className="mt-4 divide-y divide-border border-t border-border">
          {links.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="min-w-0">
                <p className="text-[13px] font-semibold">{NAME[l.provider]} · {inr(l.amount)} <StatusPill label={l.status.replace(/_/g, " ")} tone={TONE[l.status]} className="ml-1 align-middle" /></p>
                <a href={l.url} target="_blank" rel="noreferrer" className="block truncate text-[12px] text-clay hover:underline">{l.url}</a>
                {l.amount_recorded ? <p className="text-[12px] text-muted-foreground">{inr(l.amount_recorded)} received</p> : null}
                {l.note ? <p className="text-[12px] text-amber-700 dark:text-amber-400">{l.note}</p> : null}
              </div>
              {["created", "partially_paid"].includes(l.status) ? (
                <div className="flex gap-1">
                  <Button variant="outline" size="sm" className="gap-1" onClick={() => copy(l.url)}><Copy className="h-3.5 w-3.5" /> Copy</Button>
                  <Button asChild variant="outline" size="sm" className="gap-1"><a href={wa(l)} target="_blank" rel="noreferrer"><MessageCircle className="h-3.5 w-3.5" /> WhatsApp</a></Button>
                  {l.provider === "razorpay" ? <Button variant="ghost" size="sm" aria-label="Cancel link" onClick={() => cancel(l)}><Ban className="h-3.5 w-3.5" /></Button> : null}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
