import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Loader2, Send, AlertTriangle, Check, Pause, ArrowRight, Printer, Truck, RotateCcw, Pencil } from "lucide-react";
import { PriorityPill } from "./PriorityPill";
import { EditOrderDialog } from "./EditOrderDialog";
import type { OrderPriority } from "@/lib/priority";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import {
  STATUS_LABELS,
  EXECUTION_LABELS,
  POD_LABELS,
  STATUS_ORDER,
  vendorBadgeClass,
  slaDays,
  slaTone,
  daysInStatus,
  dwellTone,
  nextStatus,
  CLOCK_IN_STAGES,
  type OrderStatus,
} from "@/lib/orderStatus";
import { StatusPill } from "./StatusPill";
import { QRLabel, printLabels } from "./QRLabel";
import { RaiseHoldDialog, ResolveHoldDialog } from "./HoldDialogs";
import { ShipDialog } from "./ShipDialog";
import { CompleteAlterationDialog } from "@/components/qc/CompleteAlterationDialog";
import { ORDER_COLS_BASE } from "@/lib/orderColumns";
import { ReadyStockBanner } from "@/components/readystock/ReadyStockBanner";

interface OrderDetail {
  id: string;
  order_no: string;
  original_order_no: string | null;
  suffix: string | null;
  product_name: string;
  size: string | null;
  customisation: string | null;
  execution: string | null;
  customer_name: string | null;
  customer_address: string | null;
  pod: string | null;
  sla_deadline: string | null;
  current_status: OrderStatus;
  qr_code: string | null;
  order_date: string | null;
  imported_at: string;
  notes: string | null;
  hold_active: boolean;
  status_changed_at: string;
  worker_assigned: string | null;
  tracking_number: string | null;
  carrier: string | null;
  shipped_date: string | null;
  priority: OrderPriority | null;
  style_id: string | null;
  vendors?: { name: string; prefix: string; sla_days: number } | null;
}

interface CommEntry {
  id: string;
  message: string | null;
  event_type: string | null;
  actor_name: string | null;
  created_at: string;
}

interface ProdLog {
  id: string;
  stage: string | null;
  status: string | null;
  worker_id: string | null;
  started_at: string | null;
  completed_at: string | null;
  duration_minutes: number | null;
}

interface ActiveHold {
  id: string;
  reason: string | null;
  notes: string | null;
  raised_at: string;
}

export function OrderDrawer({
  orderId,
  onClose,
  onChanged,
}: {
  orderId: string | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { user, workerName, isAdmin, roles } = useAuth();
  const isPM = isAdmin || roles.includes("production_manager");
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [log, setLog] = useState<CommEntry[]>([]);
  const [prodLog, setProdLog] = useState<ProdLog[]>([]);
  const [activeHold, setActiveHold] = useState<ActiveHold | null>(null);
  const [workersById, setWorkersById] = useState<Record<string, string>>({});
  const [styleCategory, setStyleCategory] = useState<string | null>(null);
  const [readyStockCode, setReadyStockCode] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [remark, setRemark] = useState("");
  const [posting, setPosting] = useState(false);
  const [holdOpen, setHoldOpen] = useState(false);
  const [resolveOpen, setResolveOpen] = useState(false);
  const [shipOpen, setShipOpen] = useState(false);
  const [completeAltOpen, setCompleteAltOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const canEdit = isAdmin || roles.includes("production_manager") || roles.includes("order_noting");

  useEffect(() => {
    if (!orderId) {
      setOrder(null);
      setLog([]);
      setProdLog([]);
      setActiveHold(null);
      return;
    }
    void load(orderId);
  }, [orderId]);

  async function load(id: string) {
    setLoading(true);
    const [oRes, lRes, pRes, hRes, wRes, piiRes] = await Promise.all([
      supabase.from("orders").select(`${ORDER_COLS_BASE}, vendors(name, prefix, sla_days)`).eq("id", id).maybeSingle(),
      supabase
        .from("communication_log").select("*").eq("order_id", id)
        .order("created_at", { ascending: false }),
      supabase
        .from("production_log").select("*").eq("order_id", id)
        .order("started_at", { ascending: true }),
      supabase
        .from("holds").select("id, reason, notes, raised_at")
        .eq("order_id", id).is("resolved_at", null).maybeSingle(),
      supabase.from("workers").select("id, name"),
      supabase.rpc("get_order_pii", { _order_id: id }),
    ]);
    if (oRes.error) toast.error(oRes.error.message);
    const pii = (piiRes.data?.[0] ?? {}) as { customer_name?: string; customer_address?: string; tracking_number?: string };
    const merged = oRes.data
      ? {
          ...(oRes.data as any),
          customer_name: pii.customer_name ?? null,
          customer_address: pii.customer_address ?? null,
          tracking_number: pii.tracking_number ?? null,
        }
      : null;
    setOrder(merged as unknown as OrderDetail);
    setLog((lRes.data ?? []) as CommEntry[]);
    setProdLog((pRes.data ?? []) as ProdLog[]);
    setActiveHold((hRes.data as ActiveHold) ?? null);
    setWorkersById(Object.fromEntries((wRes.data ?? []).map((w) => [w.id, w.name])));

    const styleId = (oRes.data as any)?.style_id ?? null;
    const status = (oRes.data as any)?.current_status ?? null;
    if (styleId) {
      const [sCat, rs] = await Promise.all([
        supabase.from("styles").select("category").eq("id", styleId).maybeSingle(),
        supabase
          .from("ready_stock_inventory")
          .select("id, unique_code, status")
          .eq("order_id", id)
          .in("status", ["reserved", "used"])
          .order("reserved_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);
      setStyleCategory((sCat.data as any)?.category ?? null);
      const rsRow = rs.data as any;
      setReadyStockCode(rsRow?.unique_code ?? null);

      // Auto-mark used when order is dispatched/delivered
      if (rsRow && rsRow.status === "reserved" && (status === "dispatched" || status === "delivered")) {
        const { data: u } = await supabase.auth.getUser();
        await supabase
          .from("ready_stock_inventory")
          .update({ status: "used", used_at: new Date().toISOString(), used_by: u.user?.email ?? null })
          .eq("id", rsRow.id);
        await supabase.from("ready_stock_log").insert({
          unique_code: rsRow.unique_code,
          inventory_id: rsRow.id,
          action: "used",
          order_id: id,
          performed_by: u.user?.email ?? null,
          performed_by_id: u.user?.id ?? null,
        });
      }
    } else {
      setStyleCategory(null);
      setReadyStockCode(null);
    }
    setLoading(false);
  }

  async function addRemark() {
    if (!orderId || !remark.trim() || !user) return;
    setPosting(true);
    const { error } = await supabase.from("communication_log").insert([
      {
        order_id: orderId,
        message: remark.trim(),
        event_type: "remark",
        actor_name: workerName ?? user.email ?? "User",
        created_by: user.id,
      },
    ]);
    setPosting(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setRemark("");
    void load(orderId);
  }

  async function moveNext() {
    if (!order || !user) return;
    const ns = nextStatus(order.current_status);
    if (!ns) return;
    if (ns === "dispatched") {
      setShipOpen(true);
      return;
    }
    const { error } = await supabase
      .from("orders").update({ current_status: ns }).eq("id", order.id);
    if (error) return toast.error(error.message);
    await supabase.from("communication_log").insert({
      order_id: order.id,
      event_type: "status_change",
      message: `Status → ${STATUS_LABELS[ns]} (manual)`,
      actor_name: workerName ?? user.email ?? "User",
      created_by: user.id,
    });
    toast.success(`Moved to ${STATUS_LABELS[ns]}`);
    void load(order.id);
    onChanged();
  }

  async function resetToStart() {
    if (!order || !user) return;
    if (!confirm("Reset this order back to Status 1 (Order Pasted)?")) return;
    const { error } = await supabase
      .from("orders").update({ current_status: "order_pasted" }).eq("id", order.id);
    if (error) return toast.error(error.message);
    await supabase.from("communication_log").insert({
      order_id: order.id,
      event_type: "reset",
      message: "Reset to Order Pasted (QC non-correctable fail)",
      actor_name: workerName ?? user.email ?? "User",
      created_by: user.id,
    });
    toast.success("Order reset");
    void load(order.id);
    onChanged();
  }

  const days = slaDays(order?.sla_deadline);
  const tone = slaTone(days);
  const reachedIdx = order ? STATUS_ORDER.indexOf(order.current_status) : -1;

  // Build per-status timeline meta from prodLog
  const stageMeta = useMemo(() => {
    const map: Record<string, { worker?: string; completedAt?: string }> = {};
    for (const pl of prodLog) {
      if (pl.stage && pl.completed_at) {
        map[pl.stage] = {
          worker: pl.worker_id ? workersById[pl.worker_id] : undefined,
          completedAt: pl.completed_at,
        };
      }
    }
    return map;
  }, [prodLog, workersById]);

  const ns = order ? nextStatus(order.current_status) : null;
  const canAdvance = isPM && ns && !order?.hold_active;

  return (
    <Sheet open={!!orderId} onOpenChange={(v) => !v && onClose()}>
      <SheetContent className="w-full sm:max-w-xl overflow-y-auto p-0">
        {loading || !order ? (
          <div className="flex justify-center py-20">
            <Loader2 className="animate-spin text-muted-foreground" />
          </div>
        ) : (
          <>
            <SheetHeader className="p-6 pb-3 border-b">
              <SheetTitle className="flex items-center gap-2 font-mono text-lg">
                {order.order_no}
                {order.vendors?.prefix && (
                  <span className={`status-pill border ${vendorBadgeClass(order.vendors.prefix)}`}>
                    {order.vendors.prefix}
                  </span>
                )}
              </SheetTitle>
              <SheetDescription>{order.product_name}</SheetDescription>

              <div className="flex flex-wrap gap-1.5 pt-2">
                <StatusPill status={order.current_status} size="md" />
                <PriorityPill priority={order.priority} size="md" />
                <span className={`status-pill ${tone.className}`}>
                  {tone.emoji} SLA · {tone.label}
                </span>
                {order.hold_active && (
                  <span className="status-pill bg-[#dc2626]/15 text-[#dc2626] animate-pulse inline-flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#dc2626]" /> ON HOLD
                  </span>
                )}
                {order.customisation && (
                  <span className="status-pill bg-warning/25 text-warning-foreground">
                    <AlertTriangle className="h-3 w-3" /> Custom
                  </span>
                )}
              </div>
            </SheetHeader>

            <Tabs defaultValue="overview" className="px-6 pb-6 pt-3">
              <TabsList className="w-full grid grid-cols-3">
                <TabsTrigger value="overview">Overview</TabsTrigger>
                <TabsTrigger value="activity">Activity</TabsTrigger>
                <TabsTrigger value="qr">QR Label</TabsTrigger>
              </TabsList>

              {/* OVERVIEW */}
              <TabsContent value="overview" className="space-y-5 mt-4">
                {order.style_id && (
                  <ReadyStockBanner
                    orderId={order.id}
                    orderNo={order.order_no}
                    productName={order.product_name}
                    styleId={order.style_id}
                    size={order.size}
                    category={styleCategory}
                    assignedCode={readyStockCode}
                    onChanged={() => orderId && load(orderId)}
                  />
                )}
                <Section title="Order Info">
                  <Info label="Vendor" value={order.vendors?.name} />
                  <Info label="Original Order #" value={order.original_order_no} />
                  <Info label="Suffix" value={order.suffix} />
                  <Info label="Size" value={order.size} />
                  <Info
                    label="Execution"
                    value={order.execution ? EXECUTION_LABELS[order.execution as keyof typeof EXECUTION_LABELS] : null}
                  />
                  <Info label="POD" value={order.pod ? POD_LABELS[order.pod as keyof typeof POD_LABELS] : null} />
                  <Info label="Order Date" value={order.order_date} />
                  <Info label="SLA Deadline" value={order.sla_deadline} />
                  <Info label="Pasted On" value={order.imported_at ? new Date(order.imported_at).toISOString().slice(0, 10) : null} />
                  <Info label="Customer" value={order.customer_name} />
                  <Info label="Address" value={order.customer_address} />
                  <Info label="Assigned Worker" value={order.worker_assigned ? workersById[order.worker_assigned] : null} />
                  <Info label="Days in stage" value={`${daysInStatus(order.status_changed_at)}d`} />
                  {order.tracking_number && (
                    <>
                      <Info label="Tracking #" value={order.tracking_number} mono />
                      <Info label="Carrier" value={order.carrier} />
                      <Info label="Shipped" value={order.shipped_date} />
                      <TrackingLink carrier={order.carrier} trackingNo={order.tracking_number} />
                    </>
                  )}
                  {order.customisation && (
                    <div className="col-span-2">
                      <div className="text-xs text-muted-foreground">Customisation</div>
                      <div className="text-sm bg-warning/10 p-2 rounded mt-1 whitespace-pre-wrap">
                        {order.customisation}
                      </div>
                    </div>
                  )}
                </Section>

                <Section title="Production Timeline">
                  <div className="col-span-2 space-y-1.5">
                    {STATUS_ORDER.map((s, idx) => {
                      const reached = idx < reachedIdx;
                      const current = idx === reachedIdx;
                      const meta = stageMeta[s];
                      return (
                        <div key={s} className="flex items-start gap-3">
                          <div
                            className={`mt-0.5 w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-semibold border shrink-0 ${
                              reached
                                ? "bg-success text-success-foreground border-success"
                                : current
                                ? "bg-warning text-warning-foreground border-warning"
                                : "bg-card text-muted-foreground"
                            }`}
                          >
                            {reached ? <Check className="h-3 w-3" /> : idx + 1}
                          </div>
                          <div className="flex-1 leading-tight">
                            <div className="text-sm flex items-center gap-2">
                              <span className={current ? "font-semibold" : reached ? "" : "text-muted-foreground"}>
                                {STATUS_LABELS[s]}
                              </span>
                              {current && order.hold_active && (
                                <span className="status-pill bg-destructive/15 text-destructive">on hold</span>
                              )}
                            </div>
                            {meta?.completedAt && (
                              <div className="text-[11px] text-muted-foreground">
                                {new Date(meta.completedAt).toLocaleString()}
                                {meta.worker ? ` · ${meta.worker}` : ""}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </Section>

                <Section title="Actions">
                  <div className="col-span-2 flex flex-wrap gap-2">
                    {order.current_status === "alteration" && !order.hold_active && (
                      <Button size="sm" onClick={() => setCompleteAltOpen(true)}>
                        <Check className="h-4 w-4" /> Complete Alteration → Send to QC
                      </Button>
                    )}
                    {canAdvance && order.current_status !== "alteration" && (
                      <Button size="sm" onClick={moveNext}>
                        <ArrowRight className="h-4 w-4" />
                        {ns === "dispatched" ? "Mark Shipped…" : `Move to ${STATUS_LABELS[ns!]}`}
                      </Button>
                    )}
                    {!order.hold_active &&
                      order.current_status !== "dispatched" &&
                      order.current_status !== "delivered" &&
                      order.current_status !== "cancelled" && (
                        <Button size="sm" variant="outline" onClick={() => setHoldOpen(true)}>
                          <Pause className="h-4 w-4" /> Raise Hold
                        </Button>
                      )}
                    {order.hold_active && activeHold && isPM && (
                      <Button size="sm" variant="outline" onClick={() => setResolveOpen(true)}>
                        Resolve Hold
                      </Button>
                    )}
                    <Button size="sm" variant="outline" onClick={() => printLabels([order])}>
                      <Printer className="h-4 w-4" /> Print QR
                    </Button>
                    {canEdit && (
                      <Button size="sm" variant="outline" onClick={() => setEditOpen(true)}>
                        <Pencil className="h-4 w-4" /> Edit Order
                      </Button>
                    )}
                    {isPM && order.current_status === "packed_ready" && (
                      <Button size="sm" variant="outline" onClick={() => setShipOpen(true)}>
                        <Truck className="h-4 w-4" /> Ship
                      </Button>
                    )}
                    {isAdmin && (
                      <Button size="sm" variant="ghost" onClick={resetToStart}>
                        <RotateCcw className="h-4 w-4" /> Reset to Status 1
                      </Button>
                    )}
                  </div>
                  {CLOCK_IN_STAGES.includes(order.current_status) && !order.hold_active && (
                    <p className="col-span-2 text-xs text-muted-foreground">
                      💡 Workers should scan the QR label to clock in for this stage.
                    </p>
                  )}
                </Section>
              </TabsContent>

              {/* ACTIVITY */}
              <TabsContent value="activity" className="space-y-4 mt-4">
                <div className="space-y-2 max-h-[55vh] overflow-y-auto">
                  {log.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No events yet.</p>
                  ) : (
                    log.map((e) => (
                      <div key={e.id} className="text-sm border-l-2 border-border pl-3 py-1.5">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-medium text-xs uppercase tracking-wide text-primary">
                            {prettyEvent(e.event_type)}
                          </span>
                          <span className="text-[11px] text-muted-foreground">
                            {new Date(e.created_at).toLocaleString()}
                          </span>
                        </div>
                        {e.message && <div className="mt-0.5 whitespace-pre-wrap">{e.message}</div>}
                        {e.actor_name && <div className="text-xs text-muted-foreground">— {e.actor_name}</div>}
                      </div>
                    ))
                  )}
                </div>
                <div className="space-y-2 border-t pt-3">
                  <Textarea
                    rows={3}
                    value={remark}
                    onChange={(e) => setRemark(e.target.value)}
                    placeholder="Add a remark…"
                  />
                  <div className="flex justify-end">
                    <Button size="sm" onClick={addRemark} disabled={!remark.trim() || posting}>
                      {posting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                      Post Remark
                    </Button>
                  </div>
                </div>
              </TabsContent>

              {/* QR LABEL */}
              <TabsContent value="qr" className="mt-4">
                <div className="flex flex-col items-center gap-4">
                  <div className="w-64">
                    <QRLabel order={order} size={180} />
                  </div>
                  <Button onClick={() => printLabels([order])}>
                    <Printer className="h-4 w-4" /> Print Label
                  </Button>
                </div>
              </TabsContent>
            </Tabs>
          </>
        )}
      </SheetContent>

      {orderId && order && (
        <>
          <RaiseHoldDialog
            orderId={order.id}
            orderNo={order.order_no}
            open={holdOpen}
            onClose={() => setHoldOpen(false)}
            onDone={() => {
              void load(order.id);
              onChanged();
            }}
          />
          {activeHold && (
            <ResolveHoldDialog
              orderId={order.id}
              holdId={activeHold.id}
              orderNo={order.order_no}
              open={resolveOpen}
              onClose={() => setResolveOpen(false)}
              onDone={() => {
                void load(order.id);
                onChanged();
              }}
            />
          )}
          <ShipDialog
            orderId={order.id}
            orderNo={order.order_no}
            pod={order.pod}
            slaDeadline={order.sla_deadline}
            open={shipOpen}
            onClose={() => setShipOpen(false)}
            onDone={() => {
              void load(order.id);
              onChanged();
            }}
          />
          <CompleteAlterationDialog
            open={completeAltOpen}
            onClose={() => setCompleteAltOpen(false)}
            onDone={() => {
              void load(order.id);
              onChanged();
            }}
            order={{
              id: order.id,
              order_no: order.order_no,
              product_name: order.product_name,
              size: order.size,
              alteration_attempts: (order as unknown as { alteration_attempts?: number }).alteration_attempts ?? 0,
            }}
          />
          <EditOrderDialog
            open={editOpen}
            onClose={() => setEditOpen(false)}
            onSaved={() => {
              void load(order.id);
              onChanged();
            }}
            order={{
              id: order.id,
              order_no: order.order_no,
              product_name: order.product_name,
              size: order.size,
              customer_name: order.customer_name,
              customer_address: order.customer_address,
              customisation: order.customisation,
              notes: order.notes,
              sla_deadline: order.sla_deadline,
              priority: order.priority,
              style_id: (order as any).style_id ?? null,
              sub_category_id: (order as any).sub_category_id ?? null,
              tailor_price:
                (order as any).tailor_price == null
                  ? null
                  : Number((order as any).tailor_price),
            }}
          />
        </>
      )}
    </Sheet>
  );
}

function prettyEvent(t: string | null): string {
  if (!t) return "event";
  return t.replace(/_/g, " ");
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="text-sm font-semibold mb-2">{title}</h3>
      <div className="grid grid-cols-2 gap-x-4 gap-y-2 bg-muted/30 rounded-lg p-3">{children}</div>
    </div>
  );
}

function Info({ label, value, mono }: { label: string; value?: string | null; mono?: boolean }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-sm break-words ${mono ? "font-mono text-xs" : ""}`}>
        {value || <span className="text-muted-foreground">—</span>}
      </div>
    </div>
  );
}

function TrackingLink({
  carrier,
  trackingNo,
}: {
  carrier: string | null;
  trackingNo: string | null;
}) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    if (!carrier || !trackingNo) return;
    void (async () => {
      const { data } = await supabase
        .from("shipping_carriers")
        .select("tracking_url_template")
        .ilike("name", carrier)
        .maybeSingle();
      const tpl = data?.tracking_url_template;
      if (!cancelled && tpl) {
        setUrl(tpl.replace(/\{tracking_no\}/g, encodeURIComponent(trackingNo)));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [carrier, trackingNo]);
  if (!url) return null;
  return (
    <div className="col-span-2">
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
      >
        <Truck className="h-3 w-3" />
        Track shipment ↗
      </a>
    </div>
  );
}
