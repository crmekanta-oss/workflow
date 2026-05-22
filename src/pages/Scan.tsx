import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Loader2, Play, Square, AlertCircle, Lock, Pause } from "lucide-react";
import { toast } from "sonner";
import {
  STATUS_LABELS, CLOCK_IN_STAGES, STAGE_ROLE,
  vendorBadgeClass, slaTone, slaDays, nextStatus,
  type OrderStatus,
} from "@/lib/orderStatus";
import { applyPackingTransition } from "@/lib/packingRules";
import { CompleteAlterationDialog } from "@/components/qc/CompleteAlterationDialog";
import type { AppRole } from "@/lib/roles";

interface ScanOrder {
  id: string;
  order_no: string;
  product_name: string;
  size: string | null;
  customisation: string | null;
  current_status: OrderStatus;
  hold_active: boolean;
  sla_deadline: string | null;
  vendors?: { name: string; prefix: string } | null;
}

export default function Scan() {
  const { orderNo } = useParams<{ orderNo: string }>();
  const navigate = useNavigate();
  const { user, loading: authLoading, roles, workerName } = useAuth();
  const [order, setOrder] = useState<ScanOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeLogId, setActiveLogId] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState<Date | null>(null);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [activeHold, setActiveHold] = useState<{ reason: string | null } | null>(null);
  const [workerId, setWorkerId] = useState<string | null>(null);
  const [altDialogOpen, setAltDialogOpen] = useState(false);
  const [alterationAttempts, setAlterationAttempts] = useState(0);

  // Live timer
  useEffect(() => {
    if (!activeLogId) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [activeLogId]);

  // Redirect to login if not authed
  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      navigate(`/auth?next=${encodeURIComponent(`/scan/${orderNo}`)}`, { replace: true });
    }
  }, [authLoading, user, navigate, orderNo]);

  useEffect(() => {
    if (!user || !orderNo) return;
    void load();
  }, [user, orderNo]);

  async function load() {
    setLoading(true);
    // Find worker id for current user
    const { data: w } = await supabase.from("workers").select("id").eq("user_id", user!.id).maybeSingle();
    const myWorkerId = w?.id ?? null;
    setWorkerId(myWorkerId);

    const { data: o, error } = await supabase
      .from("orders")
      .select("id, order_no, product_name, size, customisation, current_status, hold_active, sla_deadline, alteration_attempts, vendors(name, prefix)")
      .eq("order_no", orderNo!)
      .maybeSingle();

    if (error || !o) {
      toast.error("Order not found");
      setOrder(null);
      setLoading(false);
      return;
    }
    setOrder(o as unknown as ScanOrder);
    setAlterationAttempts((o as { alteration_attempts?: number }).alteration_attempts ?? 0);

    // Check active hold
    const { data: h } = await supabase
      .from("holds").select("reason").eq("order_id", o.id).is("resolved_at", null).maybeSingle();
    setActiveHold((h as { reason: string | null }) ?? null);

    // Check existing open clock-in for this order
    if (myWorkerId) {
      const { data: pl } = await supabase
        .from("production_log")
        .select("id, started_at, worker_id")
        .eq("order_id", o.id)
        .is("completed_at", null)
        .order("started_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (pl && pl.worker_id === myWorkerId) {
        setActiveLogId(pl.id);
        setStartedAt(new Date(pl.started_at!));
      } else {
        setActiveLogId(null);
        setStartedAt(null);
      }
    }

    setLoading(false);
  }

  async function clockIn() {
    if (!order || !workerId || !user) return;
    setBusy(true);
    const { data, error } = await supabase
      .from("production_log")
      .insert({
        order_id: order.id,
        stage: order.current_status,
        worker_id: workerId,
        started_at: new Date().toISOString(),
      })
      .select("id, started_at").single();
    if (error) {
      toast.error(error.message);
      setBusy(false);
      return;
    }
    setActiveLogId(data.id);
    setStartedAt(new Date(data.started_at!));
    await supabase.from("communication_log").insert({
      order_id: order.id,
      event_type: "clock_in",
      message: `${workerName ?? "Worker"} clocked in for ${STATUS_LABELS[order.current_status]}`,
      actor_name: workerName ?? user.email ?? "Worker",
      created_by: user.id,
    });
    setBusy(false);
    toast.success("Clocked in");
  }

  async function clockOut() {
    if (!order || !activeLogId || !startedAt || !user) return;

    // For Alteration, require completion notes via dialog before finalising.
    if (order.current_status === "alteration") {
      setAltDialogOpen(true);
      return;
    }

    setBusy(true);
    const completedAt = new Date();
    const minutes = Math.max(1, Math.round((completedAt.getTime() - startedAt.getTime()) / 60000));

    const stage = order.current_status;
    let advanceTo: OrderStatus | null;
    if (stage === "finishing_packing") {
      advanceTo = null; // handled by packing rules
    } else {
      advanceTo = nextStatus(stage);
    }

    const { error } = await supabase
      .from("production_log")
      .update({
        completed_at: completedAt.toISOString(),
        duration_minutes: minutes,
        status: "completed",
      })
      .eq("id", activeLogId);
    if (error) { toast.error(error.message); setBusy(false); return; }

    await supabase.from("orders").update({ worker_assigned: workerId }).eq("id", order.id);

    if (advanceTo) {
      await supabase.from("orders")
        .update({ current_status: advanceTo })
        .eq("id", order.id);
    }

    if (stage === "finishing_packing") {
      await applyPackingTransition(order.id);
    }

    await supabase.from("communication_log").insert({
      order_id: order.id,
      event_type: "clock_out",
      message: `${workerName ?? "Worker"} completed ${STATUS_LABELS[order.current_status]} at ${completedAt.toLocaleTimeString()}. Duration: ${minutes} min`,
      actor_name: workerName ?? user.email ?? "Worker",
      created_by: user.id,
    });

    setBusy(false);
    setActiveLogId(null);
    setStartedAt(null);
    toast.success(`Clocked out · ${minutes} min`);
    void load();
  }

  /** Called after CompleteAlterationDialog finishes — close the open production_log entry. */
  async function finaliseAlterationLog() {
    if (!activeLogId || !startedAt) return;
    const completedAt = new Date();
    const minutes = Math.max(1, Math.round((completedAt.getTime() - startedAt.getTime()) / 60000));
    await supabase
      .from("production_log")
      .update({
        completed_at: completedAt.toISOString(),
        duration_minutes: minutes,
        status: "completed",
      })
      .eq("id", activeLogId);
    if (workerId && order) {
      await supabase.from("orders").update({ worker_assigned: workerId }).eq("id", order.id);
    }
    setActiveLogId(null);
    setStartedAt(null);
    void load();
  }

  if (authLoading || loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!order) {
    return (
      <ScanShell>
        <Box>
          <AlertCircle className="h-10 w-10 text-destructive mx-auto" />
          <h2 className="text-xl font-semibold mt-2">Order not found</h2>
          <p className="text-sm text-muted-foreground mt-1">QR code: {orderNo}</p>
        </Box>
      </ScanShell>
    );
  }

  const requiredRoles = STAGE_ROLE[order.current_status] ?? [];
  const isAdmin = roles.includes("admin");
  const canClockHere =
    isAdmin || requiredRoles.some((r) => roles.includes(r as AppRole));
  const tone = slaTone(slaDays(order.sla_deadline));

  // Timer string
  const elapsed = startedAt ? now - startedAt.getTime() : 0;
  const hh = Math.floor(elapsed / 3600000).toString().padStart(2, "0");
  const mm = Math.floor((elapsed % 3600000) / 60000).toString().padStart(2, "0");
  const ss = Math.floor((elapsed % 60000) / 1000).toString().padStart(2, "0");

  return (
    <ScanShell>
      <Box>
        {/* Header */}
        <div className="flex items-center justify-center gap-2 mb-1">
          <span className="font-mono font-bold text-2xl text-primary">{order.order_no}</span>
          {order.vendors?.prefix && (
            <span className={`status-pill border ${vendorBadgeClass(order.vendors.prefix)}`}>
              {order.vendors.prefix}
            </span>
          )}
        </div>
        <p className="text-sm text-muted-foreground">{order.product_name} · Size {order.size ?? "—"}</p>
        <div className="text-xs mt-1">
          <span className={`status-pill ${tone.className}`}>{tone.emoji} {tone.label}</span>
        </div>

        <div className="my-5 border-t" />

        {/* Stage */}
        <div className="text-xs uppercase tracking-wide text-muted-foreground">Stage</div>
        <div className="text-lg font-semibold">{STATUS_LABELS[order.current_status]}</div>

        <div className="mt-6">
          {/* State C — On Hold */}
          {order.hold_active ? (
            <StateCard tone="destructive">
              <Pause className="h-8 w-8 mx-auto" />
              <h3 className="font-bold mt-2">🔴 ON HOLD</h3>
              {activeHold?.reason && <p className="text-sm mt-1">Reason: {activeHold.reason}</p>}
              <p className="text-xs mt-2 opacity-80">Clock-in not available until hold is resolved.</p>
            </StateCard>
          ) : !canClockHere ? (
            /* State D — Wrong role */
            <StateCard tone="muted">
              <Lock className="h-8 w-8 mx-auto" />
              <h3 className="font-bold mt-2">Not your stage</h3>
              <p className="text-sm mt-1">
                {STATUS_LABELS[order.current_status]} is for{" "}
                {requiredRoles.map((r) => r.replace(/_/g, " ")).join(" / ")} only.
              </p>
            </StateCard>
          ) : !CLOCK_IN_STAGES.includes(order.current_status) ? (
            <StateCard tone="muted">
              <p className="text-sm">This stage is updated manually by the Production Manager.</p>
            </StateCard>
          ) : activeLogId ? (
            /* State B — Clocked in */
            <div>
              <div className="text-center font-mono text-4xl font-bold tabular-nums">
                ⏱ {hh}:{mm}:{ss}
              </div>
              <p className="text-center text-xs text-muted-foreground mt-1">
                Started {startedAt!.toLocaleTimeString()}
              </p>
              <Button onClick={clockOut} disabled={busy} className="w-full mt-5 h-14 text-base" variant="destructive">
                {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Square className="h-5 w-5" />}
                Clock Out & Done
              </Button>
            </div>
          ) : (
            /* State A — Ready to clock in */
            <Button onClick={clockIn} disabled={busy} className="w-full h-14 text-base">
              {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Play className="h-5 w-5" />}
              Clock In
            </Button>
          )}
        </div>

        {order.customisation && (
          <div className="mt-4 p-3 bg-warning/10 rounded-md text-left">
            <div className="text-xs font-semibold text-warning-foreground mb-1">⚠️ Customisation</div>
            <p className="text-sm whitespace-pre-wrap">{order.customisation}</p>
          </div>
        )}

        <Button variant="ghost" size="sm" className="mt-6" onClick={() => navigate("/")}>
          Back to dashboard
        </Button>
      </Box>

      <CompleteAlterationDialog
        open={altDialogOpen}
        onClose={() => setAltDialogOpen(false)}
        onDone={() => { void finaliseAlterationLog(); }}
        order={{
          id: order.id,
          order_no: order.order_no,
          product_name: order.product_name,
          size: order.size,
          alteration_attempts: alterationAttempts,
        }}
      />
    </ScanShell>
  );
}

function ScanShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <div className="w-full max-w-sm">{children}</div>
    </div>
  );
}

function Box({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-card border rounded-xl shadow-sm p-6 text-center">{children}</div>
  );
}

function StateCard({ tone, children }: { tone: "destructive" | "muted"; children: React.ReactNode }) {
  const cls =
    tone === "destructive"
      ? "bg-destructive/10 text-destructive border-destructive/30"
      : "bg-muted text-foreground border-border";
  return <div className={`border rounded-lg p-4 ${cls}`}>{children}</div>;
}
