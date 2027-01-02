// "Mark as paid" on a bill records the payment for the whole balance; "Mark as unpaid" undoes it.
import { base44 } from "@/api/base44Client";
import { advanceLeft, planAdvanceUse } from "@/lib/docs";
import { invoiceBalance, paymentStatus } from "@/lib/invoice";

const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;
const list = (p) => (Array.isArray(p) ? p : p?.items ?? []);
const online = (p) => ["razorpay", "payu"].includes(String(p.mode || "").toLowerCase());

/** The payments "Mark as unpaid" takes off: the ones made by marking, else every payment except online ones. */
export function undoable(payments = []) {
  const marked = payments.filter((p) => p.marked_paid);
  return marked.length ? marked : payments.filter((p) => !online(p));
}

const setPaid = (inv, paid) => base44.entities.Invoice.update(inv.id, { paid_amount: Math.max(0, r2(paid)), status: paymentStatus(inv, Math.max(0, r2(paid))) });

/** fromAccount uses money already received on the party's account, so nothing is counted twice. */
export async function markPaid(invoice, { date, mode, reference = "", fromAccount = false }) {
  let inv = await base44.entities.Invoice.get(invoice.id);
  const due = invoiceBalance(inv);
  if (due < 0.01) throw new Error("This bill is already paid.");
  const base = { invoice_id: inv.id, invoice_number: inv.invoice_number, party_name: inv.party_name, marked_paid: true };
  if (!fromAccount) {
    await base44.entities.Payment.create({ ...base, amount: due, date, mode, reference, notes: "Marked as paid" });
    await setPaid(inv, (Number(inv.paid_amount) || 0) + due);
    return due;
  }
  const advances = list(await base44.entities.Advance.filter({ party_id: inv.party_id }, { limit: 5000 }));
  const moves = planAdvanceUse(advances, [inv], { account: true });
  if (moves.reduce((s, m) => s + m.amount, 0) < due - 0.5) throw new Error("There is not enough money on the account to cover this bill.");
  for (const m of moves) {
    const adv = await base44.entities.Advance.get(m.advance.id);
    const amount = r2(Math.min(m.amount, advanceLeft(adv), invoiceBalance(inv)));
    if (amount < 0.01) continue;
    await base44.entities.Payment.create({ ...base, amount, date, mode: "account", advance_id: adv.id, reference: adv.reference || "", notes: `From payment of ${adv.date}` });
    await base44.entities.Advance.update(adv.id, { applied_amount: r2((Number(adv.applied_amount) || 0) + amount) });
    inv = await setPaid(inv, (Number(inv.paid_amount) || 0) + amount);
  }
  return due;
}

/**
 * A payment made by marking is removed. Money that was recorded as a real payment is never lost:
 * it goes back to the party's account.
 */
export async function markUnpaid(invoice) {
  let inv = await base44.entities.Invoice.get(invoice.id);
  const targets = undoable(list(await base44.entities.Payment.filter({ invoice_id: inv.id }, { limit: 1000 })));
  for (const p of targets) {
    const amount = Number(p.amount) || 0;
    if (p.advance_id) {
      const adv = await base44.entities.Advance.get(p.advance_id);
      await base44.entities.Advance.update(adv.id, { applied_amount: Math.max(0, r2((Number(adv.applied_amount) || 0) - amount)) });
    } else if (!p.marked_paid) {
      if (!inv.party_id) throw new Error("This bill is not linked to a party, so its payment has nowhere to go.");
      await base44.entities.Advance.create({
        party_id: inv.party_id, party_name: inv.party_name, amount, applied_amount: 0, date: p.date, mode: p.mode, reference: p.reference || "", source: "account", status: "active",
        notes: [p.notes, `Taken off ${inv.invoice_number}`].filter(Boolean).join(" · "),
      });
    }
    await base44.entities.Payment.delete(p.id);
    inv = await setPaid(inv, (Number(inv.paid_amount) || 0) - amount);
  }
  return targets.length;
}
