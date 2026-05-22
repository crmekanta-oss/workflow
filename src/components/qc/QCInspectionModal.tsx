import { useEffect, useState } from "react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Loader2, Check, X, Minus, Wrench, AlertOctagon } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";

const DEFAULT_CHECKLIST = [
  "Stitching — No loose threads",
  "Seams — All seams aligned and secure",
  "Zipper/Button — Opens and closes properly",
  "Measurements — Matches size chart",
  "Fabric — No stains, tears, or defects",
  "Lining — Properly attached, no puckering",
  "Finishing — Ironing marks, raw edges checked",
  "Label — Brand label attached correctly",
];

type Mark = "pass" | "fail" | "skip" | null;

interface Props {
  order: {
    id: string;
    order_no: string;
    product_name: string;
    size: string | null;
    style_id: string | null;
    sub_category_id?: string | null;
    qc_attempts: number;
  };
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}

interface MeasurementRef {
  body_part: string;
  value_cm: number | null;
  tolerance_cm: number | null;
}

export function QCInspectionModal({ order, open, onClose, onDone }: Props) {
  const { user, workerName } = useAuth();
  const [items, setItems] = useState<{ text: string }[]>([]);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const [measurements, setMeasurements] = useState<MeasurementRef[]>([]);
  const [subCategoryName, setSubCategoryName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [failNotes, setFailNotes] = useState("");
  const [showAlterationForm, setShowAlterationForm] = useState(false);

  useEffect(() => {
    if (!open) return;
    void loadChecklist();
    void loadMeasurements();
    setShowAlterationForm(false);
    setFailNotes("");
  }, [open, order.id]);

  async function loadChecklist() {
    let list: { text: string }[] = [];
    let subName: string | null = null;

    // 1. Sub-category checklist takes precedence when assigned to the order.
    if (order.sub_category_id) {
      const { data } = await supabase
        .from("sub_categories" as any)
        .select("name, qc_checklist")
        .eq("id", order.sub_category_id)
        .maybeSingle();
      const items = Array.isArray((data as any)?.qc_checklist)
        ? (data as any).qc_checklist
        : [];
      subName = (data as any)?.name ?? null;
      list = items
        .filter((x: unknown): x is string => typeof x === "string" && x.trim().length > 0)
        .map((t: string) => ({ text: t }));
    }
    setSubCategoryName(subName);

    // 2. Fallback: style's per-style checklist.
    if (!list.length && order.style_id) {
      const { data } = await supabase
        .from("style_qc_checklist")
        .select("item_text, sort_order")
        .eq("style_id", order.style_id)
        .order("sort_order", { ascending: true });
      if (data?.length) list = data.map((r) => ({ text: r.item_text }));
    }

    // 3. Final fallback: hard-coded defaults.
    if (!list.length) list = DEFAULT_CHECKLIST.map((t) => ({ text: t }));
    setItems(list);
    setMarks(list.map(() => null));
    setNotes(list.map(() => ""));
  }

  async function loadMeasurements() {
    if (!order.style_id || !order.size) {
      setMeasurements([]);
      return;
    }
    const { data } = await supabase
      .from("style_measurements")
      .select("body_part, value_cm, tolerance_cm, sort_order")
      .eq("style_id", order.style_id)
      .eq("size", order.size)
      .order("sort_order");
    setMeasurements(
      ((data ?? []) as any[]).map((r) => ({
        body_part: r.body_part,
        value_cm: r.value_cm == null ? null : Number(r.value_cm),
        tolerance_cm: r.tolerance_cm == null ? null : Number(r.tolerance_cm),
      }))
    );
  }

  const allMarked = marks.length > 0 && marks.every((m) => m !== null);
  const anyFail = marks.some((m) => m === "fail");
  const allPass = allMarked && marks.every((m) => m === "pass");

  function setMark(i: number, m: Mark) {
    setMarks((prev) => prev.map((x, idx) => (idx === i ? m : x)));
  }

  function buildResponses() {
    return items.map((it, i) => ({
      item: it.text,
      result: marks[i],
      notes: notes[i] || undefined,
    }));
  }

  async function submitPass() {
    if (!user) return;
    setBusy(true);
    const attempt = (order.qc_attempts ?? 0) + 1;
    await supabase.from("qc_results").insert({
      order_id: order.id,
      inspected_by: user.id,
      worker_id: null,
      checklist_responses: buildResponses() as any,
      result: "pass",
      attempt_number: attempt,
    });
    await supabase.from("orders").update({
      current_status: "finishing_packing",
      qc_attempts: attempt,
    }).eq("id", order.id);
    await supabase.from("communication_log").insert({
      order_id: order.id,
      event_type: "qc_pass",
      message: `QC Passed by ${workerName ?? user.email} — moved to Finishing.`,
      actor_name: workerName ?? user.email ?? "QC",
      created_by: user.id,
    });
    toast.success("QC Passed — Moved to Finishing");
    setBusy(false);
    onDone();
    onClose();
  }

  async function submitCorrectable() {
    if (!user) return;
    if (!failNotes.trim()) {
      toast.error("Please describe what needs fixing");
      return;
    }
    setBusy(true);
    const attempt = (order.qc_attempts ?? 0) + 1;
    const altRound = attempt; // alteration round count = qc attempts so far

    await supabase.from("qc_results").insert({
      order_id: order.id,
      inspected_by: user.id,
      checklist_responses: buildResponses() as any,
      result: "correctable_fail",
      notes: failNotes.trim(),
      attempt_number: attempt,
    });
    await supabase.from("orders").update({
      current_status: "alteration",
      qc_attempts: attempt,
      alteration_attempts: altRound,
    }).eq("id", order.id);
    await supabase.from("communication_log").insert({
      order_id: order.id,
      event_type: "qc_correctable_fail",
      message: `QC Failed (Correctable) — sent to Alteration. Issue: ${failNotes.trim()}`,
      actor_name: workerName ?? user.email ?? "QC",
      created_by: user.id,
    });

    // Auto-flag if 3+ alteration rounds
    if (altRound >= 3) {
      const { data: admins } = await supabase
        .from("user_roles").select("user_id").eq("role", "admin");
      if (admins?.length) {
        await supabase.from("notifications").insert(
          admins.map((a) => ({
            user_id: a.user_id,
            type: "qc_repeat_failure",
            message: `${order.order_no} has failed QC ${altRound} times. Please review.`,
            order_id: order.id,
          }))
        );
      }
    }

    toast.success("Sent to Alteration");
    setBusy(false);
    onDone();
    onClose();
  }

  async function submitNonCorrectable() {
    if (!user) return;
    setBusy(true);
    const attempt = (order.qc_attempts ?? 0) + 1;
    await supabase.from("qc_results").insert({
      order_id: order.id,
      inspected_by: user.id,
      checklist_responses: buildResponses() as any,
      result: "non_correctable_fail",
      notes: failNotes.trim() || null,
      attempt_number: attempt,
    });
    await supabase.from("orders").update({
      current_status: "order_pasted",
      qc_attempts: attempt,
    }).eq("id", order.id);
    await supabase.from("communication_log").insert({
      order_id: order.id,
      event_type: "qc_non_correctable_fail",
      message: `QC Failed (Non-Correctable) by ${workerName ?? user.email}. Order reset to Order Pasted.`,
      actor_name: workerName ?? user.email ?? "QC",
      created_by: user.id,
    });

    const { data: admins } = await supabase
      .from("user_roles").select("user_id").eq("role", "admin");
    if (admins?.length) {
      await supabase.from("notifications").insert(
        admins.map((a) => ({
          user_id: a.user_id,
          type: "qc_non_correctable",
          message: `${order.order_no} marked non-correctable. Reset to Order Pasted.`,
          order_id: order.id,
        }))
      );
    }

    toast.success("Order reset to Order Pasted");
    setBusy(false);
    setConfirmReset(false);
    onDone();
    onClose();
  }

  return (
    <>
      <Dialog open={open} onOpenChange={(v) => !v && !busy && onClose()}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base">
              QC Inspection — <span className="font-mono text-primary">{order.order_no}</span>
            </DialogTitle>
            <p className="text-sm text-muted-foreground">
              {order.product_name} · Size {order.size ?? "—"}
              {order.qc_attempts > 0 && (
                <span className="ml-2 text-warning-foreground">· Attempt #{order.qc_attempts + 1}</span>
              )}
            </p>
            {subCategoryName && (
              <p className="text-xs mt-1">
                <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 text-primary border border-primary/20 px-2 py-0.5">
                  Sub-Category: <strong>{subCategoryName}</strong>
                </span>
              </p>
            )}
          </DialogHeader>

          {/* Section 0 — Measurement reference */}
          {measurements.length > 0 && (
            <div className="space-y-2">
              <h3 className="font-semibold text-sm uppercase tracking-wide text-muted-foreground">
                Measurement Chart — Size {order.size}
              </h3>
              <div className="rounded-md border bg-muted/30 overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-muted-foreground">
                      <th className="text-left p-2">Body Part</th>
                      <th className="text-left p-2">Target</th>
                      <th className="text-left p-2">Acceptable Range</th>
                    </tr>
                  </thead>
                  <tbody>
                    {measurements.map((m, i) => {
                      const v = m.value_cm;
                      const t = m.tolerance_cm ?? 1;
                      return (
                        <tr key={i} className="border-t">
                          <td className="p-2 font-medium">{m.body_part}</td>
                          <td className="p-2">{v != null ? `${v} cm` : "—"}</td>
                          <td className="p-2 text-muted-foreground">
                            {v != null ? `${(v - t).toFixed(1)} – ${(v + t).toFixed(1)} cm` : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Section 1 — Checklist */}
          <div className="space-y-2">
            <h3 className="font-semibold text-sm uppercase tracking-wide text-muted-foreground">
              Checklist
            </h3>
            {items.map((it, i) => (
              <div key={i} className="border rounded-md p-3 bg-card">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm flex-1 font-medium">{it.text}</p>
                  <div className="flex gap-1 shrink-0">
                    <MarkBtn active={marks[i] === "pass"} tone="success" onClick={() => setMark(i, "pass")}>
                      <Check className="h-4 w-4" /> Pass
                    </MarkBtn>
                    <MarkBtn active={marks[i] === "fail"} tone="destructive" onClick={() => setMark(i, "fail")}>
                      <X className="h-4 w-4" /> Fail
                    </MarkBtn>
                    <MarkBtn active={marks[i] === "skip"} tone="muted" onClick={() => setMark(i, "skip")}>
                      <Minus className="h-4 w-4" /> Skip
                    </MarkBtn>
                  </div>
                </div>
                {marks[i] === "fail" && (
                  <Textarea
                    className="mt-2 text-xs"
                    placeholder="Note (optional)…"
                    value={notes[i]}
                    onChange={(e) =>
                      setNotes((p) => p.map((x, idx) => (idx === i ? e.target.value : x)))
                    }
                  />
                )}
              </div>
            ))}
          </div>

          {/* Section 2 — Outcome */}
          {allMarked && (
            <div className="border-t pt-4 space-y-3">
              <h3 className="font-semibold text-sm uppercase tracking-wide text-muted-foreground">
                Final QC Outcome
              </h3>
              {allPass && (
                <Button
                  className="w-full bg-success text-success-foreground hover:bg-success/90"
                  onClick={submitPass}
                  disabled={busy}
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                  ✅ QC Passed — Move to Finishing
                </Button>
              )}
              {anyFail && !showAlterationForm && (
                <div className="grid sm:grid-cols-2 gap-2">
                  <Button
                    variant="outline"
                    className="border-warning text-warning-foreground hover:bg-warning/10"
                    onClick={() => setShowAlterationForm(true)}
                  >
                    <Wrench className="h-4 w-4" />
                    🔧 Correctable — Send to Alteration
                  </Button>
                  <Button
                    variant="destructive"
                    onClick={() => setConfirmReset(true)}
                  >
                    <AlertOctagon className="h-4 w-4" />
                    🔴 Non-Correctable — Re-paste
                  </Button>
                </div>
              )}
              {showAlterationForm && (
                <div className="border rounded-md p-3 bg-warning/5">
                  <label className="text-xs font-semibold mb-1 block">
                    What needs fixing? *
                  </label>
                  <Textarea
                    rows={3}
                    value={failNotes}
                    onChange={(e) => setFailNotes(e.target.value)}
                    placeholder="e.g. Re-stitch left shoulder seam, tighten zipper…"
                  />
                  <div className="flex gap-2 mt-2">
                    <Button variant="ghost" size="sm" onClick={() => setShowAlterationForm(false)}>
                      Cancel
                    </Button>
                    <Button
                      size="sm"
                      className="bg-warning text-warning-foreground hover:bg-warning/90"
                      onClick={submitCorrectable}
                      disabled={busy}
                    >
                      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wrench className="h-4 w-4" />}
                      Send to Alteration
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmReset} onOpenChange={setConfirmReset}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reset order to Status 1?</AlertDialogTitle>
            <AlertDialogDescription>
              This will reset <span className="font-mono">{order.order_no}</span> to{" "}
              <strong>Order Pasted</strong> and restart the full production flow. Previous logs
              will be retained for audit. Are you sure?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={submitNonCorrectable}
              disabled={busy}
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Yes, reset order
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function MarkBtn({
  active, tone, onClick, children,
}: {
  active: boolean;
  tone: "success" | "destructive" | "muted";
  onClick: () => void;
  children: React.ReactNode;
}) {
  const base = "inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium border transition-colors";
  const map = {
    success: active
      ? "bg-success text-success-foreground border-success"
      : "border-input hover:bg-success/10 hover:border-success/40",
    destructive: active
      ? "bg-destructive text-destructive-foreground border-destructive"
      : "border-input hover:bg-destructive/10 hover:border-destructive/40",
    muted: active
      ? "bg-muted-foreground text-background border-muted-foreground"
      : "border-input hover:bg-muted",
  };
  return (
    <button type="button" onClick={onClick} className={cn(base, map[tone])}>
      {children}
    </button>
  );
}
