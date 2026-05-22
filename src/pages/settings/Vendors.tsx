import { useEffect, useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { PageHeader } from "@/components/ComingSoon";
import { DataTable, StatusPill } from "@/components/DataTable";
import { toast } from "sonner";
import { Plus, Loader2, Pencil } from "lucide-react";

interface Vendor {
  id: string;
  name: string;
  prefix: string;
  sla_days: number;
  contact_person: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  active: boolean;
}

const schema = z.object({
  name: z.string().trim().min(1, "Name required").max(100),
  prefix: z
    .string()
    .trim()
    .min(2, "2-4 chars")
    .max(4, "2-4 chars")
    .regex(/^[A-Z0-9]+$/, "Uppercase letters/numbers only"),
  sla_days: z.number().int().min(1).max(60),
  contact_person: z.string().trim().max(100).optional().or(z.literal("")),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  email: z.string().trim().email().max(255).optional().or(z.literal("")),
  address: z.string().trim().max(500).optional().or(z.literal("")),
  active: z.boolean(),
});

const empty = {
  name: "",
  prefix: "",
  sla_days: 7,
  contact_person: "",
  phone: "",
  email: "",
  address: "",
  active: true,
};

export default function Vendors() {
  const [rows, setRows] = useState<Vendor[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Vendor | null>(null);
  const [form, setForm] = useState(empty);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    load();
  }, []);

  async function load() {
    setLoading(true);
    const { data, error } = await supabase
      .from("vendors")
      .select("*")
      .order("name");
    if (error) toast.error(error.message);
    setRows((data ?? []) as Vendor[]);
    setLoading(false);
  }

  function openNew() {
    setEditing(null);
    setForm(empty);
    setErrors({});
    setOpen(true);
  }

  function openEdit(v: Vendor) {
    setEditing(v);
    setForm({
      name: v.name,
      prefix: v.prefix,
      sla_days: v.sla_days,
      contact_person: v.contact_person ?? "",
      phone: v.phone ?? "",
      email: v.email ?? "",
      address: v.address ?? "",
      active: v.active,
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
    // Check unique prefix
    const { data: existing } = await supabase
      .from("vendors")
      .select("id")
      .eq("prefix", parsed.data.prefix);
    const dup = existing?.find((r) => r.id !== editing?.id);
    if (dup) {
      setErrors({ prefix: "Prefix already in use" });
      return;
    }
    setSaving(true);
    const payload = {
      name: parsed.data.name,
      prefix: parsed.data.prefix,
      sla_days: parsed.data.sla_days,
      active: parsed.data.active,
      contact_person: parsed.data.contact_person || null,
      phone: parsed.data.phone || null,
      email: parsed.data.email || null,
      address: parsed.data.address || null,
    };
    const { error } = editing
      ? await supabase.from("vendors").update(payload).eq("id", editing.id)
      : await supabase.from("vendors").insert([payload]);
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(editing ? "Vendor updated" : "Vendor added");
    setOpen(false);
    load();
  }

  return (
    <div className="p-4 md:p-6 max-w-6xl mx-auto">
      <PageHeader
        title="Vendors"
        description="Sales channels and dispatch SLAs"
        action={
          <Button onClick={openNew}>
            <Plus className="h-4 w-4" /> Add Vendor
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
          searchKeys={["name", "prefix", "contact_person"]}
          columns={[
            {
              key: "name",
              header: "Vendor",
              cell: (r) => <span className="font-medium">{r.name}</span>,
              sortValue: (r) => r.name.toLowerCase(),
            },
            {
              key: "prefix",
              header: "Prefix",
              cell: (r) => (
                <span className="font-mono text-xs px-2 py-0.5 rounded bg-muted">{r.prefix}</span>
              ),
              sortValue: (r) => r.prefix,
            },
            { key: "sla", header: "SLA Days", cell: (r) => r.sla_days, sortValue: (r) => r.sla_days },
            { key: "contact", header: "Contact", cell: (r) => r.contact_person ?? "—" },
            { key: "phone", header: "Phone", cell: (r) => r.phone ?? "—" },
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
            <DialogTitle>{editing ? "Edit Vendor" : "Add Vendor"}</DialogTitle>
            <DialogDescription>Sales channel details</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Field label="Vendor Name" error={errors.name} required>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Prefix" error={errors.prefix} required>
                <Input
                  value={form.prefix}
                  onChange={(e) =>
                    setForm({ ...form, prefix: e.target.value.toUpperCase().slice(0, 4) })
                  }
                  className="font-mono uppercase"
                  maxLength={4}
                />
              </Field>
              <Field label="SLA Days" error={errors.sla_days} required>
                <Input
                  type="number"
                  min={1}
                  max={60}
                  value={form.sla_days}
                  onChange={(e) =>
                    setForm({ ...form, sla_days: parseInt(e.target.value || "0") })
                  }
                />
              </Field>
            </div>
            <Field label="Contact Person" error={errors.contact_person}>
              <Input
                value={form.contact_person}
                onChange={(e) => setForm({ ...form, contact_person: e.target.value })}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Phone" error={errors.phone}>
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
            <Field label="Address" error={errors.address}>
              <Textarea
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                rows={2}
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
              {editing ? "Save" : "Add Vendor"}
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
