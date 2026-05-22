import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { HOLD_REASONS, defaultResponsibleRoles, type HoldReason } from "@/lib/holdReasons";
import { ROLE_LABELS, type AppRole } from "@/lib/roles";

export function RaiseHoldDialog({
  orderId,
  orderNo,
  open,
  onClose,
  onDone,
}: {
  orderId: string;
  orderNo: string;
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const { user, workerName } = useAuth();
  const [reason, setReason] = useState<HoldReason>("Fabric issue");
  const [notes, setNotes] = useState("");
  const [team, setTeam] = useState<AppRole[]>(defaultResponsibleRoles("Fabric issue"));
  const [busy, setBusy] = useState(false);

  function changeReason(r: HoldReason) {
    setReason(r);
    setTeam(defaultResponsibleRoles(r));
  }

  async function submit() {
    if (notes.trim().length < 5) {
      toast.error("Please add at least 5 characters of notes");
      return;
    }
    if (!user) return;
    setBusy(true);

    const responsibleTeam = team.join(",");

    // 1. Insert hold
    const { error: hErr } = await supabase.from("holds").insert({
      order_id: orderId,
      reason,
      notes: notes.trim(),
      raised_by: user.id,
      responsible_team: responsibleTeam,
    });
    if (hErr) {
      toast.error(hErr.message);
      setBusy(false);
      return;
    }

    // 2. Mark order on hold (overlay flag)
    await supabase.from("orders").update({ hold_active: true }).eq("id", orderId);

    // 3. Append to communication log
    await supabase.from("communication_log").insert({
      order_id: orderId,
      event_type: "hold_raised",
      message: `Raised hold — ${reason}: ${notes.trim()}`,
      actor_name: workerName ?? user.email ?? "User",
      created_by: user.id,
    });

    // 4. Notify responsible users (find workers with those roles)
    const { data: roleUsers } = await supabase
      .from("user_roles")
      .select("user_id")
      .in("role", team);
    const recipients = Array.from(new Set((roleUsers ?? []).map((r) => r.user_id))).filter(
      (uid) => uid && uid !== user.id,
    );
    if (recipients.length) {
      await supabase.from("notifications").insert(
        recipients.map((uid) => ({
          user_id: uid,
          order_id: orderId,
          type: "hold_raised",
          message: `🔴 Hold raised on ${orderNo} — ${reason}`,
        })),
      );
    }

    toast.success("Hold raised");
    setBusy(false);
    setNotes("");
    onDone();
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Raise Hold — {orderNo}</DialogTitle>
          <DialogDescription>
            The order will be flagged on hold. Clock-in is blocked until resolved.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div>
            <label className="text-xs font-medium mb-1 block">Reason</label>
            <Select value={reason} onValueChange={(v) => changeReason(v as HoldReason)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {HOLD_REASONS.map((r) => (
                  <SelectItem key={r} value={r}>{r}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div>
            <label className="text-xs font-medium mb-1 block">
              Notes <span className="text-muted-foreground">(min 5 chars)</span>
            </label>
            <Textarea
              rows={4}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Describe what's blocking this order…"
            />
          </div>

          <div>
            <label className="text-xs font-medium mb-1 block">Responsible team</label>
            <div className="flex flex-wrap gap-1.5">
              {team.map((r) => (
                <span key={r} className="status-pill bg-primary/10 text-primary">
                  {ROLE_LABELS[r]}
                </span>
              ))}
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={submit} disabled={busy} variant="destructive">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Raise Hold
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ResolveHoldDialog({
  orderId,
  holdId,
  orderNo,
  open,
  onClose,
  onDone,
}: {
  orderId: string;
  holdId: string;
  orderNo: string;
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const { user, workerName } = useAuth();
  const [resolution, setResolution] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (resolution.trim().length < 5) {
      toast.error("Please add resolution notes");
      return;
    }
    if (!user) return;
    setBusy(true);

    const { error } = await supabase
      .from("holds")
      .update({
        resolved_by: user.id,
        resolved_at: new Date().toISOString(),
        resolution_notes: resolution.trim(),
      })
      .eq("id", holdId);
    if (error) {
      toast.error(error.message);
      setBusy(false);
      return;
    }

    await supabase.from("orders").update({ hold_active: false }).eq("id", orderId);

    await supabase.from("communication_log").insert({
      order_id: orderId,
      event_type: "hold_resolved",
      message: `Resolved hold: ${resolution.trim()}`,
      actor_name: workerName ?? user.email ?? "User",
      created_by: user.id,
    });

    toast.success("Hold resolved");
    setBusy(false);
    setResolution("");
    onDone();
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Resolve Hold — {orderNo}</DialogTitle>
          <DialogDescription>The order will resume from where it was.</DialogDescription>
        </DialogHeader>
        <Textarea
          rows={4}
          value={resolution}
          onChange={(e) => setResolution(e.target.value)}
          placeholder="How was the issue resolved?"
        />
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={submit} disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Resolve
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
