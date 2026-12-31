import { useState } from "react";
import { toast } from "sonner";
import { Plus, Tags } from "lucide-react";
import { base44 } from "@/api/base44Client";
import DeleteButton from "@/components/common/DeleteButton";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

export default function ExpenseCategoryDialog({ open, onOpenChange, categories = [], onChanged }) {
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);

  const add = async (e) => {
    e.preventDefault();
    const value = name.trim();
    if (!value) return;
    if (categories.some((c) => c.name.toLowerCase() === value.toLowerCase())) {
      toast.error("That category already exists");
      return;
    }
    setSaving(true);
    try {
      await base44.entities.ExpenseCategory.create({ name: value, status: "active" });
      toast.success(`${value} added`);
      setName("");
      onChanged?.();
    } catch {
      toast.error("Could not add this category");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-heading text-lg tracking-tight">Expense categories</DialogTitle>
          <DialogDescription>Add your own heads of factory spend. Every expense is filed under one of these.</DialogDescription>
        </DialogHeader>
        <form onSubmit={add} className="flex items-center gap-2">
          <Input id="cat-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="For example: Machine maintenance" />
          <Button type="submit" className="gap-1.5" disabled={saving || !name.trim()}>
            <Plus className="h-4 w-4" /> Add
          </Button>
        </form>
        <div className="divide-y divide-border rounded-lg border border-border">
          {categories.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
              <Tags className="h-5 w-5 text-muted-foreground" strokeWidth={1.6} />
              <p className="text-xs text-muted-foreground">No categories yet. Add your first one above.</p>
            </div>
          ) : (
            categories.map((category) => (
              <div key={category.id} className="flex items-center justify-between gap-3 px-4 py-1.5">
                <span className="text-[14px] font-medium">{category.name}</span>
                <DeleteButton entity="ExpenseCategory" id={category.id} label="category" description="Expenses already filed under it keep the category name." onDeleted={onChanged} />
              </div>
            ))
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
