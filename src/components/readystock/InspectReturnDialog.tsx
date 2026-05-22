import { useState } from "react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { addStock, type StockType } from "@/lib/stockHelpers";
import { toast } from "sonner";

export function InspectReturnDialog({
  open,
  onClose,
  onSaved,
  ret,
  mode,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  ret: any | null;
  mode: "sellable" | "writeoff" | null;
}) {
  const { user, workerName } = useAuth();
  const [type, setType] = useState<StockType>("fully_stitched");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!user || !ret) return;
    setBusy(true);
    try {
      if (mode === "sellable") {
        await addStock({
          styleId: ret.style_id,
          size: ret.size,
          type,
          qty: 1,
          source: "Return - Sellable",
          notes: `From returns_log #${ret.id.slice(0, 6)}`,
          userId: user.id,
          actorName: workerName ?? undefined,
        });
        await supabase.from("returns_log" as any).update({
          status: "sellable",
          disposition_type: type,
          inspected_by: user.id,
          inspected_by_name: workerName,
          inspected_at: new Date().toISOString(),
        } as any).eq("id", ret.id);
        // comm log
        if (ret.order_id) {
          await supabase.from("communication_log").insert({
            order_id: ret.order_id,
            event_type: "return_sellable",
            message: `Return marked sellable, added to ${type === "semi_stitched" ? "Semi" : "Fully"}-Stitched ready stock.`,
            actor_name: workerName,
            created_by: user.id,
          });
        }
        toast.success("Added to ready stock");
      } else {
        if (!reason.trim()) { toast.error("Write-off reason required"); setBusy(false); return; }
        await supabase.from("returns_log" as any).update({
          status: "write_off",
          write_off_reason: reason.trim(),
          inspected_by: user.id,
          inspected_by_name: workerName,
          inspected_at: new Date().toISOString(),
        } as any).eq("id", ret.id);
        await supabase.from("stock_movements" as any).insert({
          style_id: ret.style_id,
          size: ret.size,
          type: "write_off",
          qty_change: 0,
          reason: reason.trim(),
          notes: `Write-off from returns_log`,
          created_by: user.id,
          actor_name: workerName,
        } as any);
        toast.success("Written off");
      }
      onSaved();
      onClose();
    } catch (e: any) {
      toast.error(e.message ?? "Failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{mode === "sellable" ? "Mark Sellable" : "Write Off"}</DialogTitle>
        </DialogHeader>
        {ret && (
          <div className="space-y-3">
            <div className="text-sm text-muted-foreground">
              Order: {ret.order_no ?? "—"} · Size: {ret.size}
            </div>
            {mode === "sellable" ? (
              <div>
                <Label>Add to which inventory?</Label>
                <Select value={type} onValueChange={(v) => setType(v as StockType)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="semi_stitched">Semi-Stitched</SelectItem>
                    <SelectItem value="fully_stitched">Fully Stitched</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ) : (
              <div>
                <Label>Write-off Reason (required)</Label>
                <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Fabric damaged beyond repair" />
              </div>
            )}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={save} disabled={busy} variant={mode === "writeoff" ? "destructive" : "default"}>
            Confirm
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
