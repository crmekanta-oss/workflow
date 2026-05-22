import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Loader2, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";

interface Props {
  open: boolean;
  onClose: () => void;
  onDone: () => void;
  order: {
    id: string;
    order_no: string;
    product_name: string;
    size: string | null;
    alteration_attempts?: number | null;
  };
}

export function CompleteAlterationDialog({ open, onClose, onDone, order }: Props) {
  const { user, workerName } = useAuth();
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (notes.trim().length < 5) {
      toast.error("Please describe what was fixed (min 5 characters)");
      return;
    }
    if (!user) return;
    setBusy(true);

    const attempt = (order.alteration_attempts ?? 0) + 1;
    const actor = workerName ?? user.email ?? "Tailor";

    const { error } = await supabase
      .from("orders")
      .update({
        current_status: "qc",
        alteration_attempts: attempt,
      })
      .eq("id", order.id);

    if (error) {
      toast.error(error.message);
      setBusy(false);
      return;
    }

    await supabase.from("communication_log").insert({
      order_id: order.id,
      event_type: "alteration_complete",
      message: `Alteration #${attempt} completed by ${actor} at ${new Date().toLocaleTimeString()}. Notes: ${notes.trim()}. Returned to QC queue.`,
      actor_name: actor,
      created_by: user.id,
    });

    // Notify QC team
    const { data: qcUsers } = await supabase
      .from("user_roles").select("user_id").eq("role", "qc");
    if (qcUsers?.length) {
      await supabase.from("notifications").insert(
        qcUsers.map((u) => ({
          user_id: u.user_id,
          type: "alteration_returned",
          message: `${order.order_no} returned from Alteration. Ready for re-inspection.`,
          order_id: order.id,
        }))
      );
    }

    setBusy(false);
    setNotes("");
    toast.success("Sent back to QC");
    onDone();
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && !busy && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Complete Alteration</DialogTitle>
          <DialogDescription className="font-mono text-foreground">
            {order.order_no} — {order.product_name}{order.size ? ` · ${order.size}` : ""}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <label className="text-sm font-medium">Alteration Notes</label>
          <Textarea
            rows={4}
            placeholder="What was fixed? (required, min 5 chars)"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            disabled={busy}
          />
          <p className="text-xs text-muted-foreground">
            {notes.trim().length}/5 minimum
          </p>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={submit} disabled={busy || notes.trim().length < 5}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
            Done — Send to QC
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
