export type AppRole =
  | "super_admin"
  | "admin"
  | "order_noting"
  | "fabric_cutting"
  | "production_manager"
  | "pattern_cutter"
  | "tailor"
  | "qc"
  | "finishing_packing"
  | "ready_stock_manager"
  | "finishing"
  | "dispatch"
  | "warehouse"
  | "view_only";

export const ROLE_LABELS: Record<AppRole, string> = {
  super_admin: "Super Admin",
  admin: "Admin",
  order_noting: "Order Noting",
  fabric_cutting: "Fabric Cutting",
  production_manager: "Production Manager",
  pattern_cutter: "Pattern Cutter",
  tailor: "Tailor",
  qc: "QC",
  finishing_packing: "Finishing & Packing",
  ready_stock_manager: "Ready Stock Manager",
  finishing: "Finishing",
  dispatch: "Dispatch",
  warehouse: "Warehouse",
  view_only: "View Only",
};

export const ALL_ROLES: AppRole[] = Object.keys(ROLE_LABELS) as AppRole[];

/** Roles assignable from Team Management UI (super_admin excluded) */
export const ASSIGNABLE_ROLES: AppRole[] = [
  "admin",
  "production_manager",
  "tailor",
  "qc",
  "finishing",
  "dispatch",
  "warehouse",
  "view_only",
];

/** Which sidebar nav keys each role can see */
export const ROLE_NAV_ACCESS: Record<AppRole, string[]> = {
  super_admin: ["dashboard", "orders", "execution_review", "production", "qc", "finishing", "shipping", "ready_stock", "reports", "settings"],
  admin: ["dashboard", "orders", "execution_review", "production", "qc", "finishing", "shipping", "ready_stock", "reports", "settings"],
  order_noting: ["dashboard", "orders"],
  fabric_cutting: ["dashboard", "production"],
  production_manager: ["dashboard", "orders", "execution_review", "production", "qc", "finishing", "shipping", "reports"],
  pattern_cutter: ["dashboard", "production"],
  tailor: ["dashboard", "qc"],
  qc: ["dashboard", "qc"],
  finishing_packing: ["dashboard", "production", "finishing"],
  ready_stock_manager: ["dashboard", "ready_stock", "reports"],
  finishing: ["dashboard", "production", "finishing"],
  dispatch: ["dashboard", "shipping", "reports"],
  warehouse: ["dashboard", "ready_stock", "shipping"],
  view_only: ["dashboard"],
};
