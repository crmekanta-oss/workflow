export type OrderPriority = "urgent" | "high" | "normal";

export const PRIORITY_LABELS: Record<OrderPriority, string> = {
  urgent: "Urgent",
  high: "High",
  normal: "Normal",
};

export const PRIORITY_ORDER: OrderPriority[] = ["urgent", "high", "normal"];

export const PRIORITY_RANK: Record<OrderPriority, number> = {
  urgent: 0,
  high: 1,
  normal: 2,
};

/** Tailwind classes for the priority pill background/text. */
export function priorityClasses(p: OrderPriority): string {
  switch (p) {
    case "urgent":
      return "bg-destructive/15 text-destructive border border-destructive/30";
    case "high":
      return "bg-warning/20 text-warning-foreground border border-warning/40";
    default:
      return "bg-muted text-muted-foreground border border-border";
  }
}

export function priorityEmoji(p: OrderPriority): string {
  return p === "urgent" ? "🔥" : p === "high" ? "⚡" : "•";
}
