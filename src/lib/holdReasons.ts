import type { AppRole } from "./roles";

export const HOLD_REASONS = [
  "Customisation details pending from customer",
  "Fabric issue",
  "Lining issue",
  "Colour mismatch",
  "Production delay",
  "QC pending clarification",
  "Other",
] as const;

export type HoldReason = (typeof HOLD_REASONS)[number];

/** Default responsible roles per reason (notified + can resolve). */
export function defaultResponsibleRoles(reason: HoldReason): AppRole[] {
  switch (reason) {
    case "Customisation details pending from customer":
      return ["order_noting", "admin"];
    case "Fabric issue":
    case "Lining issue":
    case "Colour mismatch":
      return ["fabric_cutting", "production_manager", "admin"];
    case "Production delay":
      return ["production_manager", "admin"];
    case "QC pending clarification":
      return ["qc", "admin"];
    default:
      return ["admin"];
  }
}
