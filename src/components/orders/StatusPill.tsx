import { STATUS_LABELS, STATUS_COLOR, type OrderStatus } from "@/lib/orderStatus";

interface Props {
  status: OrderStatus;
  className?: string;
  size?: "sm" | "md";
}

/** Coloured status pill with dot indicator. On Hold pulses. */
export function StatusPill({ status, className = "", size = "sm" }: Props) {
  const c = STATUS_COLOR[status] ?? { bg: "bg-muted", text: "text-muted-foreground", dot: "bg-muted", pulse: false };
  const pad = size === "md" ? "px-2.5 py-1 text-xs" : "px-2 py-0.5 text-[11px]";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full font-medium leading-none ${pad} ${c.bg} ${c.text} ${className}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${c.dot} ${c.pulse ? "animate-pulse" : ""}`}
      />
      {STATUS_LABELS[status]}
    </span>
  );
}
