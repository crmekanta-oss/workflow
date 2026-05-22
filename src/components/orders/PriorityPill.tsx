import {
  PRIORITY_LABELS,
  priorityClasses,
  priorityEmoji,
  type OrderPriority,
} from "@/lib/priority";

export function PriorityPill({
  priority,
  size = "sm",
  showLabel = true,
}: {
  priority: OrderPriority | null | undefined;
  size?: "sm" | "md";
  showLabel?: boolean;
}) {
  const p: OrderPriority = priority ?? "normal";
  // Hide chip entirely for "normal" to reduce visual noise unless explicitly shown
  if (p === "normal" && !showLabel) return null;
  const sz = size === "md" ? "text-xs px-2 py-0.5" : "text-[10px] px-1.5 py-0.5";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full font-medium ${sz} ${priorityClasses(p)}`}
      title={`Priority: ${PRIORITY_LABELS[p]}`}
    >
      <span>{priorityEmoji(p)}</span>
      {showLabel && <span>{PRIORITY_LABELS[p]}</span>}
    </span>
  );
}
