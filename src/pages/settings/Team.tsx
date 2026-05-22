import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import {
  ASSIGNABLE_ROLES,
  ROLE_LABELS,
  type AppRole,
} from "@/lib/roles";
import {
  ASSIGNABLE_SCREENS,
  DEFAULT_SCREENS_BY_ROLE,
  SCREEN_LABELS,
  type ScreenKey,
} from "@/lib/screens";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ArrowLeft,
  Eye,
  EyeOff,
  Loader2,
  MoreVertical,
  Plus,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";
import { formatDistanceToNow } from "date-fns";

interface Member {
  id: string;
  email: string | null;
  full_name: string | null;
  first_login: boolean;
  is_active: boolean;
  last_login_at: string | null;
  screen_permissions: string[];
  roles: string[];
  is_super_admin: boolean;
  created_at: string;
}

type FormState = {
  full_name: string;
  email: string;
  password: string;
  role: AppRole;
  screens: ScreenKey[];
};

const blankForm: FormState = {
  full_name: "",
  email: "",
  password: "",
  role: "view_only",
  screens: DEFAULT_SCREENS_BY_ROLE.view_only as ScreenKey[],
};

async function callTeamAdmin(payload: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke("team-admin", {
    body: payload,
  });
  if (error) throw new Error(error.message);
  if (data?.error) throw new Error(data.error);
  return data;
}

function statusBadge(m: Member) {
  if (!m.is_active) return <Badge variant="outline" className="text-amber-600 border-amber-300">Deactivated</Badge>;
  if (!m.last_login_at) return <Badge variant="secondary">Never logged in</Badge>;
  const last = new Date(m.last_login_at);
  const days = (Date.now() - last.getTime()) / (1000 * 60 * 60 * 24);
  if (days > 30) return <Badge variant="outline" className="text-amber-600 border-amber-300">Inactive</Badge>;
  return <Badge className="bg-emerald-600 hover:bg-emerald-600">Active</Badge>;
}

export default function Team() {
  const navigate = useNavigate();
  const { isSuperAdmin, loading: authLoading } = useAuth();
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<Member | null>(null);
  const [resetting, setResetting] = useState<Member | null>(null);
  const [deleting, setDeleting] = useState<Member | null>(null);
  const [form, setForm] = useState<FormState>(blankForm);
  const [showPwd, setShowPwd] = useState(false);
  const [resetPwd, setResetPwd] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!authLoading && !isSuperAdmin) {
      navigate("/", { replace: true });
    }
  }, [authLoading, isSuperAdmin, navigate]);

  async function refresh() {
    setLoading(true);
    try {
      const data = await callTeamAdmin({ action: "list" });
      setMembers(data.members ?? []);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (isSuperAdmin) refresh();
  }, [isSuperAdmin]);

  function openCreate() {
    setForm(blankForm);
    setShowPwd(false);
    setCreateOpen(true);
  }

  function openEdit(m: Member) {
    setEditing(m);
    setForm({
      full_name: m.full_name ?? "",
      email: m.email ?? "",
      password: "",
      role: ((m.roles[0] as AppRole) ?? "view_only"),
      screens: (m.screen_permissions as ScreenKey[]) ?? [],
    });
  }

  function setRoleAndDefaults(role: AppRole) {
    setForm((f) => ({
      ...f,
      role,
      screens: (DEFAULT_SCREENS_BY_ROLE[role] ?? []) as ScreenKey[],
    }));
  }

  function toggleScreen(s: ScreenKey, checked: boolean) {
    setForm((f) => ({
      ...f,
      screens: checked ? Array.from(new Set([...f.screens, s])) : f.screens.filter((x) => x !== s),
    }));
  }

  async function submitCreate() {
    if (!form.full_name.trim() || !form.email.trim() || !form.password || !form.role) {
      toast.error("All fields are required");
      return;
    }
    if (form.password.length < 8) {
      toast.error("Temporary password must be at least 8 characters");
      return;
    }
    setBusy(true);
    try {
      await callTeamAdmin({
        action: "create",
        email: form.email.trim().toLowerCase(),
        full_name: form.full_name.trim(),
        password: form.password,
        role: form.role,
        screen_permissions: form.screens,
      });
      toast.success("Team member created");
      setCreateOpen(false);
      refresh();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitEdit() {
    if (!editing) return;
    setBusy(true);
    try {
      await callTeamAdmin({
        action: "update",
        user_id: editing.id,
        full_name: form.full_name.trim(),
        role: form.role,
        screen_permissions: form.screens,
      });
      toast.success("Updated");
      setEditing(null);
      refresh();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitReset() {
    if (!resetting) return;
    if (resetPwd.length < 8) {
      toast.error("Password must be at least 8 characters");
      return;
    }
    setBusy(true);
    try {
      await callTeamAdmin({
        action: "reset_password",
        user_id: resetting.id,
        new_password: resetPwd,
      });
      toast.success("Password reset. Member must change it on next login.");
      setResetting(null);
      setResetPwd("");
      refresh();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(m: Member) {
    setBusy(true);
    try {
      await callTeamAdmin({
        action: m.is_active ? "deactivate" : "activate",
        user_id: m.id,
      });
      toast.success(m.is_active ? "Deactivated" : "Activated");
      refresh();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitDelete() {
    if (!deleting) return;
    setBusy(true);
    try {
      await callTeamAdmin({ action: "delete", user_id: deleting.id });
      toast.success("Deleted");
      setDeleting(null);
      refresh();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  }

  const sorted = useMemo(
    () => [...members].sort((a, b) => (b.is_super_admin ? 1 : 0) - (a.is_super_admin ? 1 : 0)),
    [members]
  );

  if (authLoading || !isSuperAdmin) return null;

  return (
    <div className="p-4 md:p-6 max-w-6xl mx-auto space-y-4">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={() => navigate("/settings")}>
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div className="flex-1">
          <h1 className="text-xl md:text-2xl font-semibold flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" /> Team Management
          </h1>
          <p className="text-sm text-muted-foreground">
            Super Admin only. Create accounts, set roles, and manage screen access.
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4 mr-1" /> Add Team Member
        </Button>
      </div>

      <Card className="overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin mx-auto" />
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Screens</TableHead>
                <TableHead>Last login</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {sorted.map((m) => (
                <TableRow key={m.id}>
                  <TableCell className="font-medium">
                    {m.full_name ?? "—"}
                    {m.is_super_admin && (
                      <Badge className="ml-2 bg-primary">Super Admin</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-sm">{m.email}</TableCell>
                  <TableCell className="text-sm">
                    {m.is_super_admin
                      ? "Super Admin"
                      : m.roles.map((r) => ROLE_LABELS[r as AppRole] ?? r).join(", ") || "—"}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground max-w-[260px] truncate">
                    {m.is_super_admin
                      ? "All screens"
                      : (m.screen_permissions as ScreenKey[])
                          .map((s) => SCREEN_LABELS[s] ?? s)
                          .join(", ") || "—"}
                  </TableCell>
                  <TableCell className="text-xs">
                    {m.last_login_at
                      ? formatDistanceToNow(new Date(m.last_login_at), { addSuffix: true })
                      : "—"}
                  </TableCell>
                  <TableCell>{statusBadge(m)}</TableCell>
                  <TableCell>
                    {!m.is_super_admin && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon">
                            <MoreVertical className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => openEdit(m)}>Edit</DropdownMenuItem>
                          <DropdownMenuItem onClick={() => setResetting(m)}>
                            Reset password
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => toggleActive(m)}>
                            {m.is_active ? "Deactivate" : "Activate"}
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            className="text-destructive focus:text-destructive"
                            onClick={() => setDeleting(m)}
                          >
                            Delete
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {sorted.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="text-center text-muted-foreground py-10">
                    No team members yet.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        )}
      </Card>

      {/* Create dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Add Team Member</DialogTitle>
            <DialogDescription>
              Account is created instantly. The member must change their password on first login.
            </DialogDescription>
          </DialogHeader>
          <MemberForm
            form={form}
            setForm={setForm}
            setRoleAndDefaults={setRoleAndDefaults}
            toggleScreen={toggleScreen}
            includePassword
            showPwd={showPwd}
            setShowPwd={setShowPwd}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={submitCreate} disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              Create
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit dialog */}
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Edit {editing?.full_name}</DialogTitle>
            <DialogDescription>{editing?.email}</DialogDescription>
          </DialogHeader>
          <MemberForm
            form={form}
            setForm={setForm}
            setRoleAndDefaults={setRoleAndDefaults}
            toggleScreen={toggleScreen}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={submitEdit} disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reset password */}
      <Dialog open={!!resetting} onOpenChange={(o) => !o && (setResetting(null), setResetPwd(""))}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Reset password</DialogTitle>
            <DialogDescription>
              {resetting?.full_name} will be required to change this password on next login.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label>New temporary password</Label>
            <Input
              type="text"
              value={resetPwd}
              onChange={(e) => setResetPwd(e.target.value)}
              placeholder="Min 8 characters"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => (setResetting(null), setResetPwd(""))} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={submitReset} disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              Reset
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirm */}
      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleting?.full_name}?</AlertDialogTitle>
            <AlertDialogDescription>This cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={submitDelete}
              disabled={busy}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function MemberForm({
  form,
  setForm,
  setRoleAndDefaults,
  toggleScreen,
  includePassword = false,
  showPwd,
  setShowPwd,
}: {
  form: FormState;
  setForm: (f: FormState | ((p: FormState) => FormState)) => void;
  setRoleAndDefaults: (r: AppRole) => void;
  toggleScreen: (s: ScreenKey, checked: boolean) => void;
  includePassword?: boolean;
  showPwd?: boolean;
  setShowPwd?: (v: boolean) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label>Full name</Label>
          <Input
            value={form.full_name}
            onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))}
          />
        </div>
        <div className="space-y-1.5">
          <Label>Email</Label>
          <Input
            type="email"
            value={form.email}
            disabled={!includePassword}
            onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
          />
        </div>
      </div>

      {includePassword && (
        <div className="space-y-1.5">
          <Label>Temporary password</Label>
          <div className="relative">
            <Input
              type={showPwd ? "text" : "password"}
              value={form.password}
              placeholder="e.g. Ekanta@2026"
              onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
              className="pr-10"
            />
            <button
              type="button"
              onClick={() => setShowPwd?.(!showPwd)}
              className="absolute inset-y-0 right-2 inline-flex items-center text-muted-foreground"
            >
              {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          <p className="text-xs text-muted-foreground">Min 8 characters. Member must change on first login.</p>
        </div>
      )}

      <div className="space-y-1.5">
        <Label>Role</Label>
        <Select value={form.role} onValueChange={(v) => setRoleAndDefaults(v as AppRole)}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ASSIGNABLE_ROLES.map((r) => (
              <SelectItem key={r} value={r}>
                {ROLE_LABELS[r]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2">
        <Label>Screen access</Label>
        <div className="grid grid-cols-2 gap-2 rounded-md border p-3">
          {ASSIGNABLE_SCREENS.map((s) => (
            <label key={s} className="flex items-center gap-2 text-sm cursor-pointer">
              <Checkbox
                checked={form.screens.includes(s)}
                onCheckedChange={(c) => toggleScreen(s, !!c)}
              />
              {SCREEN_LABELS[s]}
            </label>
          ))}
          <label className="flex items-center gap-2 text-sm text-muted-foreground col-span-2 pt-1 border-t">
            <Checkbox checked disabled />
            {SCREEN_LABELS.team_management} (Super Admin only)
          </label>
        </div>
      </div>
    </div>
  );
}
