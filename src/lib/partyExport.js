// Party statement: PDF to send to the client, CSV for the accountant, and a WhatsApp reminder.
import { jsPDF } from "jspdf";
import { formatDate, inr } from "@/lib/format";
import { downloadCsv, safeFilePart } from "@/lib/csv";
import { companyAddress, getCompany } from "@/lib/company";
import logoPng from "@/assets/logo.png?inline";

/** Lé-Casa logo at the top left of a PDF page; returns the height used. */
export function pdfLogo(doc, x, y, width = 20) {
  const h = width / (914 / 788);
  try {
    doc.addImage(logoPng, "PNG", x, y, width, h);
  } catch {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.text("Le-Casa", x, y + 6);
  }
  const c = getCompany();
  if (c.name) {
    // The built-in PDF font has Latin letters only.
    const plain = (v) => String(v || "").replace(/[^\x20-\x7e]/g, "");
    const left = x + width + 5;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(20);
    doc.text(doc.splitTextToSize(plain(c.name), 82)[0], left, y + 4);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(110);
    const lines = [...doc.splitTextToSize(plain(companyAddress(c)), 82).slice(0, 2), [c.gstin && `GSTIN ${c.gstin}`, c.phone && `Phone ${plain(c.phone)}`].filter(Boolean).join("   ")].filter(Boolean);
    lines.forEach((l, i) => doc.text(l, left, y + 8 + i * 3.6));
  }
  return h;
}

const rs = (value) => inr(value, 2).replace("₹", "Rs ").replace(/\u00a0/g, " ");
const cut = (value, max) => {
  const text = String(value || "");
  return text.length > max ? `${text.slice(0, max - 3)}...` : text;
};
const period = (from, to) => `${from ? formatDate(from) : "Beginning"} to ${to ? formatDate(to) : "today"}`;
const fileName = (party, from, to, ext) => `statement-${safeFilePart(party.name || "party")}-${safeFilePart(from || "start")}-to-${safeFilePart(to || "today")}.${ext}`;

export function exportStatementCsv(party, ledger, { from, to }) {
  const rows = [
    ["Statement of account", party.name],
    ["Period", period(from, to)],
    ["GSTIN", party.gstin || ""],
    [],
    ["Date", "Particulars", "Reference", "Debit", "Credit", "Balance"],
    ["", from ? "Balance brought forward" : "Opening balance", "", "", "", ledger.opening],
    ...ledger.rows.map((r) => [r.date, r.label, r.ref || "", r.debit || "", r.credit || "", r.balance]),
    [],
    ["", "Totals", "", ledger.debit, ledger.credit, ""],
    ["", "Closing balance", "", "", "", ledger.closing],
  ];
  downloadCsv(fileName(party, from, to, "csv"), rows);
}

export function exportStatementPdf(party, ledger, { from, to, aging, agingLabels }) {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const m = 14;
  const right = W - m;
  const col = { date: m, part: m + 24, ref: m + 80, debit: m + 128, credit: m + 154, bal: right };
  let y = m + 6;

  const ensure = (need) => {
    if (y + need > H - m - 6) {
      doc.addPage();
      y = m + 6;
      head();
    }
  };
  const head = () => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(130);
    doc.text("DATE", col.date, y);
    doc.text("PARTICULARS", col.part, y);
    doc.text("REFERENCE", col.ref, y);
    doc.text("DEBIT", col.debit, y, { align: "right" });
    doc.text("CREDIT", col.credit, y, { align: "right" });
    doc.text("BALANCE", col.bal, y, { align: "right" });
    y += 2;
    doc.setDrawColor(220);
    doc.setLineWidth(0.2);
    doc.line(m, y, right, y);
    y += 5;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(20);
  };

  const logoH = pdfLogo(doc, m, m - 2);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.setTextColor(20);
  doc.text("Statement of Account", right, m + 3, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(120);
  doc.text(`Period: ${period(from, to)}`, right, m + 8.5, { align: "right" });
  doc.setFontSize(7.5);
  y = m - 2 + logoH + 6;
  doc.setDrawColor(225);
  doc.setLineWidth(0.3);
  doc.line(m, y, right, y);
  y += 8;

  doc.setTextColor(20);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text(cut(party.name, 60), m, y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(90);
  const lines = [
    [party.billing_address, party.city, party.state, party.pincode].filter(Boolean).join(", "),
    [party.phone && `Phone ${party.phone}`, party.gstin && `GSTIN ${party.gstin}`].filter(Boolean).join("   "),
  ].filter(Boolean);
  lines.forEach((l) => {
    y += 4.5;
    doc.text(cut(l, 110), m, y);
  });
  y += 10;

  head();
  doc.setFont("helvetica", "italic");
  doc.text(from ? "Balance brought forward" : "Opening balance", col.part, y);
  doc.setFont("helvetica", "normal");
  doc.text(rs(ledger.opening), col.bal, y, { align: "right" });
  y += 6;
  ledger.rows.forEach((r) => {
    ensure(6);
    doc.text(formatDate(r.date), col.date, y);
    doc.text(cut(r.label, 30), col.part, y);
    doc.text(cut(r.ref, 24), col.ref, y);
    if (r.debit) doc.text(rs(r.debit), col.debit, y, { align: "right" });
    if (r.credit) doc.text(rs(r.credit), col.credit, y, { align: "right" });
    doc.text(rs(r.balance), col.bal, y, { align: "right" });
    y += 6;
  });
  ensure(16);
  doc.setDrawColor(40);
  doc.line(m, y - 2, right, y - 2);
  y += 3;
  doc.setFont("helvetica", "bold");
  doc.text("Totals", col.part, y);
  doc.text(rs(ledger.debit), col.debit, y, { align: "right" });
  doc.text(rs(ledger.credit), col.credit, y, { align: "right" });
  y += 7;
  doc.setFontSize(10.5);
  doc.text(ledger.closing >= 0 ? "Balance due" : "Advance with us", col.part, y);
  doc.text(rs(Math.abs(ledger.closing)), col.bal, y, { align: "right" });
  y += 12;

  if (aging && agingLabels) {
    ensure(22);
    doc.setFontSize(10);
    doc.text("Unpaid invoices by age", m, y);
    y += 6;
    const w = (right - m) / agingLabels.length;
    doc.setFontSize(7.5);
    doc.setTextColor(130);
    agingLabels.forEach((b, i) => doc.text(b.label.toUpperCase(), m + w * i, y));
    y += 5;
    doc.setFontSize(9);
    doc.setTextColor(20);
    doc.setFont("helvetica", "normal");
    agingLabels.forEach((b, i) => doc.text(rs(aging[b.key]), m + w * i, y));
  }

  doc.setFontSize(7.5);
  doc.setTextColor(140);
  doc.text(`Generated ${formatDate(new Date())}`, m, H - m);
  doc.save(fileName(party, from, to, "pdf"));
}

/** A short, polite reminder listing what is open. */
export function reminderText(party, summary) {
  const open = summary.dues;
  const lines = [
    `Namaste ${party.contact_person || party.name},`,
    "",
    `Your balance with us is ${inr(summary.balance)}.`,
  ];
  if (open.length) {
    lines.push("", "Open invoices:");
    open.slice(0, 8).forEach(({ invoice: i, due }) => lines.push(`• ${i.invoice_number} of ${formatDate(i.invoice_date)}: ${inr(due)}`));
    if (open.length > 8) lines.push(`• and ${open.length - 8} more`);
  }
  lines.push("", "Please let us know when we can expect the payment. Thank you.");
  return lines.join("\n");
}

export function waLink(phone, text) {
  const digits = String(phone || "").replace(/\D/g, "");
  const num = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${num}?text=${encodeURIComponent(text)}`;
}
