import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Boxes, Loader2 } from "lucide-react";
import { AssignReadyStockDialog } from "@/components/readystock/AssignReadyStockDialog";
import { canFulfil } from "@/lib/readyStockHelpers";

interface Props {
  orderId: string;
  orderNo: string | null;
  productName: string;
  styleId: string | null;
  size: string | null;
  category: string | null;
  /** Existing assignment, if any */
  assignedCode?: string | null;
  onChanged?: () => void;
}

export function ReadyStockBanner({ orderId, orderNo, productName, styleId, size, category, assignedCode, onChanged }: Props) {
  const [count, setCount] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [kidsSubType, setKidsSubType] = useState<string | null>(null);

  useEffect(() => {
    if (!styleId || !size) {
      setCount(0);
      return;
    }
    (async () => {
      const [u, sr] = await Promise.all([
        supabase
          .from("ready_stock_inventory")
          .select("size, stock_type, status")
          .eq("style_id", styleId)
          .eq("status", "available"),
        supabase.from("style_semi_stitch_rules").select("sub_type").eq("style_id", styleId).limit(1),
      ]);
      const sub = (sr.data?.[0] as any)?.sub_type ?? null;
      setKidsSubType(sub);
      const list = (u.data ?? []) as any[];
      const matching = list.filter((r) =>
        canFulfil(r.size, size, r.stock_type as any, category, sub),
      );
      setCount(matching.length);
    })();
  }, [styleId, size, category, assignedCode]);

  if (assignedCode) {
    return (
      <div className="rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm flex items-center gap-2">
        <Boxes className="h-4 w-4 text-emerald-700" />
        <span>Assigned ready stock: <code className="font-mono">{assignedCode}</code></span>
      </div>
    );
  }
  if (count === null) {
    return (
      <div className="rounded-md border bg-muted/40 p-3 text-sm flex items-center gap-2">
        <Loader2 className="h-4 w-4 animate-spin" /> Checking ready stock…
      </div>
    );
  }
  if (count === 0) return null;

  return (
    <>
      <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Boxes className="h-4 w-4 text-amber-700" />
          <span>{count} compatible unit{count > 1 ? "s" : ""} available in Ready Stock</span>
        </div>
        <Button size="sm" onClick={() => setOpen(true)}>Assign Ready Stock</Button>
      </div>
      <AssignReadyStockDialog
        open={open}
        onOpenChange={setOpen}
        order={{ id: orderId, order_no: orderNo, product_name: productName, size: size ?? "", style_id: styleId, styles: { category } }}
        onAssigned={() => {
          setCount((c) => (c ? c - 1 : 0));
          onChanged?.();
        }}
      />
    </>
  );
}
