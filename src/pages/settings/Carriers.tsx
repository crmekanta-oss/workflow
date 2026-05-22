import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/ComingSoon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Loader2, Plus, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";

interface Carrier {
  id: string;
  name: string;
  default_pod: string | null;
  tracking_url_template: string | null;
  active: boolean;
  sort_order: number;
}

const POD_OPTIONS: { value: string; label: string }[] = [
  { value: "none", label: "—" },
  { value: "TN", label: "TN" },
  { value: "IND", label: "IND" },
  { value: "INTL_ARAMEX", label: "INTL · Aramex" },
  { value: "INTL_UPS", label: "INTL · UPS" },
];

export default function Carriers() {
  const [rows, setRows] = useState<Carrier[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Carrier | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    void load();
  }, []);

  async function load() {
    setLoading(true);
    const { data, error } = await supabase
      .from("shipping_carriers")
      .select("*")
      .order("sort_order")
      .order("name");
    if (error) toast.error(error.message);
    setRows((data ?? []) as Carrier[]);
    setLoading(false);
  }

  function startNew() {
    setEditing({
      id: "",
      name: "",
      default_pod: null,
      tracking_url_template: "",
      active: true,
      sort_order: rows.length + 1,
    });
    setOpen(true);
  }

  function startEdit(c: Carrier) {
    setEditing({ ...c });
    setOpen(true);
  }

  async function save() {
    if (!editing) return;
    if (!editing.name.trim()) {
      toast.error("Name is required");
      return;
    }
    const payload = {
      name: editing.name.trim(),
      default_pod: editing.default_pod || null,
      tracking_url_template: editing.tracking_url_template?.trim() || null,
      active: editing.active,
      sort_order: editing.sort_order,
    };
    const res = editing.id
      ? await supabase.from("shipping_carriers").update(payload).eq("id", editing.id)
      : await supabase.from("shipping_carriers").insert(payload);
    if (res.error) return toast.error(res.error.message);
    toast.success(editing.id ? "Carrier updated" : "Carrier added");
    setOpen(false);
    setEditing(null);
    void load();
  }

  async function remove(c: Carrier) {
    if (!confirm(`Delete carrier "${c.name}"?`)) return;
    const { error } = await supabase.from("shipping_carriers").delete().eq("id", c.id);
    if (error) return toast.error(error.message);
    toast.success("Deleted");
    void load();
  }

  async function toggleActive(c: Carrier) {
    const { error } = await supabase
      .from("shipping_carriers")
      .update({ active: !c.active })
      .eq("id", c.id);
    if (error) return toast.error(error.message);
    void load();
  }

  return (
    <div className="p-4 md:p-6 max-w-5xl mx-auto">
      <PageHeader
        title="Shipping Carriers"
        description="Configure carriers, default POD mappings, and tracking URLs"
        action={
          <Button onClick={startNew}>
            <Plus className="h-4 w-4" /> Add Carrier
          </Button>
        }
      />

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="rounded-lg border bg-card overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-12">#</TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Default POD</TableHead>
                <TableHead>Tracking URL Template</TableHead>
                <TableHead className="text-center">Active</TableHead>
                <TableHead className="w-32"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((c) => (
                <TableRow key={c.id} className={!c.active ? "opacity-60" : ""}>
                  <TableCell className="text-xs text-muted-foreground">{c.sort_order}</TableCell>
                  <TableCell className="font-medium">{c.name}</TableCell>
                  <TableCell className="text-xs">
                    {POD_OPTIONS.find((p) => p.value === c.default_pod)?.label ?? "—"}
                  </TableCell>
                  <TableCell className="text-xs font-mono truncate max-w-[260px]">
                    {c.tracking_url_template ?? "—"}
                  </TableCell>
                  <TableCell className="text-center">
                    <Switch checked={c.active} onCheckedChange={() => toggleActive(c)} />
                  </TableCell>
                  <TableCell className="text-right space-x-1">
                    <Button size="icon" variant="ghost" onClick={() => startEdit(c)}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button size="icon" variant="ghost" onClick={() => remove(c)}>
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
              {rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="text-center text-sm text-muted-foreground py-8">
                    No carriers yet. Click <strong>Add Carrier</strong> to start.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={open} onOpenChange={(v) => !v && setOpen(false)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editing?.id ? "Edit Carrier" : "Add Carrier"}</DialogTitle>
            <DialogDescription>
              Use <code className="font-mono text-xs">{"{tracking_no}"}</code> as the placeholder in
              the tracking URL.
            </DialogDescription>
          </DialogHeader>
          {editing && (
            <div className="space-y-3">
              <div className="space-y-1">
                <Label className="text-xs">Name *</Label>
                <Input
                  value={editing.name}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  placeholder="Delhivery"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Default POD</Label>
                <Select
                  value={editing.default_pod ?? "none"}
                  onValueChange={(v) =>
                    setEditing({ ...editing, default_pod: v === "none" ? null : v })
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {POD_OPTIONS.map((p) => (
                      <SelectItem key={p.value} value={p.value}>
                        {p.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Tracking URL Template</Label>
                <Input
                  value={editing.tracking_url_template ?? ""}
                  onChange={(e) =>
                    setEditing({ ...editing, tracking_url_template: e.target.value })
                  }
                  placeholder="https://www.delhivery.com/track/p/{tracking_no}"
                  className="font-mono text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Sort Order</Label>
                <Input
                  type="number"
                  value={editing.sort_order}
                  onChange={(e) =>
                    setEditing({ ...editing, sort_order: parseInt(e.target.value) || 0 })
                  }
                />
              </div>
              <div className="flex items-center gap-2">
                <Switch
                  checked={editing.active}
                  onCheckedChange={(v) => setEditing({ ...editing, active: v })}
                />
                <Label className="text-xs">Active</Label>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={save}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
