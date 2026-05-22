import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { logAction, type ReadyStockUnit } from "@/lib/readyStockHelpers";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";

export function WriteOffDialog({
  open,
  onOpenChange,
  unit,
  onDone,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  unit: ReadyStockUnit | null;
  onDone: () => void;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!unit) return;
    if (reason.trim().length < 3) {
      toast.error("Reason is required");
      return;
    }
    setBusy(true);
    const { error } = await supabase
      .from("ready_stock_inventory")
      .update({ status: "written_off", written_off_reason: reason })
      .eq("id", unit.id);
    if (error) {
      toast.error(error.message);
      setBusy(false);
      return;
    }
    await logAction(unit, "written_off", { notes: reason });
    toast.success("Unit written off");
    setBusy(false);
    setReason("");
    onDone();
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Write Off {unit?.unique_code}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-2">
          <Label>Reason</Label>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</Button>
          <Button variant="destructive" onClick={submit} disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Write Off
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function InspectDialog({
  open,
  onOpenChange,
  unit,
  onDone,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  unit: ReadyStockUnit | null;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);

  async function decide(decision: "sellable" | "damaged") {
    if (!unit) return;
    setBusy(true);
    const { data: u } = await supabase.auth.getUser();
    const patch =
      decision === "sellable"
        ? { status: "available", inspected_by: u.user?.email ?? null, inspected_at: new Date().toISOString() }
        : { status: "written_off", written_off_reason: "Damaged on inspection", inspected_by: u.user?.email ?? null, inspected_at: new Date().toISOString() };
    const { error } = await supabase.from("ready_stock_inventory").update(patch).eq("id", unit.id);
    if (error) {
      toast.error(error.message);
      setBusy(false);
      return;
    }
    await logAction(unit, decision === "sellable" ? "inspected_sellable" : "inspected_damaged");
    toast.success(decision === "sellable" ? "Marked Available" : "Written off");
    setBusy(false);
    onDone();
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Inspect {unit?.unique_code}</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">Mark this unit after physical inspection.</p>
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</Button>
          <Button variant="destructive" onClick={() => decide("damaged")} disabled={busy}>Damaged · Write Off</Button>
          <Button onClick={() => decide("sellable")} disabled={busy}>Sellable · Available</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
