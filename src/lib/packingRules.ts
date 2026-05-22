import { supabase } from "@/integrations/supabase/client";
import type { OrderStatus } from "./orderStatus";

export type PackingType = "single" | "multi" | "vendor_batch";

export interface FinishedOrderRef {
  id: string;
  order_no: string;
  original_order_no: string | null;
  current_status: OrderStatus;
  vendors?: { prefix: string } | null;
}

/** Determine packing rule for an order — runs per row. */
export function packingTypeFor(
  order: { vendors?: { prefix: string } | null },
  siblingCount: number
): PackingType {
  const isEK = (order.vendors?.prefix ?? "").toUpperCase() === "EK";
  if (!isEK) return "vendor_batch";
  return siblingCount > 1 ? "multi" : "single";
}

/**
 * Called when an order finishes the Finishing stage. Applies packing rules:
 *  - EK single → packed_ready
 *  - EK multi  → if all siblings finished → all → packed_ready, else this → finishing_done_awaiting_siblings
 *  - Vendor    → pending_vendor_shipment
 */
export async function applyPackingTransition(orderId: string): Promise<{
  finalStatus: OrderStatus;
  affected: string[]; // order ids changed
  message: string;
}> {
  const { data: order } = await supabase
    .from("orders")
    .select("id, order_no, original_order_no, vendors(prefix)")
    .eq("id", orderId)
    .maybeSingle();
  if (!order) return { finalStatus: "packed_ready", affected: [], message: "" };

  const prefix = ((order as any).vendors?.prefix ?? "").toUpperCase();
  const isEK = prefix === "EK";

  // Vendor batch
  if (!isEK) {
    await supabase.from("orders")
      .update({ current_status: "pending_vendor_shipment" })
      .eq("id", orderId);
    return {
      finalStatus: "pending_vendor_shipment",
      affected: [orderId],
      message: `Vendor order — added to Pending Vendor Shipment queue.`,
    };
  }

  // EK — find siblings
  const orig = order.original_order_no;
  if (!orig) {
    // treat as single
    await supabase.from("orders")
      .update({ current_status: "packed_ready" })
      .eq("id", orderId);
    return {
      finalStatus: "packed_ready",
      affected: [orderId],
      message: `Single-product order — auto-moved to Packed & Ready.`,
    };
  }

  const { data: siblings } = await supabase
    .from("orders")
    .select("id, order_no, current_status")
    .eq("original_order_no", orig);

  const sibs = siblings ?? [];
  if (sibs.length <= 1) {
    await supabase.from("orders")
      .update({ current_status: "packed_ready" })
      .eq("id", orderId);
    return {
      finalStatus: "packed_ready",
      affected: [orderId],
      message: `Single-product order — auto-moved to Packed & Ready.`,
    };
  }

  // Multi-product — check sibling statuses
  // Stages considered "past finishing" for sibling check
  const pastFinishing: OrderStatus[] = [
    "finishing_done_awaiting_siblings",
    "packed_ready",
    "dispatched",
    "delivered",
  ];

  // Update this one to awaiting first
  await supabase.from("orders")
    .update({ current_status: "finishing_done_awaiting_siblings" })
    .eq("id", orderId);

  // Reload with updated row included
  const updated = sibs.map((s) =>
    s.id === orderId
      ? { ...s, current_status: "finishing_done_awaiting_siblings" as OrderStatus }
      : s
  );

  const allDone = updated.every((s) => pastFinishing.includes(s.current_status as OrderStatus));

  if (!allDone) {
    const doneCount = updated.filter((s) =>
      pastFinishing.includes(s.current_status as OrderStatus)
    ).length;
    return {
      finalStatus: "finishing_done_awaiting_siblings",
      affected: [orderId],
      message: `${doneCount} of ${updated.length} items finished. Awaiting siblings.`,
    };
  }

  // All siblings finished — promote all to packed_ready
  const ids = updated.map((s) => s.id);
  await supabase.from("orders")
    .update({ current_status: "packed_ready" })
    .in("id", ids);

  return {
    finalStatus: "packed_ready",
    affected: ids,
    message: `All items for order ${orig} completed. Moved to Packed & Ready.`,
  };
}
