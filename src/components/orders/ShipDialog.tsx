import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import {
  loadActiveCarriers,
  defaultCarrierForPod,
  type Carrier,
} from "@/lib/carriers";

export function ShipDialog({
  orderId,
  orderNo,
  pod,
  slaDeadline,
  open,
  onClose,
  onDone,
}: {
  orderId: string;
  orderNo: string;
  pod: string | null;
  slaDeadline: string | null;
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const { user, workerName } = useAuth();
  const [carriers, setCarriers] = useState<Carrier[]>([]);
  const [tracking, setTracking] = useState("");
  const [carrier, setCarrier] = useState<string>("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    void (async () => {
      const cs = await loadActiveCarriers();
      setCarriers(cs);
      const def = defaultCarrierForPod(cs, pod);
      setCarrier(def?.name ?? cs[0]?.name ?? "");
    })();
  }, [open, pod]);

  async function submit() {
    if (!tracking.trim()) {
      toast.error("Tracking number required");
      return;
    }
    if (!carrier) {
      toast.error("Carrier is required");
      return;
    }
    if (!user) return;
    setBusy(true);

    const onTime = slaDeadline ? date <= slaDeadline : null;
    const slaStatus = onTime === null ? null : onTime ? "on_time" : "breached";

    const { error } = await supabase
      .from("orders")
      .update({
        current_status: "dispatched",
        tracking_number: tracking.trim(),
        carrier: carrier.trim() || null,
        shipped_date: date,
        shipped_by: user.id,
        sla_status: slaStatus,
      })
      .eq("id", orderId);

    if (error) {
      toast.error(error.message);
      setBusy(false);
      return;
    }

    const slaTag = onTime === null ? "" : onTime ? " · ✅ On time" : " · ⚠️ SLA breached";

    await supabase.from("communication_log").insert({
      order_id: orderId,
      event_type: "shipped",
      message: `Shipped via ${carrier} · Tracking: ${tracking.trim()}${slaTag}`,
      actor_name: workerName ?? user.email ?? "User",
      created_by: user.id,
    });

    toast.success("Order shipped");
    setBusy(false);
    onDone();
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Confirm Shipment — {orderNo}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <label className="text-xs font-medium mb-1 block">Carrier *</label>
            <Select value={carrier} onValueChange={setCarrier}>
              <SelectTrigger>
                <SelectValue placeholder="Select carrier" />
              </SelectTrigger>
              <SelectContent>
                {carriers.map((c) => (
                  <SelectItem key={c.id} value={c.name}>
                    {c.name}
                    {c.default_pod === pod && (
                      <span className="ml-2 text-xs text-muted-foreground">(default)</span>
                    )}
                  </SelectItem>
                ))}
                {carriers.length === 0 && (
                  <SelectItem value="__none__" disabled>
                    No active carriers — add in Settings
                  </SelectItem>
                )}
              </SelectContent>
            </Select>
          </div>
          <div>
            <label className="text-xs font-medium mb-1 block">Tracking Number *</label>
            <Input
              value={tracking}
              onChange={(e) => setTracking(e.target.value)}
              placeholder="e.g. 1234567890"
            />
          </div>
          <div>
            <label className="text-xs font-medium mb-1 block">Shipped Date</label>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Confirm Shipment
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
