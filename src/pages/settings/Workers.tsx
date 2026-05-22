import { useEffect, useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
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
import { PageHeader } from "@/components/ComingSoon";
import { DataTable, StatusPill } from "@/components/DataTable";
import { toast } from "sonner";
import { Plus, Loader2, Pencil, Copy } from "lucide-react";
import { ALL_ROLES, ROLE_LABELS, type AppRole } from "@/lib/roles";

interface Worker {
  id: string;
  worker_code: string;
  name: string;
  role: AppRole;
  user_id: string | null;
  login_email: string | null;
  active: boolean;
  joined_date: string;
}

const editSchema = z.object({
  name: z.string().trim().min(1).max(100),
  role: z.enum(ALL_ROLES as [AppRole, ...AppRole[]]),
  active: z.boolean(),
});

const newSchema = editSchema.extend({
  login_email: z.string().trim().email().max(255),
  temporary_password: z.string().min(8, "Min 8 characters").max(72),
});

export default function Workers() {
  const [rows, setRows] = useState<Worker[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Worker | null>(null);
  const [form, setForm] = useState({
    name: "",
    role: "tailor" as AppRole,
    login_email: "",
    temporary_password: "",
    active: true,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [createdCreds, setCreatedCreds] = useState<{ email: string; pwd: string } | null>(null);

  useEffect(() => {
    load();
  }, []);

  async function load() {
    setLoading(true);
    const { data, error } = await supabase.from("workers").select("*").order("worker_code");
    if (error) toast.error(error.message);
    setRows((data ?? []) as Worker[]);
    setLoading(false);
  }

  async function nextCode() {
    const { data } = await supabase
      .from("workers")
      .select("worker_code")
      .like("worker_code", "WK-%");
    const max = (data ?? [])
      .map((r) => parseInt(r.worker_code.replace("WK-", ""), 10))
      .filter((n) => !isNaN(n))
      .reduce((a, b) => Math.max(a, b), 0);
    return `WK-${String(max + 1).padStart(3, "0")}`;
  }

  function openNew() {
    setEditing(null);
    setForm({
      name: "",
      role: "tailor",
      login_email: "",
      temporary_password: genPwd(),
      active: true,
    });
    setErrors({});
    setOpen(true);
  }
  function openEdit(w: Worker) {
    setEditing(w);
    setForm({
      name: w.name,
      role: w.role,
      login_email: w.login_email ?? "",
      temporary_password: "",
      active: w.active,
    });
    setErrors({});
    setOpen(true);
  }

  function genPwd() {
    return Math.random().toString(36).slice(2, 6) + Math.random().toString(36).slice(2, 6).toUpperCase() + "!";
  }

  async function save() {
    if (editing) {
      const parsed = editSchema.safeParse({
        name: form.name,
        role: form.role,
        active: form.active,
      });
      if (!parsed.success) {
        const e: Record<string, string> = {};
        parsed.error.issues.forEach((i) => (e[i.path[0] as string] = i.message));
        setErrors(e);
        return;
      }
      setSaving(true);
      const { error } = await supabase
        .from("workers")
        .update({ name: parsed.data.name, role: parsed.data.role, active: parsed.data.active })
        .eq("id", editing.id);

      // Sync user_roles
      if (editing.user_id) {
        await supabase.from("user_roles").delete().eq("user_id", editing.user_id);
        await supabase
          .from("user_roles")
          .insert([{ user_id: editing.user_id, role: parsed.data.role }]);
      }
      setSaving(false);
      if (error) {
        toast.error(error.message);
        return;
      }
      toast.success("Worker updated");
      setOpen(false);
      load();
      return;
    }

    // NEW worker — sign up via auth then insert worker + role
    const parsed = newSchema.safeParse(form);
    if (!parsed.success) {
      const e: Record<string, string> = {};
      parsed.error.issues.forEach((i) => (e[i.path[0] as string] = i.message));
      setErrors(e);
      return;
    }
    setSaving(true);

    const code = await nextCode();
    const { data: signup, error: signupErr } = await supabase.auth.signUp({
      email: parsed.data.login_email,
      password: parsed.data.temporary_password,
      options: { emailRedirectTo: `${window.location.origin}/` },
    });
    if (signupErr || !signup.user) {
      setSaving(false);
      toast.error(signupErr?.message ?? "Could not create account");
      return;
    }
    const userId = signup.user.id;

    const { error: insErr } = await supabase.from("workers").insert([
      {
        worker_code: code,
        name: parsed.data.name,
        role: parsed.data.role,
        user_id: userId,
        login_email: parsed.data.login_email,
        active: parsed.data.active,
      },
    ]);
    if (insErr) {
      setSaving(false);
      toast.error(insErr.message);
      return;
    }
    await supabase.from("user_roles").insert([{ user_id: userId, role: parsed.data.role }]);

    setSaving(false);
    setCreatedCreds({ email: parsed.data.login_email, pwd: parsed.data.temporary_password });
    toast.success("Worker created");
    setOpen(false);
    load();
  }

  return (
    <div className="p-4 md:p-6 max-w-6xl mx-auto">
      <PageHeader
        title="Workers"
        description="Staff with login accounts"
        action={
          <Button onClick={openNew}>
            <Plus className="h-4 w-4" /> Add Worker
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
          searchKeys={["name", "worker_code", "login_email"]}
          columns={[
            {
              key: "code",
              header: "Worker ID",
              cell: (r) => <span className="font-mono text-xs">{r.worker_code}</span>,
              sortValue: (r) => r.worker_code,
            },
            {
              key: "name",
              header: "Name",
              cell: (r) => <span className="font-medium">{r.name}</span>,
              sortValue: (r) => r.name.toLowerCase(),
            },
            {
              key: "role",
              header: "Role",
              cell: (r) => (
                <span className="status-pill bg-primary/10 text-primary">{ROLE_LABELS[r.role]}</span>
              ),
            },
            { key: "email", header: "Login Email", cell: (r) => r.login_email ?? "—" },
            { key: "joined", header: "Joined", cell: (r) => r.joined_date },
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
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Worker" : "Add Worker"}</DialogTitle>
            <DialogDescription>
              {editing
                ? "Update name, role or status."
                : "Creates a Workchart login account for this worker."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Field label="Worker Name" error={errors.name} required>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </Field>
            <Field label="Role" required>
              <Select
                value={form.role}
                onValueChange={(v: AppRole) => setForm({ ...form, role: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ALL_ROLES.map((r) => (
                    <SelectItem key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            {!editing && (
              <>
                <Field label="Login Email" error={errors.login_email} required>
                  <Input
                    type="email"
                    value={form.login_email}
                    onChange={(e) => setForm({ ...form, login_email: e.target.value })}
                  />
                </Field>
                <Field label="Temporary Password" error={errors.temporary_password} required>
                  <div className="flex gap-2">
                    <Input
                      value={form.temporary_password}
                      onChange={(e) => setForm({ ...form, temporary_password: e.target.value })}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setForm({ ...form, temporary_password: genPwd() })}
                    >
                      Regen
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Shown once after creation — share with the worker.
                  </p>
                </Field>
              </>
            )}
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
              {editing ? "Save" : "Create Worker"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!createdCreds} onOpenChange={(v) => !v && setCreatedCreds(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Worker login created</DialogTitle>
            <DialogDescription>
              Save these credentials now — the password will not be shown again.
            </DialogDescription>
          </DialogHeader>
          {createdCreds && (
            <div className="space-y-2 font-mono text-sm">
              <div className="flex items-center justify-between p-2 bg-muted rounded">
                <span>{createdCreds.email}</span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => navigator.clipboard.writeText(createdCreds.email)}
                >
                  <Copy className="h-3.5 w-3.5" />
                </Button>
              </div>
              <div className="flex items-center justify-between p-2 bg-muted rounded">
                <span>{createdCreds.pwd}</span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => navigator.clipboard.writeText(createdCreds.pwd)}
                >
                  <Copy className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button onClick={() => setCreatedCreds(null)}>Done</Button>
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
