import type { AppRole } from "./roles";

export type OrderStatus =
  | "pending_review"
  | "order_pasted"
  | "fabric_issued"
  | "cutting"
  | "pattern"
  | "stitching"
  | "product_received"
  | "qc"
  | "alteration"
  | "finishing_packing"
  | "finishing_done_awaiting_siblings"
  | "pending_vendor_shipment"
  | "packed_ready"
  | "dispatched"
  | "delivered"
  | "on_hold"
  | "cancelled";

/** 10 production stages aligned to spec:
 *  1 Order Pasted  2 Fabric Cutting  3 Production Given  4 Pattern Cutting
 *  5 Stitching     6 Product Received 7 QC               8 Finishing
 *  9 Packed & Ready 10 Shipped
 */
export const STATUS_LABELS: Record<OrderStatus, string> = {
  pending_review: "Pending Review",
  order_pasted: "Order Pasted",
  fabric_issued: "Fabric Cutting",
  cutting: "Production Given",
  pattern: "Pattern Cutting",
  stitching: "Stitching",
  product_received: "Product Received",
  qc: "QC",
  alteration: "Alteration",
  finishing_packing: "Finishing",
  finishing_done_awaiting_siblings: "Awaiting Siblings",
  pending_vendor_shipment: "Pending Vendor Shipment",
  packed_ready: "Packed & Ready",
  dispatched: "Shipped",
  delivered: "Delivered",
  on_hold: "On Hold",
  cancelled: "Cancelled",
};

export const STATUS_ORDER: OrderStatus[] = [
  "order_pasted",
  "fabric_issued",
  "cutting",
  "pattern",
  "stitching",
  "product_received",
  "qc",
  "finishing_packing",
  "packed_ready",
  "dispatched",
];

/** Stages that use QR scan + clock-in/out */
export const CLOCK_IN_STAGES: OrderStatus[] = [
  "fabric_issued", // Fabric Cutting
  "pattern", // Pattern Cutting
  "stitching", // Stitching
  "alteration", // Alteration tailor flow
  "finishing_packing", // Finishing
];

/** Manual-update stages (no QR) */
export const MANUAL_STAGES: OrderStatus[] = [
  "cutting", // Production Given
  "product_received",
  "packed_ready",
  "dispatched",
];

/** Which role is responsible for clocking through each stage. */
export const STAGE_ROLE: Partial<Record<OrderStatus, AppRole[]>> = {
  fabric_issued: ["fabric_cutting"],
  pattern: ["pattern_cutter"],
  stitching: ["tailor"],
  qc: ["qc"],
  alteration: ["tailor"],
  finishing_packing: ["finishing_packing"],
  cutting: ["production_manager"],
  product_received: ["production_manager"],
  packed_ready: ["finishing_packing", "production_manager"],
  dispatched: ["production_manager"],
};

export function nextStatus(s: OrderStatus): OrderStatus | null {
  const i = STATUS_ORDER.indexOf(s);
  if (i < 0 || i >= STATUS_ORDER.length - 1) return null;
  return STATUS_ORDER[i + 1];
}

export type ExecutionMode =
  | "chennai_mto"
  | "semi_stitch_ready_stock"
  | "fully_stitched_ready_stock"
  | "outsource_unit"
  | "buy_sell_partner";

export const EXECUTION_LABELS: Record<ExecutionMode, string> = {
  chennai_mto: "Chennai (MTO)",
  semi_stitch_ready_stock: "Semi-Stitch Ready Stock",
  fully_stitched_ready_stock: "Fully Stitched Ready Stock",
  outsource_unit: "Outsource Unit",
  buy_sell_partner: "Buy-Sell Partner",
};

export type PodType = "TN" | "IND" | "INTL_UPS" | "INTL_ARAMEX" | "UNRESOLVED";

export const POD_LABELS: Record<PodType, string> = {
  TN: "TN",
  IND: "IND",
  INTL_UPS: "INTL · UPS",
  INTL_ARAMEX: "INTL · Aramex",
  UNRESOLVED: "Unresolved",
};

/** Per-status colour spec (bg 15% opacity, full-opacity text + dot). */
export const STATUS_COLOR: Record<OrderStatus, { bg: string; text: string; dot: string; pulse?: boolean }> = {
  pending_review:                  { bg: "bg-[#a855f7]/15", text: "text-[#a855f7]",            dot: "bg-[#a855f7]" },
  order_pasted:                    { bg: "bg-[#3b82f6]/15", text: "text-[#3b82f6]",            dot: "bg-[#3b82f6]" },
  fabric_issued:                   { bg: "bg-[#06b6d4]/15", text: "text-[#06b6d4]",            dot: "bg-[#06b6d4]" },
  cutting:                         { bg: "bg-[#6366f1]/15", text: "text-[#6366f1]",            dot: "bg-[#6366f1]" },
  pattern:                         { bg: "bg-[#8b5cf6]/15", text: "text-[#8b5cf6]",            dot: "bg-[#8b5cf6]" },
  stitching:                       { bg: "bg-[#f59e0b]/15", text: "text-[#f59e0b]",            dot: "bg-[#f59e0b]" },
  product_received:                { bg: "bg-[#f97316]/15", text: "text-[#f97316]",            dot: "bg-[#f97316]" },
  qc:                              { bg: "bg-[#eab308]/20", text: "text-[#854d0e] dark:text-[#eab308]", dot: "bg-[#eab308]" },
  alteration:                      { bg: "bg-[#ef4444]/15", text: "text-[#ef4444]",            dot: "bg-[#ef4444]" },
  finishing_packing:               { bg: "bg-[#14b8a6]/15", text: "text-[#14b8a6]",            dot: "bg-[#14b8a6]" },
  finishing_done_awaiting_siblings:{ bg: "bg-[#14b8a6]/10", text: "text-[#0f766e]",            dot: "bg-[#14b8a6]" },
  pending_vendor_shipment:         { bg: "bg-[#0ea5e9]/15", text: "text-[#0ea5e9]",            dot: "bg-[#0ea5e9]" },
  packed_ready:                    { bg: "bg-[#22c55e]/15", text: "text-[#16a34a]",            dot: "bg-[#22c55e]" },
  dispatched:                      { bg: "bg-[#6b7280]/15", text: "text-[#6b7280]",            dot: "bg-[#6b7280]" },
  delivered:                       { bg: "bg-[#22c55e]/20", text: "text-[#16a34a]",            dot: "bg-[#22c55e]" },
  on_hold:                         { bg: "bg-[#dc2626]/15", text: "text-[#dc2626]",            dot: "bg-[#dc2626]", pulse: true },
  cancelled:                       { bg: "bg-[#6b7280]/15", text: "text-[#6b7280]",            dot: "bg-[#6b7280]" },
};

export function statusBadgeClass(s: OrderStatus): string {
  const c = STATUS_COLOR[s];
  return `${c.bg} ${c.text}`;
}

/** Renders a status pill class string + dot helpers. Use with renderStatusPill JSX helper. */
export function statusDotClass(s: OrderStatus): string {
  const c = STATUS_COLOR[s];
  return `${c.dot} ${c.pulse ? "animate-pulse" : ""}`;
}

export function isStatusPulsing(s: OrderStatus): boolean {
  return !!STATUS_COLOR[s]?.pulse;
}

/** Brand color per vendor prefix (EK blue, TM green, SHB orange, NYK pink). */
export function vendorBadgeClass(prefix: string | undefined | null): string {
  switch ((prefix || "").toUpperCase()) {
    case "EK":
      return "bg-blue-100 text-blue-700 border-blue-200";
    case "TM":
      return "bg-emerald-100 text-emerald-700 border-emerald-200";
    case "SHB":
      return "bg-orange-100 text-orange-700 border-orange-200";
    case "NYK":
      return "bg-pink-100 text-pink-700 border-pink-200";
    default:
      return "bg-muted text-muted-foreground border-border";
  }
}

/** Returns days remaining (negative if breached). */
export function slaDays(deadline: string | null | undefined): number | null {
  if (!deadline) return null;
  const dl = new Date(deadline + "T23:59:59");
  const now = new Date();
  return Math.ceil((dl.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
}

export function slaTone(days: number | null) {
  if (days === null) return { className: "bg-muted text-muted-foreground", label: "—", emoji: "" };
  if (days < 0)
    return {
      className: "bg-destructive/15 text-destructive",
      label: `${Math.abs(days)}d over`,
      emoji: "🔴",
    };
  if (days <= 2)
    return {
      className: "bg-warning/25 text-warning-foreground",
      label: `${days}d left`,
      emoji: "🟡",
    };
  return { className: "bg-success/15 text-success", label: `${days}d left`, emoji: "🟢" };
}

/** Days the order has been sitting in its current status. */
export function daysInStatus(statusChangedAt: string | null | undefined): number {
  if (!statusChangedAt) return 0;
  const t = new Date(statusChangedAt).getTime();
  return Math.floor((Date.now() - t) / (1000 * 60 * 60 * 24));
}

export function dwellTone(days: number) {
  if (days > 4) return "text-destructive";
  if (days > 2) return "text-warning-foreground bg-warning/20 px-1.5 rounded";
  return "text-muted-foreground";
}
