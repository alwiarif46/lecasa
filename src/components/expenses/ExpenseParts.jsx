import { FileDown, FileSpreadsheet } from "lucide-react";
import { Field, TableCard } from "@/components/common/small";
import Picker from "@/components/common/Picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { inr, num } from "@/lib/format";

export function ExpenseFilters({ from, to, onFrom, onTo, categoryId, onCategory, categories = [], onExportPdf, onExportCsv, exportDisabled }) {
  return (
    <div className="panel mb-5 flex flex-wrap items-end gap-3 p-4">
      <Field label="From" className="w-[160px]"><Input id="exp-from" type="date" value={from} onChange={(e) => onFrom(e.target.value)} /></Field>
      <Field label="To" className="w-[160px]"><Input id="exp-to" type="date" value={to} onChange={(e) => onTo(e.target.value)} /></Field>
      <Field label="Category" className="w-[200px]">
        <Picker value={categoryId} onChange={onCategory} options={[{ value: "all", label: "All categories" }, ...categories.map((c) => ({ value: c.id, label: c.name }))]} />
      </Field>
      <div className="flex items-center gap-2 sm:ml-auto">
        <Button variant="outline" className="gap-1.5" onClick={onExportPdf} disabled={exportDisabled}>
          <FileDown className="h-4 w-4" /> PDF
        </Button>
        <Button variant="outline" className="gap-1.5" onClick={onExportCsv} disabled={exportDisabled}>
          <FileSpreadsheet className="h-4 w-4" /> Excel (CSV)
        </Button>
      </div>
    </div>
  );
}

export function ExpenseSummary({ groups = [], grandTotal = 0, entries = 0 }) {
  return (
    <TableCard title="Totals by category" subtitle={`${num(entries)} entries across ${groups.length} categor${groups.length === 1 ? "y" : "ies"}`}>
      {groups.length === 0 ? (
        <p className="px-5 py-10 text-center text-xs text-muted-foreground">No expenses in this range yet.</p>
      ) : (
        <table className="w-full min-w-[480px] text-left">
          <thead>
            <tr className="border-y border-border bg-muted/40 text-[11px] text-muted-foreground">
              <th className="px-5 py-2.5 font-semibold">Category</th>
              <th className="px-5 py-2.5 text-right font-semibold">Entries</th>
              <th className="px-5 py-2.5 text-right font-semibold">Total</th>
              <th className="hidden w-[26%] px-5 py-2.5 font-semibold sm:table-cell">Share</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {groups.map((group) => {
              const share = grandTotal > 0 ? Math.round((group.total / grandTotal) * 100) : 0;
              return (
                <tr key={group.category}>
                  <td className="px-5 py-3 text-[13px] font-medium">{group.category}</td>
                  <td className="num px-5 py-3 text-right text-[13px] text-muted-foreground">{num(group.count)}</td>
                  <td className="num px-5 py-3 text-right text-[13px] font-semibold">{inr(group.total)}</td>
                  <td className="hidden px-5 py-3 sm:table-cell">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-clay" style={{ width: `${share}%` }} />
                      </div>
                      <span className="num w-9 text-right text-[12px] text-muted-foreground">{share}%</span>
                    </div>
                  </td>
                </tr>
              );
            })}
            <tr className="bg-muted/30">
              <td className="px-5 py-3 text-[13px] font-semibold">Grand total</td>
              <td className="num px-5 py-3 text-right text-[13px] font-semibold">{num(entries)}</td>
              <td className="num px-5 py-3 text-right text-[14px] font-semibold">{inr(grandTotal)}</td>
              <td className="hidden px-5 py-3 sm:table-cell" />
            </tr>
          </tbody>
        </table>
      )}
    </TableCard>
  );
}
