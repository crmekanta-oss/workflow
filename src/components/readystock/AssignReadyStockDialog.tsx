import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { canFulfil, logAction, type ReadyStockUnit } from "@/lib/readyStockHelpers";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";

interface OrderLite {
  id: string;
  order_no: string | null;
  product_name: string;
  size: string | null;
  style_id: string | null;
  styles?: { category: string | null } | null;
}

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** Either provide an order to assign to (Option A from order screen) */
  order?: OrderLite | null;
  /** Or provide a unit and let user pick the order (Option B from QR scan) */
  unit?: ReadyStockUnit | null;
  onAssigned?: () => void;
}

export function AssignReadyStockDialog({ open, onOpenChange, order, unit, onAssigned }: Props) {
  const [units, setUnits] = useState<ReadyStockUnit[]>([]);
  const [orders, setOrders] = useState<OrderLite[]>([]);
  const [pickedUnitId, setPickedUnitId] = useState<string>("");
  const [pickedOrderId, setPickedOrderId] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [kidsSubType, setKidsSubType] = useState<string | null>(null);

  // Load available units for the order's style
  useEffect(() => {
    if (!open || !order?.style_id) return;
    setLoading(true);
    (async () => {
      const [u, sr] = await Promise.all([
        supabase
          .from("ready_stock_inventory")
          .select("*")
          .eq("style_id", order.style_id)
          .eq("status", "available")
          .order("size")
          .order("series"),
        supabase.from("style_semi_stitch_rules").select("sub_type").eq("style_id", order.style_id).limit(1),
      ]);
      setUnits((u.data as ReadyStockUnit[]) ?? []);
      setKidsSubType((sr.data?.[0] as any)?.sub_type ?? null);
      setLoading(false);
    })();
  }, [open, order?.style_id]);

  // Load orders for unit-first flow
  useEffect(() => {
    if (!open || !unit?.style_id) return;
    setLoading(true);
    supabase
      .from("orders")
      .select("id,order_no,product_name,size,style_id, styles:styles!orders_style_id_fkey(category)" as any)
      .eq("style_id", unit.style_id)
      .in("current_status", ["order_pasted", "fabric_issued", "cutting", "stitching"])
      .order("created_at", { ascending: false })
      .limit(50)
      .then(({ data }) => {
        // Fallback if FK alias unavailable
        const list = (data as any[]) ?? [];
        setOrders(
          list.map((o) => ({
            id: o.id,
            order_no: o.order_no,
            product_name: o.product_name,
            size: o.size,
            style_id: o.style_id,
            styles: o.styles ?? null,
          })),
        );
        setLoading(false);
      });
  }, [open, unit?.style_id]);

  const matches = useMemo(() => {
    if (!order) return [];
    const cat = order.styles?.category ?? null;
    return units
      .map((u) => {
        const exact = u.size.toUpperCase() === (order.size ?? "").toUpperCase();
        const ok = exact || canFulfil(u.size, order.size ?? "", u.stock_type, cat, kidsSubType);
        return { u, exact, ok };
      })
      .filter((x) => x.ok)
      .sort((a, b) => Number(b.exact) - Number(a.exact));
  }, [units, order, kidsSubType]);

  async function confirm() {
    const targetUnit = unit ?? units.find((x) => x.id === pickedUnitId);
    const targetOrder = order ?? orders.find((x) => x.id === pickedOrderId);
    if (!targetUnit || !targetOrder) {
      toast.error("Pick both a unit and an order");
      return;
    }
    setBusy(true);
    try {
      const { error: e1 } = await supabase
        .from("ready_stock_inventory")
        .update({
          status: "reserved",
          order_id: targetOrder.id,
          order_number: targetOrder.order_no,
          reserved_at: new Date().toISOString(),
        })
        .eq("id", targetUnit.id)
        .eq("status", "available");
      if (e1) throw e1;
      await logAction(targetUnit, "reserved", {
        order_id: targetOrder.id,
        order_number: targetOrder.order_no,
      });
      toast.success(`Unit ${targetUnit.unique_code} reserved for ${targetOrder.order_no}`);
      onAssigned?.();
      onOpenChange(false);
    } catch (e: any) {
      toast.error(e.message ?? "Failed to assign");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {order ? `Assign Ready Stock → ${order.order_no}` : `Assign ${unit?.unique_code} to an Order`}
          </DialogTitle>
        </DialogHeader>

        {loading ? (
          <div className="flex justify-center py-6"><Loader2 className="h-6 w-6 animate-spin" /></div>
        ) : order ? (
          matches.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4">No compatible available units for this style.</p>
          ) : (
            <div className="max-h-80 overflow-y-auto border rounded-md divide-y">
              {matches.map(({ u, exact }) => (
                <label key={u.id} className="flex items-center gap-3 p-3 hover:bg-muted cursor-pointer">
                  <input
                    type="radio"
                    name="unit"
                    checked={pickedUnitId === u.id}
                    onChange={() => setPickedUnitId(u.id)}
                  />
                  <div className="flex-1 min-w-0">
                    <div className="font-mono text-sm">{u.unique_code}</div>
                    <div className="text-xs text-muted-foreground">
                      Size {u.size} · {u.stock_type === "semi_stitch" ? "Semi-Stitch" : "Full-Stitch"} · {u.condition}
                    </div>
                  </div>
                  {exact ? (
                    <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200">✅ Exact</Badge>
                  ) : (
                    <Badge className="bg-amber-100 text-amber-800 border-amber-200">⚠️ Compatible</Badge>
                  )}
                </label>
              ))}
            </div>
          )
        ) : (
          <div className="grid gap-2">
            <Label>Order</Label>
            <select
              className="h-10 rounded-md border bg-background px-3 text-sm"
              value={pickedOrderId}
              onChange={(e) => setPickedOrderId(e.target.value)}
            >
              <option value="">Select order…</option>
              {orders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.order_no} — {o.product_name} ({o.size})
                </option>
              ))}
            </select>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</Button>
          <Button
            onClick={confirm}
            disabled={busy || (order ? !pickedUnitId : !pickedOrderId)}
          >
            {busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Reserve & Assign
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
