import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { ORDER_COLS_BASE } from "@/lib/orderColumns";
import { useAuth } from "@/contexts/AuthContext";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/ComingSoon";
import { StatusPill } from "@/components/orders/StatusPill";
import { Loader2, Package, AlertTriangle, Pause, Truck, CheckCircle2, ListChecks, Clock, Boxes, Upload, Scissors, Factory, ClipboardCheck, Users, Bell, ShieldAlert, ChevronRight } from "lucide-react";
import { ROLE_LABELS } from "@/lib/roles";
import { STATUS_LABELS, slaDays, daysInStatus, type OrderStatus } from "@/lib/orderStatus";

export default function Dashboard() {
  const { workerName, user, roles, isSuperAdmin } = useAuth();
  const primary = isSuperAdmin ? "admin" : roles[0];

  return (
    <div className="p-4 md:p-6 max-w-[1400px] mx-auto">
      <PageHeader
        title={`Welcome${workerName ? `, ${workerName}` : ""}`}
        description={isSuperAdmin ? ROLE_LABELS["super_admin"] : (primary ? ROLE_LABELS[primary] : user?.email ?? "")}
      />
      {primary === "admin" && <AdminDashboard />}
      {primary === "order_noting" && <OrderNotingDashboard />}
      {primary === "fabric_cutting" && <FabricDashboard />}
      {primary === "production_manager" && <PMDashboard />}
      {primary === "tailor" && <TailorDashboard />}
      {primary === "qc" && <QCDashboard />}
      {primary === "finishing_packing" && <FinishingDashboard />}
      {primary === "ready_stock_manager" && <ReadyStockDashboard />}
      {primary === "pattern_cutter" && <PatternCutterDashboard />}
      {!primary && <div className="text-muted-foreground text-sm">No role assigned.</div>}
    </div>
  );
}

/* -------- shared atoms -------- */
function Kpi({ label, value, tone, icon }: { label: string; value: any; tone?: "default" | "danger" | "warning" | "success"; icon?: React.ReactNode }) {
  const toneCls = tone === "danger" ? "text-destructive" : tone === "warning" ? "text-warning-foreground" : tone === "success" ? "text-success" : "";
  return (
    <Card className="p-3 flex items-center gap-3">
      {icon && <div className="w-10 h-10 rounded-md bg-muted flex items-center justify-center">{icon}</div>}
      <div>
        <div className={`text-2xl font-semibold leading-none ${toneCls}`}>{value}</div>
        <div className="text-[11px] uppercase tracking-wide text-muted-foreground mt-1">{label}</div>
      </div>
    </Card>
  );
}

function Section({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <Card className="p-4">
      <div className="flex justify-between items-center mb-2">
        <h3 className="font-semibold text-sm">{title}</h3>
        {action}
      </div>
      {children}
    </Card>
  );
}

function Spinner() { return <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>; }

function OrderRowsTable({ orders, columns }: {
  orders: any[];
  columns: { key: string; label: string; render?: (o: any) => React.ReactNode }[];
}) {
  const navigate = useNavigate();
  if (!orders.length) return <p className="text-xs text-muted-foreground py-2">No items.</p>;
  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>{columns.map((c) => <TableHead key={c.key} className="text-xs py-2">{c.label}</TableHead>)}</TableRow>
        </TableHeader>
        <TableBody>
          {orders.slice(0, 20).map((o) => (
            <TableRow key={o.id} className="cursor-pointer hover:bg-muted/40" onClick={() => navigate("/orders")}>
              {columns.map((c) => (
                <TableCell key={c.key} className="text-xs py-1.5">
                  {c.render ? c.render(o) : (o[c.key] ?? "—")}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/* ------------------- ADMIN ------------------- */
function AdminDashboard() {
  const [data, setData] = useState<any[]>([]);
  const [notifs, setNotifs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => { void load(); }, []);
  async function load() {
    setLoading(true);
    const today = new Date().toISOString().slice(0, 10);
    const [o, n] = await Promise.all([
      supabase.from("orders").select(`${ORDER_COLS_BASE}, vendors(name)`).limit(2000),
      supabase.from("notifications").select(ORDER_COLS_BASE).order("created_at", { ascending: false }).limit(10),
    ]);
    setData(o.data ?? []);
    setNotifs(n.data ?? []);
    setLoading(false);
  }

  const active = data.filter((o) => !["dispatched", "delivered", "cancelled"].includes(o.current_status));
  const breached = active.filter((o) => slaDays(o.sla_deadline) !== null && (slaDays(o.sla_deadline)! < 0));
  const atRisk = active.filter((o) => { const d = slaDays(o.sla_deadline); return d !== null && d >= 0 && d <= 1; });
  const onHold = data.filter((o) => o.hold_active);
  const today = new Date().toISOString().slice(0, 10);
  const shippedToday = data.filter((o) => o.shipped_date === today);

  // status distribution
  const dist = new Map<string, number>();
  for (const o of active) dist.set(o.current_status, (dist.get(o.current_status) ?? 0) + 1);
  const distArr = Array.from(dist.entries()).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...distArr.map((d) => d[1]));

  return (
    <>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <Kpi label="Active Orders" value={active.length} icon={<Package className="h-5 w-5" />} />
        <Kpi label="SLA Breached" value={breached.length} tone="danger" icon={<AlertTriangle className="h-5 w-5 text-destructive" />} />
        <Kpi label="On Hold" value={onHold.length} tone="warning" icon={<Pause className="h-5 w-5 text-warning" />} />
        <Kpi label="Shipped Today" value={shippedToday.length} tone="success" icon={<Truck className="h-5 w-5 text-success" />} />
      </div>
      <div className="flex justify-end mb-2">
        <Button asChild size="sm" variant="outline"><Link to="/sla-breach"><ShieldAlert className="h-4 w-4" /> Open SLA Dashboard</Link></Button>
      </div>
      {loading ? <Spinner /> : (
        <div className="grid md:grid-cols-2 gap-4">
          <Section title={`🔴 SLA Breached Orders (${breached.length})`}>
            <OrderRowsTable orders={breached.sort((a, b) => (slaDays(a.sla_deadline) ?? 0) - (slaDays(b.sla_deadline) ?? 0))} columns={[
              { key: "order_no", label: "Order" },
              { key: "product_name", label: "Product" },
              { key: "vendor", label: "Vendor", render: (o) => o.vendors?.name ?? "—" },
              { key: "sla", label: "Days Over", render: (o) => <span className="text-destructive font-mono">{Math.abs(slaDays(o.sla_deadline) ?? 0)}d</span> },
            ]} />
          </Section>
          <Section title={`🟡 At-Risk Orders (${atRisk.length})`}>
            <OrderRowsTable orders={atRisk} columns={[
              { key: "order_no", label: "Order" },
              { key: "product_name", label: "Product" },
              { key: "sla", label: "SLA", render: (o) => <span className="text-warning-foreground">{slaDays(o.sla_deadline)}d left</span> },
            ]} />
          </Section>
          <Section title="📊 Status Distribution">
            <div className="space-y-1">
              {distArr.map(([s, n]) => (
                <div key={s} className="flex items-center gap-2 text-xs">
                  <span className="w-32 truncate">{STATUS_LABELS[s as OrderStatus] ?? s}</span>
                  <div className="flex-1 bg-muted h-3 rounded"><div className="bg-primary h-3 rounded" style={{ width: `${(n / max) * 100}%` }} /></div>
                  <span className="w-8 text-right font-mono">{n}</span>
                </div>
              ))}
            </div>
          </Section>
          <Section title="🔔 Recent Alerts">
            {notifs.length === 0 ? <p className="text-xs text-muted-foreground">No alerts.</p> : (
              <ul className="space-y-1.5 text-xs">
                {notifs.map((n) => (
                  <li key={n.id} className="flex gap-2"><Bell className="h-3 w-3 text-muted-foreground mt-0.5 shrink-0" /><span className="text-muted-foreground">{new Date(n.created_at).toLocaleDateString()}</span><span>{n.message}</span></li>
                ))}
              </ul>
            )}
          </Section>
          <Section title={`📦 Today's Dispatch (${shippedToday.length})`}>
            <OrderRowsTable orders={shippedToday} columns={[
              { key: "order_no", label: "Order" }, { key: "product_name", label: "Product" },
              { key: "carrier", label: "Carrier" }, { key: "tracking_number", label: "Tracking" },
            ]} />
          </Section>
        </div>
      )}
    </>
  );
}

/* ------------------- ORDER NOTING ------------------- */
function OrderNotingDashboard() {
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => { void load(); }, []);
  async function load() {
    setLoading(true);
    const { data } = await supabase.from("orders").select(`${ORDER_COLS_BASE}, vendors(name)`).order("imported_at", { ascending: false }).limit(500);
    setData(data ?? []); setLoading(false);
  }
  const customerHolds = data.filter((o) => o.hold_active && o.current_status === "on_hold");
  const today = new Date(); today.setDate(today.getDate() - 1);
  const recent = data.filter((o) => new Date(o.imported_at) > today);
  const podUnresolved = data.filter((o) => o.pod === "UNRESOLVED");

  return (
    <>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <Kpi label="Customer Holds" value={customerHolds.length} tone="warning" icon={<Pause className="h-5 w-5" />} />
        <Kpi label="Imported Today" value={recent.length} icon={<Upload className="h-5 w-5" />} />
        <Kpi label="POD Unresolved" value={podUnresolved.length} tone="warning" icon={<AlertTriangle className="h-5 w-5" />} />
        <Kpi label="Total Orders" value={data.length} icon={<Package className="h-5 w-5" />} />
      </div>
      <div className="flex justify-end mb-2">
        <Button asChild><Link to="/orders"><Upload className="h-4 w-4" /> Import Orders</Link></Button>
      </div>
      {loading ? <Spinner /> : (
        <div className="grid md:grid-cols-2 gap-4">
          <Section title="Customer Holds"><OrderRowsTable orders={customerHolds} columns={[{ key: "order_no", label: "Order" }, { key: "product_name", label: "Product" }, { key: "vendor", label: "Vendor", render: (o) => o.vendors?.name }]} /></Section>
          <Section title="POD Unresolved"><OrderRowsTable orders={podUnresolved} columns={[{ key: "order_no", label: "Order" }, { key: "customer_address", label: "Address" }]} /></Section>
          <Section title="Recently Imported (24h)"><OrderRowsTable orders={recent} columns={[{ key: "order_no", label: "Order" }, { key: "product_name", label: "Product" }, { key: "vendor", label: "Vendor", render: (o) => o.vendors?.name }]} /></Section>
        </div>
      )}
    </>
  );
}

/* ------------------- FABRIC ------------------- */
function FabricDashboard() {
  const { user } = useAuth();
  const [data, setData] = useState<any[]>([]);
  const [holds, setHolds] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => { void load(); }, []);
  async function load() {
    setLoading(true);
    const [o, h] = await Promise.all([
      supabase.from("orders").select(`${ORDER_COLS_BASE}, vendors(name)`).eq("current_status", "fabric_issued").order("sla_deadline", { ascending: true }),
      supabase.from("holds").select("*, orders(order_no, product_name)").is("resolved_at", null).eq("raised_by", user?.id ?? "00000000-0000-0000-0000-000000000000"),
    ]);
    setData(o.data ?? []); setHolds(h.data ?? []); setLoading(false);
  }
  const today = new Date().toISOString().slice(0, 10);
  return (
    <>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <Kpi label="Pending Cutting" value={data.length} icon={<Scissors className="h-5 w-5" />} />
        <Kpi label="My Active Holds" value={holds.length} tone="warning" icon={<Pause className="h-5 w-5" />} />
        <Kpi label="Cut Today" value="—" icon={<CheckCircle2 className="h-5 w-5" />} />
        <Kpi label="In Progress" value={data.filter((o) => o.worker_assigned).length} icon={<Clock className="h-5 w-5" />} />
      </div>
      {loading ? <Spinner /> : (
        <div className="grid md:grid-cols-2 gap-4">
          <Section title="Cutting Queue (sorted by SLA)" action={<Button asChild size="sm" variant="outline"><Link to="/production">Open Production</Link></Button>}>
            <OrderRowsTable orders={data} columns={[
              { key: "order_no", label: "Order" }, { key: "product_name", label: "Product" }, { key: "size", label: "Size" },
              { key: "sla", label: "SLA", render: (o) => { const d = slaDays(o.sla_deadline); return <span className={d !== null && d < 0 ? "text-destructive" : d !== null && d <= 1 ? "text-warning-foreground" : ""}>{d !== null ? `${d}d` : "—"}</span>; } },
            ]} />
          </Section>
          <Section title="My Active Holds">
            {holds.length === 0 ? <p className="text-xs text-muted-foreground">No active holds.</p> : (
              <ul className="space-y-1 text-xs">{holds.map((h) => <li key={h.id}>{h.orders?.order_no} — {h.reason}</li>)}</ul>
            )}
          </Section>
        </div>
      )}
    </>
  );
}

/* ------------------- PRODUCTION MANAGER ------------------- */
function PMDashboard() {
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => { void load(); }, []);
  async function load() {
    setLoading(true);
    const { data } = await supabase.from("orders").select(`${ORDER_COLS_BASE}, vendors(name)`).not("current_status", "in", "(dispatched,delivered,cancelled)").limit(2000);
    setData(data ?? []); setLoading(false);
  }
  const pendingProd = data.filter((o) => o.current_status === "fabric_issued");
  const inPattern = data.filter((o) => o.current_status === "pattern");
  const outsourcePending = data.filter((o) => o.current_status === "product_received");
  const overdueSteps = data.filter((o) => daysInStatus(o.status_changed_at) > 2);
  // group pending by style
  const groups = new Map<string, any[]>();
  for (const o of pendingProd) {
    const k = o.product_name ?? "?";
    const a = groups.get(k) ?? [];
    a.push(o); groups.set(k, a);
  }

  return (
    <>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <Kpi label="Pending Production" value={pendingProd.length} icon={<Factory className="h-5 w-5" />} />
        <Kpi label="In Pattern Cutting" value={inPattern.length} icon={<Scissors className="h-5 w-5" />} />
        <Kpi label="Outsource Pending" value={outsourcePending.length} icon={<Package className="h-5 w-5" />} />
        <Kpi label="Overdue Steps" value={overdueSteps.length} tone="danger" icon={<AlertTriangle className="h-5 w-5" />} />
      </div>
      {loading ? <Spinner /> : (
        <div className="grid md:grid-cols-2 gap-4">
          <Section title="Production Queue (grouped by Style)" action={<Button asChild size="sm" variant="outline"><Link to="/production">Open Production</Link></Button>}>
            {groups.size === 0 ? <p className="text-xs text-muted-foreground">Queue empty.</p> : (
              <ul className="space-y-1.5">
                {Array.from(groups.entries()).map(([style, list]) => (
                  <li key={style} className="flex justify-between items-center text-sm py-1 border-b last:border-0">
                    <span className="font-medium">{style}</span>
                    <span className="text-xs text-muted-foreground">{list.length} orders</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <Section title="Overdue Steps (>2 days)">
            <OrderRowsTable orders={overdueSteps} columns={[
              { key: "order_no", label: "Order" }, { key: "product_name", label: "Product" },
              { key: "current_status", label: "Status", render: (o) => <StatusPill status={o.current_status} /> },
              { key: "days", label: "Days", render: (o) => <span className="text-destructive">{daysInStatus(o.status_changed_at)}d</span> },
            ]} />
          </Section>
          <Section title="Outsource & Partner Tracking"><OrderRowsTable orders={outsourcePending} columns={[{ key: "order_no", label: "Order" }, { key: "product_name", label: "Product" }, { key: "vendor", label: "Vendor", render: (o) => o.vendors?.name }]} /></Section>
          <Section title="Pattern Cutting in Progress"><OrderRowsTable orders={inPattern} columns={[{ key: "order_no", label: "Order" }, { key: "product_name", label: "Product" }, { key: "size", label: "Size" }]} /></Section>
        </div>
      )}
    </>
  );
}

/* ------------------- TAILOR ------------------- */
function TailorDashboard() {
  const { user, workerName } = useAuth();
  const [workerId, setWorkerId] = useState<string | null>(null);
  const [data, setData] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => { void load(); }, [user]);
  async function load() {
    if (!user) return;
    setLoading(true);
    const { data: w } = await supabase.from("workers").select("id").eq("user_id", user.id).maybeSingle();
    const wid = w?.id ?? null; setWorkerId(wid);
    const today = new Date().toISOString().slice(0, 10);
    const [orders, logRes] = await Promise.all([
      supabase.from("orders").select(ORDER_COLS_BASE).in("current_status", ["stitching", "alteration"]).or(wid ? `worker_assigned.eq.${wid},worker_assigned.is.null` : "worker_assigned.is.null"),
      wid ? supabase.from("production_log").select(ORDER_COLS_BASE).eq("worker_id", wid).gte("created_at", today + "T00:00:00") : Promise.resolve({ data: [] as any }),
    ]);
    setData(orders.data ?? []); setLogs((logRes as any).data ?? []); setLoading(false);
  }
  const stitching = data.filter((o) => o.current_status === "stitching");
  const alteration = data.filter((o) => o.current_status === "alteration");
  const completedToday = logs.filter((l) => l.completed_at && l.completed_at.slice(0, 10) === new Date().toISOString().slice(0, 10));
  const avgMin = logs.length ? Math.round(logs.reduce((s, l) => s + (l.duration_minutes ?? 0), 0) / logs.length) : 0;

  return (
    <>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <Kpi label="Pending Stitching" value={stitching.length} icon={<ListChecks className="h-5 w-5" />} />
        <Kpi label="Completed Today" value={completedToday.length} tone="success" icon={<CheckCircle2 className="h-5 w-5" />} />
        <Kpi label="In Alteration" value={alteration.length} tone="warning" icon={<AlertTriangle className="h-5 w-5" />} />
        <Kpi label="Avg Time/Piece" value={`${avgMin}m`} icon={<Clock className="h-5 w-5" />} />
      </div>
      {loading ? <Spinner /> : (
        <div className="grid md:grid-cols-2 gap-4">
          <Section title="My Stitching Queue"><OrderRowsTable orders={stitching} columns={[{ key: "order_no", label: "Order" }, { key: "product_name", label: "Product" }, { key: "size", label: "Size" }]} /></Section>
          <Section title="My Alteration Queue"><OrderRowsTable orders={alteration} columns={[{ key: "order_no", label: "Order" }, { key: "product_name", label: "Product" }, { key: "size", label: "Size" }]} /></Section>
          <Section title="Pieces Completed Today">
            {completedToday.length === 0 ? <p className="text-xs text-muted-foreground">None yet.</p> : (
              <ul className="text-xs space-y-1">{completedToday.map((l) => <li key={l.id}>{l.stage} — {new Date(l.completed_at).toLocaleTimeString()} ({l.duration_minutes ?? 0}m)</li>)}</ul>
            )}
          </Section>
        </div>
      )}
    </>
  );
}

/* ------------------- QC ------------------- */
function QCDashboard() {
  const [data, setData] = useState<any[]>([]);
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => { void load(); }, []);
  async function load() {
    setLoading(true);
    const today = new Date().toISOString().slice(0, 10);
    const [o, r] = await Promise.all([
      supabase.from("orders").select(ORDER_COLS_BASE).in("current_status", ["product_received", "qc", "alteration"]),
      supabase.from("qc_results").select(ORDER_COLS_BASE).gte("inspected_at", today + "T00:00:00"),
    ]);
    setData(o.data ?? []); setResults(r.data ?? []); setLoading(false);
  }
  const pendingQc = data.filter((o) => o.current_status === "product_received");
  const altQueue = data.filter((o) => o.current_status === "alteration");
  const passedToday = results.filter((r) => r.result === "pass").length;
  const failedToday = results.filter((r) => r.result !== "pass").length;
  return (
    <>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <Kpi label="Pending QC" value={pendingQc.length} icon={<ClipboardCheck className="h-5 w-5" />} />
        <Kpi label="Passed Today" value={passedToday} tone="success" icon={<CheckCircle2 className="h-5 w-5" />} />
        <Kpi label="Failed Today" value={failedToday} tone="danger" icon={<AlertTriangle className="h-5 w-5" />} />
        <Kpi label="In Alteration" value={altQueue.length} tone="warning" icon={<Scissors className="h-5 w-5" />} />
      </div>
      {loading ? <Spinner /> : (
        <div className="grid md:grid-cols-2 gap-4">
          <Section title="QC Queue" action={<Button asChild size="sm" variant="outline"><Link to="/qc">Open QC</Link></Button>}>
            <OrderRowsTable orders={pendingQc} columns={[{ key: "order_no", label: "Order" }, { key: "product_name", label: "Product" }, { key: "size", label: "Size" }]} />
          </Section>
          <Section title="Alteration Queue"><OrderRowsTable orders={altQueue} columns={[{ key: "order_no", label: "Order" }, { key: "product_name", label: "Product" }, { key: "alteration_attempts", label: "Round" }]} /></Section>
        </div>
      )}
    </>
  );
}

/* ------------------- FINISHING ------------------- */
function FinishingDashboard() {
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => { void load(); }, []);
  async function load() {
    setLoading(true);
    const { data } = await supabase.from("orders").select(`${ORDER_COLS_BASE}, vendors(name)`).in("current_status", ["finishing_packing", "finishing_done_awaiting_siblings", "pending_vendor_shipment", "packed_ready"]);
    setData(data ?? []); setLoading(false);
  }
  const fin = data.filter((o) => o.current_status === "finishing_packing");
  const pack = data.filter((o) => o.current_status === "finishing_done_awaiting_siblings");
  const vendorBatches = data.filter((o) => o.current_status === "pending_vendor_shipment");
  const today = new Date().toISOString().slice(0, 10);
  const packedToday = data.filter((o) => o.current_status === "packed_ready" && o.status_changed_at?.slice(0, 10) === today);

  return (
    <>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <Kpi label="Pending Finishing" value={fin.length} icon={<Scissors className="h-5 w-5" />} />
        <Kpi label="Pending Packing" value={pack.length} icon={<Package className="h-5 w-5" />} />
        <Kpi label="Vendor Batches" value={vendorBatches.length} icon={<Boxes className="h-5 w-5" />} />
        <Kpi label="Packed Today" value={packedToday.length} tone="success" icon={<CheckCircle2 className="h-5 w-5" />} />
      </div>
      {loading ? <Spinner /> : (
        <div className="grid md:grid-cols-2 gap-4">
          <Section title="Finishing Queue" action={<Button asChild size="sm" variant="outline"><Link to="/finishing">Open Finishing</Link></Button>}>
            <OrderRowsTable orders={fin} columns={[{ key: "order_no", label: "Order" }, { key: "product_name", label: "Product" }, { key: "size", label: "Size" }]} />
          </Section>
          <Section title="Packing Queue"><OrderRowsTable orders={pack} columns={[{ key: "order_no", label: "Order" }, { key: "product_name", label: "Product" }]} /></Section>
          <Section title="Pending Vendor Shipments"><OrderRowsTable orders={vendorBatches} columns={[{ key: "order_no", label: "Order" }, { key: "product_name", label: "Product" }, { key: "vendor", label: "Vendor", render: (o) => o.vendors?.name }]} /></Section>
        </div>
      )}
    </>
  );
}

/* ------------------- READY STOCK MGR ------------------- */
function ReadyStockDashboard() {
  const [stock, setStock] = useState<any[]>([]);
  const [returns, setReturns] = useState<any[]>([]);
  const [moves, setMoves] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => { void load(); }, []);
  async function load() {
    setLoading(true);
    const sevenAgo = new Date(); sevenAgo.setDate(sevenAgo.getDate() - 7);
    const [s, r, m] = await Promise.all([
      supabase.from("ready_stock").select("*, styles(name)"),
      supabase.from("returns_log" as any).select("*, styles(name)").order("created_at", { ascending: false }),
      supabase.from("stock_movements" as any).select("*, styles(name)").gte("created_at", sevenAgo.toISOString()).order("created_at", { ascending: false }).limit(20),
    ]);
    setStock(s.data ?? []); setReturns((r.data as any[]) ?? []); setMoves((m.data as any[]) ?? []); setLoading(false);
  }
  const semiTotal = stock.filter((r) => r.type === "semi_stitched").reduce((s, r) => s + r.qty, 0);
  const fullTotal = stock.filter((r) => r.type === "fully_stitched").reduce((s, r) => s + r.qty, 0);
  const pending = returns.filter((r) => r.status === "pending");
  const monthAgo = new Date(); monthAgo.setMonth(monthAgo.getMonth() - 1);
  const writeoffsThisMonth = returns.filter((r) => r.status === "write_off" && new Date(r.inspected_at ?? r.created_at) > monthAgo).length;
  const lowStock = stock.filter((r) => r.qty > 0 && r.qty < (r.min_stock ?? 3));

  return (
    <>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <Kpi label="Semi-Stitched Units" value={semiTotal} icon={<Boxes className="h-5 w-5" />} />
        <Kpi label="Fully Stitched Units" value={fullTotal} icon={<Boxes className="h-5 w-5" />} />
        <Kpi label="Pending Inspections" value={pending.length} tone="warning" icon={<ClipboardCheck className="h-5 w-5" />} />
        <Kpi label="Write-offs (Month)" value={writeoffsThisMonth} tone="danger" icon={<AlertTriangle className="h-5 w-5" />} />
      </div>
      {loading ? <Spinner /> : (
        <div className="grid md:grid-cols-2 gap-4">
          <Section title="Pending Return Inspections" action={<Button asChild size="sm" variant="outline"><Link to="/ready-stock">Open Ready Stock</Link></Button>}>
            {pending.length === 0 ? <p className="text-xs text-muted-foreground">All clear.</p> : (
              <ul className="text-xs space-y-1">{pending.slice(0, 10).map((r) => <li key={r.id}>{r.styles?.name} — {r.size} ({r.return_reason})</li>)}</ul>
            )}
          </Section>
          <Section title="Low Stock Alerts (qty < min)">
            {lowStock.length === 0 ? <p className="text-xs text-muted-foreground">All within limits.</p> : (
              <ul className="text-xs space-y-1">{lowStock.slice(0, 10).map((r) => <li key={r.id}>{r.styles?.name} {r.size} — <span className="text-warning-foreground font-mono">{r.qty}</span> (min {r.min_stock})</li>)}</ul>
            )}
          </Section>
          <Section title="Recent Stock Movements (7 days)">
            {moves.length === 0 ? <p className="text-xs text-muted-foreground">No recent movements.</p> : (
              <ul className="text-xs space-y-1">{moves.map((m) => <li key={m.id}>{new Date(m.created_at).toLocaleDateString()} — {m.styles?.name ?? "—"} {m.size} <span className={m.qty_change > 0 ? "text-success" : "text-destructive"}>{m.qty_change > 0 ? "+" : ""}{m.qty_change}</span></li>)}</ul>
            )}
          </Section>
        </div>
      )}
    </>
  );
}

/* ------------------- PATTERN CUTTER ------------------- */
function PatternCutterDashboard() {
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => { void load(); }, []);
  async function load() {
    setLoading(true);
    const { data } = await supabase.from("orders").select(ORDER_COLS_BASE).in("current_status", ["pattern", "cutting"]);
    setData(data ?? []); setLoading(false);
  }
  return (
    <>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <Kpi label="Pending Pattern" value={data.filter((o) => o.current_status === "pattern").length} icon={<Scissors className="h-5 w-5" />} />
        <Kpi label="Production Given" value={data.filter((o) => o.current_status === "cutting").length} icon={<Factory className="h-5 w-5" />} />
      </div>
      {loading ? <Spinner /> : (
        <Section title="Pattern Cutting Queue" action={<Button asChild size="sm" variant="outline"><Link to="/production">Open Production</Link></Button>}>
          <OrderRowsTable orders={data.filter((o) => o.current_status === "pattern")} columns={[
            { key: "order_no", label: "Order" }, { key: "product_name", label: "Product" }, { key: "size", label: "Size" },
          ]} />
        </Section>
      )}
    </>
  );
}
