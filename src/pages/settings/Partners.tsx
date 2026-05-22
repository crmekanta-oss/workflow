import { useEffect, useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
} from "@/components/ui/dialog";
import { PageHeader } from "@/components/ComingSoon";
import { DataTable, StatusPill } from "@/components/DataTable";
import { toast } from "sonner";
import { Plus, Loader2, Pencil } from "lucide-react";

type PartnerType = "outsource_unit" | "buy_sell_partner";

interface Partner {
  id: string;
  name: string;
  type: PartnerType;
  contact_person: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  coordinator_id: string | null;
  notes: string | null;
  active: boolean;
}
interface CoordOption {
  id: string;
  name: string;
}

const schema = z.object({
  name: z.string().trim().min(1).max(120),
  type: z.enum(["outsource_unit", "buy_sell_partner"]),
  contact_person: z.string().trim().max(100).optional().or(z.literal("")),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  email: z.string().trim().email().max(255).optional().or(z.literal("")),
  address: z.string().trim().max(500).optional().or(z.literal("")),
  coordinator_id: z.string().uuid().nullable().optional(),
  notes: z.string().trim().max(1000).optional().or(z.literal("")),
  active: z.boolean(),
});

const empty = {
  name: "",
  type: "outsource_unit" as PartnerType,
  contact_person: "",
  phone: "",
  email: "",
  address: "",
  coordinator_id: null as string | null,
  notes: "",
  active: true,
};

const TYPE_LABEL: Record<PartnerType, string> = {
  outsource_unit: "Outsource Unit",
  buy_sell_partner: "Buy-Sell Partner",
};

export default function Partners() {
  const [rows, setRows] = useState<Partner[]>([]);
  const [coords, setCoords] = useState<CoordOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Partner | null>(null);
  const [form, setForm] = useState(empty);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    load();
  }, []);

  async function load() {
    setLoading(true);
    const [p, c] = await Promise.all([
      supabase.from("outsource_partners").select("*").order("name"),
      supabase.from("workers").select("id,name").eq("role", "production_manager").eq("active", true),
    ]);
    if (p.error) toast.error(p.error.message);
    setRows((p.data ?? []) as Partner[]);
    setCoords((c.data ?? []) as CoordOption[]);
    setLoading(false);
  }

  function openNew() {
    setEditing(null);
    setForm(empty);
    setErrors({});
    setOpen(true);
  }
  function openEdit(p: Partner) {
    setEditing(p);
    setForm({
      name: p.name,
      type: p.type,
      contact_person: p.contact_person ?? "",
      phone: p.phone ?? "",
      email: p.email ?? "",
      address: p.address ?? "",
      coordinator_id: p.coordinator_id,
      notes: p.notes ?? "",
      active: p.active,
    });
    setErrors({});
    setOpen(true);
  }

  async function save() {
    const parsed = schema.safeParse(form);
    if (!parsed.success) {
      const e: Record<string, string> = {};
      parsed.error.issues.forEach((i) => (e[i.path[0] as string] = i.message));
      setErrors(e);
      return;
    }
    setSaving(true);
    const payload = {
      name: parsed.data.name,
      type: parsed.data.type,
      active: parsed.data.active,
      contact_person: parsed.data.contact_person || null,
      phone: parsed.data.phone || null,
      email: parsed.data.email || null,
      address: parsed.data.address || null,
      coordinator_id: parsed.data.coordinator_id || null,
      notes: parsed.data.notes || null,
    };
    const { error } = editing
      ? await supabase.from("outsource_partners").update(payload).eq("id", editing.id)
      : await supabase.from("outsource_partners").insert([payload]);
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(editing ? "Partner updated" : "Partner added");
    setOpen(false);
    load();
  }

  const coordName = (id: string | null) => coords.find((c) => c.id === id)?.name ?? "—";

  return (
    <div className="p-4 md:p-6 max-w-6xl mx-auto">
      <PageHeader
        title="Outsource & Partners"
        description="Outsource units and buy-sell partners"
        action={
          <Button onClick={openNew}>
            <Plus className="h-4 w-4" /> Add Partner
          </Button>
        }
      />

      {loading ? (
        <div className="flex justify-center py-10">
          <Loader2 className="animate-spin text-muted-foreground" />
        </div>
      ) : (
        <DataTable
          rows={rows}
          searchKeys={["name", "contact_person"]}
          columns={[
            {
              key: "name",
              header: "Name",
              cell: (r) => <span className="font-medium">{r.name}</span>,
              sortValue: (r) => r.name.toLowerCase(),
            },
            {
              key: "type",
              header: "Type",
              cell: (r) => (
                <span className="status-pill bg-muted text-foreground">{TYPE_LABEL[r.type]}</span>
              ),
            },
            { key: "contact", header: "Contact", cell: (r) => r.contact_person ?? "—" },
            { key: "phone", header: "Phone", cell: (r) => r.phone ?? "—" },
            { key: "coord", header: "Coordinator", cell: (r) => coordName(r.coordinator_id) },
            { key: "status", header: "Status", cell: (r) => <StatusPill active={r.active} /> },
            {
              key: "actions",
              header: "",
              cell: (r) => (
                <Button size="sm" variant="ghost" onClick={() => openEdit(r)}>
                  <Pencil className="h-4 w-4" />
                </Button>
              ),
            },
          ]}
        />
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Partner" : "Add Partner"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Field label="Name" error={errors.name} required>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </Field>
            <Field label="Type" required>
              <Select
                value={form.type}
                onValueChange={(v: PartnerType) => setForm({ ...form, type: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="outsource_unit">Outsource Unit</SelectItem>
                  <SelectItem value="buy_sell_partner">Buy-Sell Partner</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field label="Contact Person">
              <Input
                value={form.contact_person}
                onChange={(e) => setForm({ ...form, contact_person: e.target.value })}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Phone">
                <Input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </Field>
              <Field label="Email" error={errors.email}>
                <Input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </Field>
            </div>
            <Field label="Address">
              <Textarea
                rows={2}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
            </Field>
            <Field label="Assigned Coordinator (Production Manager)">
              <Select
                value={form.coordinator_id ?? "none"}
                onValueChange={(v) =>
                  setForm({ ...form, coordinator_id: v === "none" ? null : v })
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="None" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">None</SelectItem>
                  {coords.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {coords.length === 0 && (
                <p className="text-xs text-muted-foreground">
                  No active Production Managers found. Add one in Workers.
                </p>
              )}
            </Field>
            <Field label="Notes">
              <Textarea
                rows={2}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </Field>
            <div className="flex items-center justify-between pt-2">
              <Label>Active</Label>
              <Switch
                checked={form.active}
                onCheckedChange={(v) => setForm({ ...form, active: v })}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={save} disabled={saving}>
              {saving && <Loader2 className="animate-spin h-4 w-4" />}
              {editing ? "Save" : "Add Partner"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Field({
  label,
  error,
  required,
  children,
}: {
  label: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-sm">
        {label} {required && <span className="text-destructive">*</span>}
      </Label>
      {children}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
