import { useState } from "react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import type { PodType } from "@/lib/orderStatus";

const CARRIER_BY_POD: Record<string, string> = {
  TN: "Delhivery",
  IND: "Delhivery",
  INTL_UPS: "UPS",
  INTL_ARAMEX: "Aramex",
  UNRESOLVED: "",
};

interface Row {
  id: string;
  order_no: string;
  product_name: string;
  size: string | null;
  pod: PodType | null;
  sla_deadline: string | null;
}

export function BulkShipDialog({ rows, open, onClose, onDone }: {
  rows: Row[]; open: boolean; onClose: () => void; onDone: () => void;
}) {
  const { user, workerName } = useAuth();
  const [tracking, setTracking] = useState<Record<string, string>>(() =>
    Object.fromEntries(rows.map((r) => [r.id, ""]))
  );
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!user) return;
    const missing = rows.filter((r) => !tracking[r.id]?.trim());
    if (missing.length) {
      toast.error(`${missing.length} order(s) missing tracking numbers`);
      return;
    }
    setBusy(true);

    for (const r of rows) {
      const carrier = CARRIER_BY_POD[r.pod ?? "UNRESOLVED"] ?? "";
      const onTime = r.sla_deadline ? date <= r.sla_deadline : null;
      const slaStatus = onTime === null ? null : onTime ? "on_time" : "breached";
      const { error } = await supabase.from("orders").update({
        current_status: "dispatched",
        tracking_number: tracking[r.id].trim(),
        carrier,
        shipped_date: date,
        shipped_by: user.id,
        sla_status: slaStatus,
      }).eq("id", r.id);
      if (error) {
        toast.error(`${r.order_no}: ${error.message}`);
        continue;
      }
      const slaTag = onTime === null ? "" : onTime ? " · ✅ On time" : " · ⚠️ SLA breached";
      await supabase.from("communication_log").insert({
        order_id: r.id,
        event_type: "shipped",
        message: `Shipped via ${carrier || "carrier"} · Tracking: ${tracking[r.id].trim()}${slaTag}`,
        actor_name: workerName ?? user.email ?? "User",
        created_by: user.id,
      });
    }

    toast.success(`${rows.length} order(s) shipped`);
    setBusy(false);
    onDone();
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && !busy && onClose()}>
      <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Bulk Shipment — {rows.length} orders</DialogTitle>
        </DialogHeader>
        <div>
          <label className="text-xs font-medium mb-1 block">Shipped Date</label>
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="max-w-xs mb-3" />
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Order No</TableHead>
              <TableHead>Product</TableHead>
              <TableHead>Size</TableHead>
              <TableHead>Tracking Number *</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="font-mono">{r.order_no}</TableCell>
                <TableCell>{r.product_name}</TableCell>
                <TableCell>{r.size ?? "—"}</TableCell>
                <TableCell>
                  <Input
                    value={tracking[r.id] ?? ""}
                    onChange={(e) => setTracking((p) => ({ ...p, [r.id]: e.target.value }))}
                    placeholder="Tracking #"
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={submit} disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Confirm All
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
