// Salary statements as PDF (each employee starts on a new page) or a spreadsheet file.
import { jsPDF } from "jspdf";
import { formatDate, inr } from "@/lib/format";
import { downloadCsv, safeFilePart } from "@/lib/csv";
import { pdfLogo } from "@/lib/partyExport";

const rs = (value) => inr(value, 2).replace("₹", "Rs ").replace(/\u00a0/g, " ");
// The built-in PDF font has Latin letters only.
const cut = (value, max) => {
  const text = String(value || "").replace(/·/g, "-").replace(/[^\x20-\x7e]/g, "");
  return text.length > max ? `${text.slice(0, max - 3)}...` : text;
};
const period = (from, to) => `${from ? formatDate(from) : "Beginning"} to ${formatDate(to)}`;
const fileName = (list, from, to, ext) => `salary-statement-${list.length === 1 ? safeFilePart(list[0].staff.name) : "all-staff"}-${from || "start"}-to-${to}.${ext}`;

export function exportSalaryCsv(list, { from, to }) {
  const rows = [["Salary statement", period(from, to)], [], ["Employee", "Date", "Particulars", "Details", "Earned", "Paid", "Balance", "Notes"]];
  list.forEach((s) => {
    const name = s.staff.name;
    rows.push([name, from, "Opening balance", "", "", "", s.opening, ""]);
    s.rows.forEach((r) => rows.push([name, r.date, r.label, r.detail, r.earned || "", r.paid || "", r.balance, r.notes]));
    rows.push([name, to, s.closing < 0 ? "Overpaid" : "Balance due", "", s.earned, s.paid, s.closing, ""], []);
  });
  downloadCsv(fileName(list, from, to, "csv"), rows);
}

export function exportSalaryPdf(list, { from, to }) {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const m = 14;
  const right = W - m;
  const col = { date: m, part: m + 24, det: m + 70, earned: m + 128, paid: m + 155, bal: right };
  let y;

  const head = () => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(130);
    doc.text("DATE", col.date, y);
    doc.text("PARTICULARS", col.part, y);
    doc.text("DETAILS", col.det, y);
    doc.text("EARNED", col.earned, y, { align: "right" });
    doc.text("PAID", col.paid, y, { align: "right" });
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
  const ensure = (need, name) => {
    if (y + need <= H - m - 6) return;
    doc.addPage();
    y = m + 4;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(20);
    doc.text(`${cut(name, 60)} (continued)`, m, y);
    y += 8;
    head();
  };

  list.forEach((s, i) => {
    if (i) doc.addPage();
    const first = doc.getNumberOfPages();
    const p = s.staff;
    const logoH = pdfLogo(doc, m, m - 2);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(15);
    doc.setTextColor(20);
    doc.text("Salary Statement", right, m + 3, { align: "right" });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(120);
    doc.text(`Period: ${period(from, to)}`, right, m + 8.5, { align: "right" });
    y = m - 2 + logoH + 6;
    doc.setDrawColor(225);
    doc.setLineWidth(0.3);
    doc.line(m, y, right, y);
    y += 8;
    doc.setTextColor(20);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text(cut(p.name, 60), m, y);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(90);
    const pay = p.monthly_salary ? `Current salary ${rs(p.monthly_salary)} a month` : p.daily_wage ? `Daily wage ${rs(p.daily_wage)}` : "";
    const info = [p.role, p.join_date && `Joined ${formatDate(p.join_date)}`, pay, p.phone && `Phone ${p.phone}`].filter(Boolean).join("   ");
    if (info) {
      y += 4.5;
      doc.text(cut(info, 120), m, y);
    }
    y += 10;

    head();
    doc.setFont("helvetica", "italic");
    doc.text("Opening balance", col.part, y);
    doc.setFont("helvetica", "normal");
    doc.text(rs(s.opening), col.bal, y, { align: "right" });
    y += 6;
    s.rows.forEach((r) => {
      ensure(6, p.name);
      doc.text(formatDate(r.date), col.date, y);
      doc.text(cut(r.label, 28), col.part, y);
      doc.text(cut(r.detail, 24), col.det, y);
      if (r.earned) doc.text(rs(r.earned), col.earned, y, { align: "right" });
      if (r.paid) doc.text(rs(r.paid), col.paid, y, { align: "right" });
      doc.text(rs(r.balance), col.bal, y, { align: "right" });
      y += 6;
    });
    ensure(20, p.name);
    doc.setDrawColor(40);
    doc.line(m, y - 2, right, y - 2);
    y += 3;
    doc.setFont("helvetica", "bold");
    doc.text("Totals for the period", col.part, y);
    doc.text(rs(s.earned), col.earned, y, { align: "right" });
    doc.text(rs(s.paid), col.paid, y, { align: "right" });
    y += 7;
    doc.setFontSize(10.5);
    doc.text(s.closing < 0 ? "Overpaid" : "Balance due to employee", col.part, y);
    doc.text(rs(Math.abs(s.closing)), col.bal, y, { align: "right" });

    const last = doc.getNumberOfPages();
    for (let pg = first; pg <= last; pg += 1) {
      doc.setPage(pg);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(140);
      doc.text(`Generated ${formatDate(new Date())}`, m, H - m);
      doc.text(`Page ${pg - first + 1} of ${last - first + 1}`, right, H - m, { align: "right" });
    }
  });
  doc.save(fileName(list, from, to, "pdf"));
}
