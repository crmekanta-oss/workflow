import { supabase } from "@/integrations/supabase/client";

/**
 * Permanently delete one or more orders and ALL related records.
 * Cascades manually because there are no FK constraints in the DB.
 */
export async function deleteOrdersCascade(orderIds: string[]): Promise<void> {
  if (!orderIds.length) return;

  // Wipe dependent rows first to avoid orphans.
  await Promise.all([
    supabase.from("production_log").delete().in("order_id", orderIds),
    supabase.from("communication_log").delete().in("order_id", orderIds),
    supabase.from("holds").delete().in("order_id", orderIds),
    supabase.from("qc_results").delete().in("order_id", orderIds),
    supabase.from("notifications").delete().in("order_id", orderIds),
    supabase.from("returns_log").delete().in("order_id", orderIds),
    supabase.from("stock_movements").delete().in("order_id", orderIds),
  ]);

  const { error } = await supabase.from("orders").delete().in("id", orderIds);
  if (error) throw error;
}
