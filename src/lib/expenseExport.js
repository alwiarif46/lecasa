import { jsPDF } from "jspdf";
import { inr } from "@/lib/format";
import { downloadCsv, safeFilePart } from "@/lib/csv";
import { pdfLogo } from "@/lib/partyExport";

const rs = (value) => inr(value).replace("₹", "Rs ").replace(/\u00a0/g, " ");
const truncate = (value, max) => {
  const text = String(value || "");
  return text.length > max ? `${text.slice(0, max - 3)}...` : text;
};
const titleCase = (value) => String(value || "").replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

export function groupByCategory(rows = []) {
  const map = new Map();
  rows.forEach((row) => {
    const category = row.category_name || "Uncategorised";
    const entry = map.get(category) || { category, count: 0, total: 0 };
    entry.count += 1;
    entry.total += Number(row.amount) || 0;
    map.set(category, entry);
  });
  return [...map.values()].sort((a, b) => b.total - a.total);
}

const byDate = (a, b) => String(a.date || "").localeCompare(String(b.date || ""));

export function exportExpensesCsv(rows, { from, to, categoryLabel }) {
  const groups = groupByCategory(rows);
  const lines = [];
  lines.push(["Expense report"]);
  lines.push(["Period", `${from || "beginning"} to ${to || "today"}`]);
  if (categoryLabel) lines.push(["Category", categoryLabel]);
  lines.push([]);
  lines.push(["Date", "Category", "Description", "Paid to", "Mode", "Reference", "Amount"]);
  [...rows]
    .sort((a, b) => String(a.category_name || "").localeCompare(String(b.category_name || "")) || byDate(a, b))
    .forEach((row) =>
      lines.push([
        row.date || "",
        row.category_name || "Uncategorised",
        row.description || "",
        row.paid_to || "",
        titleCase(row.mode),
        row.reference || "",
        Number(row.amount) || 0,
      ])
    );
  lines.push([]);
  lines.push(["Totals by category"]);
  lines.push(["Category", "Entries", "Total"]);
  groups.forEach((group) => lines.push([group.category, group.count, group.total]));
  lines.push([]);
  lines.push(["Grand total", "", groups.reduce((sum, group) => sum + group.total, 0)]);
  downloadCsv(`expenses-${safeFilePart(from || "all")}-to-${safeFilePart(to || "today")}.csv`, lines);
}

export function exportExpensesPdf(rows, { from, to, categoryLabel }) {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const right = pageWidth - margin;
  const groups = groupByCategory(rows);
  const grandTotal = groups.reduce((sum, group) => sum + group.total, 0);
  const cols = { date: margin, desc: margin + 22, paid: margin + 92, mode: margin + 126, amount: right };
  let y = margin + 6;

  const ensure = (needed) => {
    if (y + needed > pageHeight - margin - 6) {
      doc.addPage();
      y = margin + 6;
    }
  };
  const drawColumns = () => {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(130);
    doc.text("DATE", cols.date, y);
    doc.text("DESCRIPTION", cols.desc, y);
    doc.text("PAID TO", cols.paid, y);
    doc.text("MODE", cols.mode, y);
    doc.text("AMOUNT", cols.amount, y, { align: "right" });
    doc.setTextColor(20);
    y += 2;
    doc.setDrawColor(220);
    doc.setLineWidth(0.2);
    doc.line(margin, y, right, y);
    y += 5;
  };

  const logoH = pdfLogo(doc, margin, margin - 2);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.setTextColor(20);
  doc.text("Expense Report", right, margin + 3, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(120);
  doc.text(`Period: ${from || "beginning"} to ${to || "today"}`, right, margin + 8.5, { align: "right" });
  if (categoryLabel) doc.text(`Category: ${categoryLabel}`, right, margin + 13, { align: "right" });
  y = margin - 2 + logoH + 6;
  doc.setDrawColor(225);
  doc.setLineWidth(0.3);
  doc.line(margin, y, right, y);
  y += 9;

  doc.setTextColor(20);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("Totals by category", margin, y);
  y += 5.5;
  doc.setFontSize(8);
  doc.setTextColor(130);
  doc.text("CATEGORY", margin, y);
  doc.text("ENTRIES", margin + 92, y, { align: "right" });
  doc.text("TOTAL", right, y, { align: "right" });
  doc.setTextColor(20);
  y += 2;
  doc.setDrawColor(220);
  doc.line(margin, y, right, y);
  y += 5;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  groups.forEach((group) => {
    ensure(6);
    doc.text(truncate(group.category, 48), margin, y);
    doc.text(String(group.count), margin + 92, y, { align: "right" });
    doc.text(rs(group.total), right, y, { align: "right" });
    y += 5.5;
  });
  doc.setDrawColor(40);
  doc.line(margin, y - 2, right, y - 2);
  y += 4.5;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text("Grand total", margin, y);
  doc.text(rs(grandTotal), right, y, { align: "right" });
  y += 10;

  doc.setFontSize(10);
  doc.text("Details", margin, y);
  y += 6;
  groups.forEach((group) => {
    ensure(20);
    doc.setFillColor(241, 239, 234);
    doc.rect(margin, y - 4.5, pageWidth - margin * 2, 7, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.text(group.category.toUpperCase(), margin + 2, y);
    doc.text(rs(group.total), right - 2, y, { align: "right" });
    y += 6;
    drawColumns();
    [...rows]
      .filter((row) => (row.category_name || "Uncategorised") === group.category)
      .sort(byDate)
      .forEach((row) => {
        ensure(7);
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8);
        doc.text(truncate(row.date, 12), cols.date, y);
        doc.text(truncate(row.description, 46), cols.desc, y);
        doc.text(truncate(row.paid_to || "-", 24), cols.paid, y);
        doc.text(titleCase(row.mode), cols.mode, y);
        doc.text(rs(row.amount), cols.amount, y, { align: "right" });
        y += 5.5;
      });
    y += 3;
  });

  ensure(16);
  doc.setDrawColor(40);
  doc.setLineWidth(0.4);
  doc.line(margin, y, right, y);
  y += 6;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("Grand total", margin, y);
  doc.text(rs(grandTotal), right, y, { align: "right" });
  y += 5;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(120);
  doc.text(`${rows.length} entries across ${groups.length} categories`, margin, y);
  doc.save(`expenses-${safeFilePart(from || "all")}-to-${safeFilePart(to || "today")}.pdf`);
}
