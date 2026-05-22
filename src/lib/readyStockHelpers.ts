import { supabase } from "@/integrations/supabase/client";
import { ADULT_SIZES, KIDS_SIZES, isKidsCategory } from "./sizes";

export type StockUnitType = "semi_stitch" | "full_stitch";
export type StockUnitStatus =
  | "available"
  | "reserved"
  | "used"
  | "pending_inspection"
  | "written_off";

export interface ReadyStockUnit {
  id: string;
  unique_code: string;
  style_id: string | null;
  style_name: string | null;
  sku: string | null;
  size: string;
  stock_type: StockUnitType;
  series: number;
  condition: string;
  status: StockUnitStatus;
  source: string | null;
  order_id: string | null;
  order_number: string | null;
  notes: string | null;
  added_by: string | null;
  added_at: string;
  used_at: string | null;
  used_by: string | null;
  written_off_reason: string | null;
}

export const STATUS_LABEL: Record<StockUnitStatus, string> = {
  available: "Available",
  reserved: "Reserved",
  used: "Used",
  pending_inspection: "Pending Inspection",
  written_off: "Written Off",
};

export const STATUS_TONE: Record<StockUnitStatus, string> = {
  available: "bg-emerald-100 text-emerald-800 border-emerald-200",
  reserved: "bg-amber-100 text-amber-800 border-amber-200",
  used: "bg-slate-200 text-slate-700 border-slate-300",
  pending_inspection: "bg-blue-100 text-blue-800 border-blue-200",
  written_off: "bg-red-100 text-red-800 border-red-200",
};

export const TYPE_SHORT: Record<StockUnitType, string> = {
  semi_stitch: "SS",
  full_stitch: "FS",
};

export function buildUniqueCode(sku: string, size: string, type: StockUnitType, series: number) {
  return `EK/${sku}/${size}-${TYPE_SHORT[type]}/${String(series).padStart(3, "0")}`;
}

/** QR image URL via qr-server.com (no dependency). */
export function qrUrl(data: string, size = 180) {
  return `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&data=${encodeURIComponent(data)}&margin=0`;
}

/** Returns next series start; reserves _count slots client-side. */
export async function nextSeries(
  styleId: string,
  size: string,
  stockType: StockUnitType,
): Promise<number> {
  const { data, error } = await supabase.rpc("next_ready_stock_series", {
    _style_id: styleId,
    _size: size,
    _stock_type: stockType,
    _count: 1,
  });
  if (error) throw error;
  return Number(data) || 1;
}

/* ============================================================
 * Size fulfilment rules — Semi-Stitch only
 * Adults: S→{XS,S,M}, L→{L,XL,XXL}
 * Kids Pavada Sattai: down up to 2 sizes
 * Kids Frock: down 2, up 1
 * ============================================================ */
const ADULT_SS_RULES: Record<string, string[]> = {
  S: ["XS", "S", "M"],
  L: ["L", "XL", "XXL"],
};

export function compatibleOrderSizes(
  unitSize: string,
  stockType: StockUnitType,
  category: string | null | undefined,
  kidsSubType?: string | null,
): string[] {
  if (stockType === "full_stitch") return [unitSize];
  if (!isKidsCategory(category)) {
    return ADULT_SS_RULES[unitSize.toUpperCase()] ?? [unitSize];
  }
  // Kids
  const idx = KIDS_SIZES.indexOf(unitSize);
  if (idx === -1) return [unitSize];
  const sub = (kidsSubType ?? "").toLowerCase();
  let down = 0;
  let up = 0;
  if (sub.includes("frock")) {
    down = 2;
    up = 1;
  } else {
    // Pavada Sattai or default
    down = 2;
    up = 0;
  }
  const out: string[] = [];
  for (let i = Math.max(0, idx - up); i <= Math.min(KIDS_SIZES.length - 1, idx + down); i++) {
    out.push(KIDS_SIZES[i]);
  }
  return out;
}

/** Returns true if a unit of `unitSize` can fulfil an order of `orderSize`. */
export function canFulfil(
  unitSize: string,
  orderSize: string,
  stockType: StockUnitType,
  category: string | null | undefined,
  kidsSubType?: string | null,
): boolean {
  return compatibleOrderSizes(unitSize, stockType, category, kidsSubType)
    .map((s) => s.toUpperCase())
    .includes(orderSize.toUpperCase());
}

export async function logAction(
  unit: Pick<ReadyStockUnit, "unique_code" | "id">,
  action: string,
  extras: { order_number?: string | null; order_id?: string | null; notes?: string | null } = {},
) {
  const { data: u } = await supabase.auth.getUser();
  await supabase.from("ready_stock_log").insert({
    unique_code: unit.unique_code,
    inventory_id: unit.id,
    action,
    order_number: extras.order_number ?? null,
    order_id: extras.order_id ?? null,
    performed_by: u.user?.email ?? null,
    performed_by_id: u.user?.id ?? null,
    notes: extras.notes ?? null,
  });
}

export { ADULT_SIZES, KIDS_SIZES };
