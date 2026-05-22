import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import { adjustStock, type StockType } from "@/lib/stockHelpers";
import { toast } from "sonner";

export function AdjustStockDialog({
  open,
  onClose,
  onSaved,
  row,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  row: {
    id: string;
    style_id: string | null;
    size: string | null;
    qty: number;
    type: StockType;
    style_name?: string;
  } | null;
}) {
  const { user, workerName } = useAuth();
  const [newQty, setNewQty] = useState("0");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open && row) {
      setNewQty(String(row.qty));
      setReason("");
    }
  }, [open, row]);

  async function save() {
    if (!user || !row) return;
    const n = parseInt(newQty, 10);
    if (isNaN(n) || n < 0) {
      toast.error("Qty must be ≥ 0");
      return;
    }
    if (!reason.trim()) {
      toast.error("Reason required");
      return;
    }
    setBusy(true);
    try {
      await adjustStock({
        rowId: row.id,
        styleId: row.style_id,
        size: row.size,
        stockType: row.type,
        oldQty: row.qty,
        newQty: n,
        reason: reason.trim(),
        userId: user.id,
        actorName: workerName ?? undefined,
      });
      toast.success("Stock adjusted");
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
          <DialogTitle>Adjust Stock</DialogTitle>
        </DialogHeader>
        {row && (
          <div className="space-y-3">
            <div className="text-sm text-muted-foreground">
              {row.style_name} · {row.size} · {row.type === "semi_stitched" ? "Semi" : "Fully"}-Stitched
            </div>
            <div>
              <Label>Current Qty</Label>
              <div className="text-2xl font-semibold">{row.qty}</div>
            </div>
            <div>
              <Label>New Qty</Label>
              <Input type="number" min={0} value={newQty} onChange={(e) => setNewQty(e.target.value)} />
            </div>
            <div>
              <Label>Reason (required)</Label>
              <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Found extra units in store, damaged in transit…" />
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={save} disabled={busy}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
