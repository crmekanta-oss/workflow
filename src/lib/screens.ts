import type { AppRole } from "./roles";

/** Screen permission keys used by the new access system. */
export type ScreenKey =
  | "dashboard"
  | "orders"
  | "execution"
  | "qc"
  | "ready_stock"
  | "fulfilled_orders"
  | "reports"
  | "settings"
  | "team_management";

export const SCREEN_LABELS: Record<ScreenKey, string> = {
  dashboard: "Dashboard",
  orders: "Orders",
  execution: "Execution / Production Board",
  qc: "QC",
  ready_stock: "Ready Stock",
  fulfilled_orders: "Fulfilled Orders",
  reports: "Reports",
  settings: "Settings",
  team_management: "Team Management",
};

/** Screens shown in the Team Management permission editor (team_management is implicit super-admin only). */
export const ASSIGNABLE_SCREENS: ScreenKey[] = [
  "dashboard",
  "orders",
  "execution",
  "qc",
  "ready_stock",
  "fulfilled_orders",
  "reports",
  "settings",
];

/** Default screen access by role (auto-selected on role change, editable). */
export const DEFAULT_SCREENS_BY_ROLE: Record<string, ScreenKey[]> = {
  super_admin: [...ASSIGNABLE_SCREENS, "team_management"],
  admin: [...ASSIGNABLE_SCREENS],
  production_manager: ["dashboard", "orders", "execution", "reports"],
  tailor: ["execution"],
  qc: ["qc"],
  finishing: ["execution"],
  dispatch: ["fulfilled_orders", "reports"],
  warehouse: ["ready_stock", "fulfilled_orders"],
  view_only: ["dashboard"],
};

/**
 * Map an app route path to the screen key that gates it.
 * Returns null for routes that have no permission gate (auth, scan, set-password, NotFound).
 */
export function routeToScreen(pathname: string): ScreenKey | null {
  if (pathname === "/" || pathname.startsWith("/dashboard")) return "dashboard";
  if (pathname.startsWith("/orders")) return "orders";
  if (pathname.startsWith("/execution-review")) return "execution";
  if (pathname.startsWith("/production")) return "execution";
  if (pathname.startsWith("/finishing")) return "execution";
  if (pathname.startsWith("/qc")) return "qc";
  if (pathname.startsWith("/ready-stock")) return "ready_stock";
  if (pathname.startsWith("/fulfilled-orders")) return "fulfilled_orders";
  if (pathname.startsWith("/shipping")) return "fulfilled_orders";
  if (pathname.startsWith("/reports") || pathname.startsWith("/sla-breach")) return "reports";
  if (pathname.startsWith("/settings/team") || pathname === "/settings/team") return "team_management";
  if (pathname.startsWith("/settings") || pathname.startsWith("/migrate")) return "settings";
  return null;
}

/**
 * Resolve the effective screen permissions for a user.
 * Super admin always has full access (handled at call sites with isSuperAdmin).
 * Otherwise: prefer explicit profile.screen_permissions; fall back to role defaults.
 */
export function effectiveScreens(
  permissions: string[] | null | undefined,
  roles: AppRole[]
): ScreenKey[] {
  if (permissions && permissions.length > 0) {
    return permissions.filter((p): p is ScreenKey => p in SCREEN_LABELS);
  }
  const set = new Set<ScreenKey>();
  for (const r of roles) {
    const defaults = DEFAULT_SCREENS_BY_ROLE[r];
    if (defaults) defaults.forEach((s) => set.add(s));
  }
  return Array.from(set);
}
