import { supabase } from "@/integrations/supabase/client";

export type StockType = "semi_stitched" | "fully_stitched";

export interface StockMovementInsert {
  ready_stock_id: string | null;
  style_id: string | null;
  size: string | null;
  type: "add" | "deduct" | "adjust" | "return" | "write_off" | "transfer";
  stock_type: StockType | null;
  qty_change: number;
  reason?: string | null;
  notes?: string | null;
  order_id?: string | null;
  source?: string | null;
  created_by: string;
  actor_name?: string | null;
}

export async function logStockMovement(m: StockMovementInsert) {
  const { error } = await supabase.from("stock_movements" as any).insert(m as any);
  if (error) throw error;
}

/** Adds qty to a (style, size, type). Creates the row if missing. Logs movement. */
export async function addStock(opts: {
  styleId: string;
  size: string;
  type: StockType;
  qty: number;
  source: string;
  notes?: string;
  userId: string;
  actorName?: string;
  condition?: string;
}) {
  // Upsert ready_stock row
  const { data: existing } = await supabase
    .from("ready_stock")
    .select("id, qty")
    .eq("style_id", opts.styleId)
    .eq("size", opts.size)
    .eq("type", opts.type)
    .maybeSingle();

  let stockId: string;
  if (existing) {
    const newQty = (existing.qty ?? 0) + opts.qty;
    const { error } = await supabase
      .from("ready_stock")
      .update({ qty: newQty, updated_at: new Date().toISOString(), condition: opts.condition ?? null })
      .eq("id", existing.id);
    if (error) throw error;
    stockId = existing.id;
  } else {
    const { data, error } = await supabase
      .from("ready_stock")
      .insert({
        style_id: opts.styleId,
        size: opts.size,
        type: opts.type,
        qty: opts.qty,
        condition: opts.condition ?? null,
      })
      .select("id")
      .single();
    if (error) throw error;
    stockId = data.id;
  }

  await logStockMovement({
    ready_stock_id: stockId,
    style_id: opts.styleId,
    size: opts.size,
    type: "add",
    stock_type: opts.type,
    qty_change: opts.qty,
    source: opts.source,
    notes: opts.notes ?? null,
    created_by: opts.userId,
    actor_name: opts.actorName ?? null,
  });
}

/** Adjust qty to an absolute value with reason. */
export async function adjustStock(opts: {
  rowId: string;
  styleId: string | null;
  size: string | null;
  stockType: StockType;
  oldQty: number;
  newQty: number;
  reason: string;
  userId: string;
  actorName?: string;
}) {
  const delta = opts.newQty - opts.oldQty;
  const { error } = await supabase
    .from("ready_stock")
    .update({ qty: opts.newQty, updated_at: new Date().toISOString() })
    .eq("id", opts.rowId);
  if (error) throw error;
  await logStockMovement({
    ready_stock_id: opts.rowId,
    style_id: opts.styleId,
    size: opts.size,
    type: "adjust",
    stock_type: opts.stockType,
    qty_change: delta,
    reason: opts.reason,
    created_by: opts.userId,
    actor_name: opts.actorName ?? null,
  });
}

export const RETURN_REASONS = [
  { v: "customer_return", l: "Customer Return" },
  { v: "order_cancelled", l: "Order Cancelled" },
  { v: "defective", l: "Defective from Production" },
  { v: "excess_stock", l: "Excess Stock" },
];

export const RETURN_REASON_LABEL: Record<string, string> = Object.fromEntries(
  RETURN_REASONS.map((r) => [r.v, r.l])
);
