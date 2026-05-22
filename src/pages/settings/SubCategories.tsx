import { useEffect, useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { PageHeader } from "@/components/ComingSoon";
import { DataTable, StatusPill } from "@/components/DataTable";
import { toast } from "sonner";
import { Plus, Loader2, Pencil, Trash2, GripVertical, X, Upload, Download, FileDown } from "lucide-react";
import {
  fetchSubCategories,
  type SubCategory,
} from "@/lib/subCategories";
import SubCategoryBulkImportDialog from "@/components/settings/SubCategoryBulkImportDialog";
import { toCSV, downloadCSV } from "@/lib/csv";

const formSchema = z.object({
  name: z.string().trim().min(1, "Name required").max(80),
  description: z.string().trim().max(400).optional(),
  tailor_price: z.number().min(0).max(1_000_000),
  active: z.boolean(),
});

const emptyForm = {
  name: "",
  description: "",
  tailor_price: 0,
  active: true,
};

export default function SubCategories() {
  const [rows, setRows] = useState<SubCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<SubCategory | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [checklist, setChecklist] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SubCategory | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  function downloadTemplate() {
    const csv = toCSV([
      ["name", "description", "qc_checklist", "tailor_price", "notes"],
      [
        "Embroidery Style",
        "Styles with embroidery work",
        "Check embroidery stitching,Check pattern alignment,Check thread quality,Check fabric finish",
        "500",
        "",
      ],
      [
        "Print Style",
        "Printed fabric styles",
        "Check print quality,Check color fastness,Check alignment,Check fabric finish",
        "350",
        "",
      ],
    ]);
    downloadCSV("sub_categories_template.csv", csv);
  }

  function exportAll() {
    if (!rows.length) {
      toast.error("Nothing to export");
      return;
    }
    const csv = toCSV([
      ["name", "description", "qc_checklist", "tailor_price", "notes"],
      ...rows.map((r) => [
        r.name,
        r.description ?? "",
        r.qc_checklist.join(","),
        r.tailor_price,
        "",
      ]),
    ]);
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    downloadCSV(`sub_categories_${stamp}.csv`, csv);
  }

  useEffect(() => { void load(); }, []);

  async function load() {
    setLoading(true);
    try {
      setRows(await fetchSubCategories());
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  }

  function openNew() {
    setEditing(null);
    setForm(emptyForm);
    setChecklist([]);
    setErrors({});
    setOpen(true);
  }

  function openEdit(r: SubCategory) {
    setEditing(r);
    setForm({
      name: r.name,
      description: r.description ?? "",
      tailor_price: r.tailor_price,
      active: r.active,
    });
    setChecklist([...r.qc_checklist]);
    setErrors({});
    setOpen(true);
  }

  async function save() {
    const parsed = formSchema.safeParse({
      name: form.name,
      description: form.description || undefined,
      tailor_price: form.tailor_price,
      active: form.active,
    });
    if (!parsed.success) {
      const e: Record<string, string> = {};
      parsed.error.issues.forEach((i) => (e[i.path[0] as string] = i.message));
      setErrors(e);
      return;
    }

    const cleanChecklist = checklist.map((c) => c.trim()).filter(Boolean);

    setSaving(true);
    const payload = {
      name: parsed.data.name,
      description: parsed.data.description ?? null,
      tailor_price: parsed.data.tailor_price,
      active: parsed.data.active,
      qc_checklist: cleanChecklist,
    };
    let error;
    if (editing) {
      ({ error } = await supabase
        .from("sub_categories" as any)
        .update(payload)
        .eq("id", editing.id));
    } else {
      ({ error } = await supabase.from("sub_categories" as any).insert([payload]));
    }
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(editing ? "Sub-category updated" : "Sub-category created");
    setOpen(false);
    void load();
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    // Detach all style links first
    await supabase
      .from("style_sub_categories" as any)
      .delete()
      .eq("sub_category_id", deleteTarget.id);
    const { error } = await supabase
      .from("sub_categories" as any)
      .delete()
      .eq("id", deleteTarget.id);
    setDeleting(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setRows((prev) => prev.filter((r) => r.id !== deleteTarget.id));
    toast.success("Sub-category deleted");
    setDeleteTarget(null);
  }

  function moveItem(from: number, to: number) {
    if (to < 0 || to >= checklist.length) return;
    setChecklist((prev) => {
      const next = [...prev];
      const [m] = next.splice(from, 1);
      next.splice(to, 0, m);
      return next;
    });
  }

  return (
    <div className="p-4 md:p-6 max-w-5xl mx-auto">
      <PageHeader
        title="Sub-Categories"
        description="Variant templates (e.g. Embroidery, Print) — QC checklist & default tailor price"
        action={
          <div className="flex flex-wrap gap-2">
            <Button onClick={downloadTemplate} size="sm" variant="outline">
              <FileDown className="h-4 w-4" /> Template
            </Button>
            <Button onClick={exportAll} size="sm" variant="outline">
              <Download className="h-4 w-4" /> Export CSV
            </Button>
            <Button onClick={() => setImportOpen(true)} size="sm" variant="outline">
              <Upload className="h-4 w-4" /> Import
            </Button>
            <Button onClick={openNew} size="sm">
              <Plus className="h-4 w-4" /> Add Sub-Category
            </Button>
          </div>
        }
      />

      {loading ? (
        <div className="flex justify-center py-10">
          <Loader2 className="animate-spin text-muted-foreground" />
        </div>
      ) : (
        <DataTable
          rows={rows}
          searchKeys={["name", "description"]}
          columns={[
            {
              key: "name",
              header: "Name",
              cell: (r) => <span className="font-medium">{r.name}</span>,
              sortValue: (r) => r.name.toLowerCase(),
            },
            {
              key: "desc",
              header: "Description",
              cell: (r) => (
                <span className="text-sm text-muted-foreground line-clamp-1">
                  {r.description || "—"}
                </span>
              ),
            },
            {
              key: "qc",
              header: "QC Items",
              cell: (r) => (
                <span className="text-sm">{r.qc_checklist.length}</span>
              ),
              sortValue: (r) => r.qc_checklist.length,
            },
            {
              key: "price",
              header: "Tailor ₹",
              cell: (r) => `₹${r.tailor_price.toFixed(2)}`,
              sortValue: (r) => r.tailor_price,
            },
            { key: "status", header: "Status", cell: (r) => <StatusPill active={r.active} /> },
            {
              key: "actions",
              header: "",
              cell: (r) => (
                <div className="inline-flex gap-1">
                  <Button size="sm" variant="ghost" onClick={() => openEdit(r)}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setDeleteTarget(r)}
                    title="Delete"
                    className="text-destructive hover:text-destructive hover:bg-destructive/10"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ),
            },
          ]}
        />
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Sub-Category" : "Add Sub-Category"}</DialogTitle>
          </DialogHeader>

          <div className="space-y-3 mt-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Name *</Label>
                <Input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g. Embroidery Style"
                />
                {errors.name && <p className="text-xs text-destructive">{errors.name}</p>}
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Tailor Price (₹)</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.tailor_price}
                  onChange={(e) =>
                    setForm({ ...form, tailor_price: parseFloat(e.target.value || "0") })
                  }
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Description</Label>
              <Textarea
                rows={2}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="What this variant means…"
              />
            </div>

            <div className="space-y-2 rounded-md border p-3">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-medium">QC Checklist ({checklist.length})</Label>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setChecklist((prev) => [...prev, ""])}
                >
                  <Plus className="h-3 w-3" /> Add Item
                </Button>
              </div>
              {checklist.length === 0 ? (
                <p className="text-xs text-muted-foreground py-2">
                  No checkpoints yet. Add inspection items the QC team should tick.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {checklist.map((item, i) => (
                    <div key={i} className="flex items-center gap-1">
                      <button
                        type="button"
                        title="Drag to reorder"
                        className="cursor-grab text-muted-foreground"
                        onClick={() => moveItem(i, i - 1)}
                      >
                        <GripVertical className="h-4 w-4" />
                      </button>
                      <Input
                        value={item}
                        onChange={(e) =>
                          setChecklist((prev) =>
                            prev.map((x, idx) => (idx === i ? e.target.value : x))
                          )
                        }
                        placeholder="e.g. Embroidery — no loose threads"
                      />
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setChecklist((prev) => prev.filter((_, idx) => idx !== i))
                        }
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between rounded-md border p-3">
              <div>
                <Label className="text-sm">Active</Label>
                <p className="text-xs text-muted-foreground">
                  Inactive sub-categories are hidden in style & order pickers.
                </p>
              </div>
              <Switch
                checked={form.active}
                onCheckedChange={(v) => setForm({ ...form, active: v })}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={save} disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {editing ? "Update" : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete sub-category?</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure? This will unlink it from any styles. Existing orders that reference
              it will keep their snapshot tailor price but lose the sub-category link.
              {deleteTarget && (
                <span className="block mt-2 font-medium text-foreground">
                  {deleteTarget.name}
                </span>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); void confirmDelete(); }}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <SubCategoryBulkImportDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={() => void load()}
      />
    </div>
  );
}
