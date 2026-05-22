import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/ComingSoon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DataTable } from "@/components/DataTable";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Loader2 } from "lucide-react";

type Mapping = {
  id: string;
  raw_product_name: string;
  style_id: string;
  mapped_by: string | null;
  created_at: string;
  updated_at: string;
};

type Style = { id: string; name: string; sku: string | null };

export default function ProductMappings() {
  const [rows, setRows] = useState<Mapping[]>([]);
  const [styles, setStyles] = useState<Style[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Mapping | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<Mapping | null>(null);
  const [form, setForm] = useState({ raw_product_name: "", style_id: "" });
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    const [{ data: m }, { data: s }] = await Promise.all([
      supabase.from("product_name_mappings").select("*").order("updated_at", { ascending: false }),
      supabase.from("styles").select("id, name, sku").eq("active", true).order("name"),
    ]);
    setRows((m as Mapping[]) || []);
    setStyles((s as Style[]) || []);
    setLoading(false);
  };

  useEffect(() => {
    load();
  }, []);

  const styleMap = useMemo(() => {
    const m = new Map<string, Style>();
    styles.forEach((s) => m.set(s.id, s));
    return m;
  }, [styles]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => {
      const s = styleMap.get(r.style_id);
      return (
        r.raw_product_name.toLowerCase().includes(q) ||
        s?.name.toLowerCase().includes(q) ||
        s?.sku?.toLowerCase().includes(q)
      );
    });
  }, [rows, search, styleMap]);

  const openNew = () => {
    setEditing(null);
    setForm({ raw_product_name: "", style_id: "" });
    setDialogOpen(true);
  };

  const openEdit = (m: Mapping) => {
    setEditing(m);
    setForm({ raw_product_name: m.raw_product_name, style_id: m.style_id });
    setDialogOpen(true);
  };

  const save = async () => {
    if (!form.raw_product_name.trim() || !form.style_id) {
      toast.error("Product name and style are required");
      return;
    }
    setSaving(true);
    const { data: u } = await supabase.auth.getUser();
    const payload = {
      raw_product_name: form.raw_product_name.trim(),
      style_id: form.style_id,
      mapped_by: u.user?.email ?? "admin",
      created_by: u.user?.id ?? null,
      updated_at: new Date().toISOString(),
    };
    const { error } = editing
      ? await supabase.from("product_name_mappings").update(payload).eq("id", editing.id)
      : await supabase.from("product_name_mappings").insert(payload);
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(editing ? "Mapping updated" : "Mapping created");
    setDialogOpen(false);
    load();
  };

  const remove = async () => {
    if (!confirmDelete) return;
    const { error } = await supabase
      .from("product_name_mappings")
      .delete()
      .eq("id", confirmDelete.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Mapping deleted");
    setConfirmDelete(null);
    load();
  };

  return (
    <div className="p-4 md:p-6 max-w-6xl mx-auto">
      <PageHeader
        title="Product Name Mappings"
        description="Persistent mappings from raw vendor product names to internal styles."
      />
      <div className="flex flex-col sm:flex-row gap-2 mb-4">
        <Input
          placeholder="Search raw name, style, or SKU…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="sm:max-w-md"
        />
        <Button onClick={openNew} className="sm:ml-auto">
          <Plus className="h-4 w-4 mr-1" /> Add Mapping
        </Button>
      </div>

      {loading ? (
        <div className="text-sm text-muted-foreground py-8 text-center">Loading…</div>
      ) : (
        <DataTable
          rows={filtered.map((r) => ({
            ...r,
            _styleName: styleMap.get(r.style_id)?.name ?? "",
            _sku: styleMap.get(r.style_id)?.sku ?? "",
          }))}
          searchKeys={["raw_product_name", "_styleName", "_sku"] as any}
          emptyText="No mappings yet. Mappings get auto-saved during order import."
          columns={[
            {
              key: "raw_product_name",
              header: "Raw Product Name",
              cell: (r: any) => <span className="font-mono text-xs">{r.raw_product_name}</span>,
              sortValue: (r: any) => r.raw_product_name,
            },
            {
              key: "style",
              header: "Mapped Style",
              cell: (r: any) =>
                r._styleName || <span className="text-destructive">Style missing</span>,
              sortValue: (r: any) => r._styleName,
            },
            {
              key: "sku",
              header: "SKU",
              cell: (r: any) => r._sku || <span className="text-muted-foreground">—</span>,
            },
            {
              key: "by",
              header: "Mapped By",
              cell: (r: any) => r.mapped_by ?? "—",
            },
            {
              key: "updated",
              header: "Updated",
              cell: (r: any) => new Date(r.updated_at).toLocaleDateString(),
              sortValue: (r: any) => r.updated_at,
            },
            {
              key: "actions",
              header: "",
              cell: (r: any) => (
                <div className="flex gap-1">
                  <Button size="icon" variant="ghost" onClick={() => openEdit(r)}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button size="icon" variant="ghost" onClick={() => setConfirmDelete(r)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ),
            },
          ]}
        />
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Mapping" : "Add Mapping"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Raw Product Name (from vendor CSV)</Label>
              <Input
                value={form.raw_product_name}
                onChange={(e) =>
                  setForm((f) => ({ ...f, raw_product_name: e.target.value }))
                }
                placeholder="e.g. Madhuri Peacock Green Kurti Set | Made To Order"
              />
            </div>
            <div>
              <Label>Maps to Style</Label>
              <Select
                value={form.style_id}
                onValueChange={(v) => setForm((f) => ({ ...f, style_id: v }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select style" />
                </SelectTrigger>
                <SelectContent>
                  {styles.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name} {s.sku ? `(${s.sku})` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={save} disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!confirmDelete} onOpenChange={(o) => !o && setConfirmDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this mapping?</AlertDialogTitle>
            <AlertDialogDescription>
              Future imports of "{confirmDelete?.raw_product_name}" will no longer auto-map.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={remove}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
