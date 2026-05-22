import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/ComingSoon";
import { ORDER_COLS_BASE } from "@/lib/orderColumns";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Loader2, Download, FileSpreadsheet, FileText, Truck, Clock, AlertTriangle, Users, Wallet, Activity, Pause, ClipboardCheck, Boxes, Building2, Tag } from "lucide-react";
import { exportXlsx, exportCsv, exportPdf } from "@/lib/exporters";
import { STATUS_LABELS, type OrderStatus, slaDays, daysInStatus } from "@/lib/orderStatus";
import { cn } from "@/lib/utils";

type ReportKey =
  | "dispatch" | "pending" | "delay" | "productivity" | "salary"
  | "efficiency" | "onhold" | "qc" | "ready_stock" | "vendor" | "style";

const REPORTS: { key: ReportKey; label: string; icon: any }[] = [
  { key: "dispatch", label: "Daily Dispatch", icon: Truck },
  { key: "pending", label: "Pending Orders", icon: Clock },
  { key: "delay", label: "Delay & Breach", icon: AlertTriangle },
  { key: "productivity", label: "Worker Productivity", icon: Users },
  { key: "salary", label: "Worker Salary", icon: Wallet },
  { key: "efficiency", label: "Team Efficiency", icon: Activity },
  { key: "onhold", label: "On-Hold", icon: Pause },
  { key: "qc", label: "QC Report", icon: ClipboardCheck },
  { key: "ready_stock", label: "Ready Stock", icon: Boxes },
  { key: "vendor", label: "Vendor Performance", icon: Building2 },
  { key: "style", label: "Style Performance", icon: Tag },
];

export default function Reports() {
  const [active, setActive] = useState<ReportKey>("dispatch");
  return (
    <div className="p-4 md:p-6 max-w-[1500px] mx-auto">
      <PageHeader title="Reports" description="MIS reports across operations, sales, and quality" />
      <div className="flex flex-col md:flex-row gap-4">
        <aside className="md:w-56 shrink-0">
          <Card className="p-2">
            <nav className="space-y-0.5">
              {REPORTS.map((r) => (
                <button
                  key={r.key}
                  onClick={() => setActive(r.key)}
                  className={cn(
                    "w-full flex items-center gap-2 text-sm px-3 py-2 rounded-md text-left transition-colors",
                    active === r.key ? "bg-primary text-primary-foreground" : "hover:bg-muted"
                  )}
                >
                  <r.icon className="h-4 w-4" />
                  <span>{r.label}</span>
                </button>
              ))}
            </nav>
          </Card>
        </aside>
        <div className="flex-1 min-w-0">
          {active === "dispatch" && <DispatchReport />}
          {active === "pending" && <PendingReport />}
          {active === "delay" && <DelayReport />}
          {active === "productivity" && <ProductivityReport />}
          {active === "salary" && <SalaryReport />}
          {active === "efficiency" && <EfficiencyReport />}
          {active === "onhold" && <OnHoldReport />}
          {active === "qc" && <QcReport />}
          {active === "ready_stock" && <ReadyStockReport />}
          {active === "vendor" && <VendorReport />}
          {active === "style" && <StyleReport />}
        </div>
      </div>
    </div>
  );
}

/* ---------------- shared bits ---------------- */
function ReportShell({ title, filters, children, exportRows, exportName }: {
  title: string;
  filters: React.ReactNode;
  children: React.ReactNode;
  exportRows: any[];
  exportName: string;
}) {
  return (
    <Card className="p-4">
      <div className="flex flex-wrap justify-between items-center gap-2 mb-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => exportXlsx(exportRows, exportName)}><FileSpreadsheet className="h-4 w-4" /> Excel</Button>
          <Button size="sm" variant="outline" onClick={() => exportCsv(exportRows, exportName)}><Download className="h-4 w-4" /> CSV</Button>
          <Button size="sm" variant="outline" onClick={() => exportPdf(exportRows, exportName, title)}><FileText className="h-4 w-4" /> PDF</Button>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 mb-4">{filters}</div>
      {children}
    </Card>
  );
}

function DateInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <Label className="text-xs">{label}</Label>
      <Input type="date" value={value} onChange={(e) => onChange(e.target.value)} className="w-[150px]" />
    </div>
  );
}

function useDateRange(days = 30) {
  const today = new Date();
  const start = new Date();
  start.setDate(today.getDate() - days);
  const [from, setFrom] = useState(start.toISOString().slice(0, 10));
  const [to, setTo] = useState(today.toISOString().slice(0, 10));
  return { from, to, setFrom, setTo };
}

/* ---------------- 1. Dispatch ---------------- */
function DispatchReport() {
  const { from, to, setFrom, setTo } = useDateRange(30);
  const [vendorId, setVendorId] = useState("all");
  const [vendors, setVendors] = useState<any[]>([]);
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => { void supabase.from("vendors").select("id, name").then((r) => setVendors(r.data ?? [])); }, []);
  useEffect(() => { void load(); }, [from, to, vendorId]);

  async function load() {
    setLoading(true);
    let q = supabase.from("orders").select(`${ORDER_COLS_BASE}, vendors(name, sla_days)`)
      .eq("current_status", "dispatched")
      .gte("shipped_date", from).lte("shipped_date", to)
      .order("shipped_date", { ascending: false });
    if (vendorId !== "all") q = q.eq("vendor_id", vendorId);
    const { data } = await q;
    // Enrich with PII (customer/tracking) for privileged users; silently no-op otherwise
    const enriched = await Promise.all(
      (data ?? []).map(async (o: any) => {
        const { data: pii } = await supabase.rpc("get_order_pii", { _order_id: o.id });
        const p = (pii?.[0] ?? {}) as { customer_name?: string; customer_address?: string; tracking_number?: string };
        return { ...o, customer_name: p.customer_name ?? null, customer_address: p.customer_address ?? null, tracking_number: p.tracking_number ?? null };
      })
    );
    setData(enriched);
    setLoading(false);
  }

  const rows = data.map((o) => {
    const days = o.shipped_date && o.order_date
      ? Math.ceil((new Date(o.shipped_date).getTime() - new Date(o.order_date).getTime()) / 86400000)
      : null;
    const onTime = o.sla_deadline && o.shipped_date ? o.shipped_date <= o.sla_deadline : null;
    return {
      "Shipped Date": o.shipped_date ?? "",
      "Order No": o.order_no,
      Product: o.product_name,
      Size: o.size ?? "",
      Vendor: o.vendors?.name ?? "",
      Customer: o.customer_name ?? "",
      POD: o.pod ?? "",
      Carrier: o.carrier ?? "",
      "Tracking No": o.tracking_number ?? "",
      "SLA Status": onTime === null ? "—" : onTime ? "On Time" : "Breached",
      "Production Days": days ?? "",
    };
  });

  const onTimeCount = rows.filter((r) => r["SLA Status"] === "On Time").length;
  const breached = rows.filter((r) => r["SLA Status"] === "Breached").length;

  return (
    <ReportShell
      title="Daily Dispatch Report"
      exportRows={rows}
      exportName={`dispatch-${from}-to-${to}`}
      filters={<>
        <DateInput label="From" value={from} onChange={setFrom} />
        <DateInput label="To" value={to} onChange={setTo} />
        <div><Label className="text-xs">Vendor</Label>
          <Select value={vendorId} onValueChange={setVendorId}>
            <SelectTrigger className="w-[160px]"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">All vendors</SelectItem>{vendors.map((v) => <SelectItem key={v.id} value={v.id}>{v.name}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </>}
    >
      <DataGrid loading={loading} rows={rows} />
      {rows.length > 0 && (
        <div className="text-sm text-muted-foreground mt-3 flex gap-4">
          <span><strong>{rows.length}</strong> shipped</span>
          <span className="text-success"><strong>{onTimeCount}</strong> on time ({rows.length ? Math.round(onTimeCount * 100 / rows.length) : 0}%)</span>
          <span className="text-destructive"><strong>{breached}</strong> breached</span>
        </div>
      )}
    </ReportShell>
  );
}

/* ---------------- 2. Pending ---------------- */
function PendingReport() {
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => { void load(); }, []);
  async function load() {
    setLoading(true);
    const { data } = await supabase.from("orders").select(`${ORDER_COLS_BASE}, vendors(name), workers:worker_assigned(name)`)
      .not("current_status", "in", "(dispatched,delivered,cancelled)")
      .order("sla_deadline", { ascending: true })
      .limit(2000);
    setData(data ?? []);
    setLoading(false);
  }

  const rows = data.map((o) => {
    const sla = slaDays(o.sla_deadline);
    return {
      "Order No": o.order_no,
      Product: o.product_name,
      Size: o.size ?? "",
      Vendor: o.vendors?.name ?? "",
      Status: STATUS_LABELS[o.current_status as OrderStatus] ?? o.current_status,
      "Days In Status": daysInStatus(o.status_changed_at),
      "Order Date": o.order_date ?? "",
      "SLA Deadline": o.sla_deadline ?? "",
      "SLA Status": sla === null ? "—" : sla < 0 ? `${Math.abs(sla)}d over` : `${sla}d left`,
      _slaTone: sla === null ? "" : sla < 0 ? "red" : sla <= 1 ? "amber" : "",
      "Assigned Worker": (o as any).workers?.name ?? "—",
    };
  });

  return (
    <ReportShell
      title="Pending Orders Report"
      exportRows={rows.map(({ _slaTone, ...r }) => r)}
      exportName="pending-orders"
      filters={<span className="text-xs text-muted-foreground">Showing all open orders sorted by SLA</span>}
    >
      <DataGrid loading={loading} rows={rows} hideKeys={["_slaTone"]}
        rowClass={(r) => r._slaTone === "red" ? "bg-destructive/10" : r._slaTone === "amber" ? "bg-warning/10" : ""}
      />
    </ReportShell>
  );
}

/* ---------------- 3. Delay & Breach ---------------- */
function DelayReport() {
  const { from, to, setFrom, setTo } = useDateRange(30);
  const [orders, setOrders] = useState<any[]>([]);
  const [holds, setHolds] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => { void load(); }, [from, to]);
  async function load() {
    setLoading(true);
    const [oRes, hRes] = await Promise.all([
      supabase.from("orders").select(`${ORDER_COLS_BASE}, vendors(name)`).gte("imported_at", from).lte("imported_at", to + "T23:59:59"),
      supabase.from("holds").select("*, orders(order_no, product_name)").gte("raised_at", from).lte("raised_at", to + "T23:59:59"),
    ]);
    setOrders(oRes.data ?? []);
    setHolds(hRes.data ?? []);
    setLoading(false);
  }

  const breached = orders.filter((o) => o.sla_deadline && new Date(o.sla_deadline) < new Date() && !["dispatched", "delivered", "cancelled"].includes(o.current_status)).map((o) => ({
    "Order No": o.order_no, Product: o.product_name, Vendor: o.vendors?.name ?? "",
    "SLA Deadline": o.sla_deadline ?? "", Status: STATUS_LABELS[o.current_status as OrderStatus],
    "Days Overdue": Math.abs(slaDays(o.sla_deadline) ?? 0),
  }));

  const stuck = orders.filter((o) => daysInStatus(o.status_changed_at) > 2 && !["dispatched", "delivered", "cancelled"].includes(o.current_status)).map((o) => ({
    "Order No": o.order_no, Product: o.product_name, Vendor: o.vendors?.name ?? "",
    "Stuck In": STATUS_LABELS[o.current_status as OrderStatus], "Days Stuck": daysInStatus(o.status_changed_at),
  }));

  const holdRows = holds.map((h) => {
    const dur = h.resolved_at ? Math.round((new Date(h.resolved_at).getTime() - new Date(h.raised_at).getTime()) / 3600000) : null;
    return {
      "Order No": h.orders?.order_no ?? "—", Product: h.orders?.product_name ?? "—",
      "Hold Reason": h.reason, "Held By": h.responsible_team ?? "—",
      "Duration (hrs)": dur ?? "Active",
      "Resolution Notes": h.resolution_notes ?? "",
    };
  });

  const all = [...breached.map((r) => ({ Section: "Breached", ...r })), ...stuck.map((r) => ({ Section: "Stuck", ...r })), ...holdRows.map((r) => ({ Section: "Hold", ...r }))];

  return (
    <ReportShell title="Delay & Breach Report" exportRows={all} exportName={`delay-${from}-to-${to}`} filters={<><DateInput label="From" value={from} onChange={setFrom} /><DateInput label="To" value={to} onChange={setTo} /></>}>
      {loading ? <Spinner /> : (
        <div className="space-y-5">
          <SubSection title={`🔴 SLA Breached Orders (${breached.length})`}><DataGrid rows={breached} loading={false} compact /></SubSection>
          <SubSection title={`⏳ Step-Level Delays — stuck > 2 days (${stuck.length})`}><DataGrid rows={stuck} loading={false} compact /></SubSection>
          <SubSection title={`⏸ Hold Duration (${holdRows.length})`}><DataGrid rows={holdRows} loading={false} compact /></SubSection>
        </div>
      )}
    </ReportShell>
  );
}

/* ---------------- 4. Productivity ---------------- */
function ProductivityReport() {
  const { from, to, setFrom, setTo } = useDateRange(7);
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => { void load(); }, [from, to]);
  async function load() {
    setLoading(true);
    const { data } = await supabase.from("production_log").select("*, workers(name, role), orders(product_name)")
      .gte("created_at", from).lte("created_at", to + "T23:59:59")
      .not("completed_at", "is", null)
      .limit(5000);
    setLogs(data ?? []);
    setLoading(false);
  }

  // Daily Summary
  const dailyMap = new Map<string, { worker: string; role: string; date: string; pieces: number; styles: Set<string>; totalMin: number }>();
  for (const l of logs) {
    const date = (l.completed_at ?? l.created_at).slice(0, 10);
    const k = `${l.worker_id}|${date}`;
    const e = dailyMap.get(k) ?? { worker: l.workers?.name ?? "?", role: l.workers?.role ?? "", date, pieces: 0, styles: new Set(), totalMin: 0 };
    e.pieces += 1;
    if (l.orders?.product_name) e.styles.add(l.orders.product_name);
    e.totalMin += l.duration_minutes ?? 0;
    dailyMap.set(k, e);
  }
  const daily = Array.from(dailyMap.values()).map((e) => ({
    Worker: e.worker, Role: e.role, Date: e.date,
    "Pieces Completed": e.pieces, "Styles": Array.from(e.styles).join(", "),
    "Avg Time/Piece (min)": e.pieces ? Math.round(e.totalMin / e.pieces) : 0,
  }));

  // Comparative
  const compMap = new Map<string, number>();
  for (const l of logs) {
    const w = l.workers?.name ?? "?"; compMap.set(w, (compMap.get(w) ?? 0) + 1);
  }
  const comparative = Array.from(compMap.entries()).sort((a, b) => b[1] - a[1])
    .map(([w, n], i) => ({ Rank: i + 1, Worker: w, "Total Pieces": n }));

  return (
    <ReportShell title="Worker Productivity Report" exportRows={daily} exportName={`productivity-${from}-to-${to}`}
      filters={<><DateInput label="From" value={from} onChange={setFrom} /><DateInput label="To" value={to} onChange={setTo} /></>}>
      {loading ? <Spinner /> : (
        <div className="space-y-5">
          <SubSection title="Daily Summary"><DataGrid rows={daily} loading={false} compact /></SubSection>
          <SubSection title="Worker Ranking">
            <DataGrid rows={comparative} loading={false} compact />
            {comparative.length > 0 && (
              <div className="mt-3 space-y-1">
                {comparative.slice(0, 10).map((c) => {
                  const max = comparative[0]["Total Pieces"];
                  return (
                    <div key={c.Worker} className="flex items-center gap-2 text-xs">
                      <span className="w-32 truncate">{c.Worker}</span>
                      <div className="flex-1 bg-muted h-3 rounded">
                        <div className="bg-primary h-3 rounded" style={{ width: `${(c["Total Pieces"] / max) * 100}%` }} />
                      </div>
                      <span className="w-10 text-right">{c["Total Pieces"]}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </SubSection>
        </div>
      )}
    </ReportShell>
  );
}

/* ---------------- 5. Salary ---------------- */
function SalaryReport() {
  const { from, to, setFrom, setTo } = useDateRange(30);
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => { void load(); }, [from, to]);
  async function load() {
    setLoading(true);
    const { data } = await supabase.from("production_log").select("*, workers(name), orders(style_id, product_name, tailor_price, sub_category_id, styles:style_id(name, tailor_price), sub_categories:sub_category_id(name, tailor_price))" as any)
      .gte("created_at", from).lte("created_at", to + "T23:59:59")
      .not("completed_at", "is", null)
      .limit(10000);
    setLogs(data ?? []);
    setLoading(false);
  }

  const map = new Map<string, { worker: string; style: string; stage: string; pieces: number; price: number }>();
  for (const l of logs) {
    const worker = l.workers?.name ?? "?";
    const o = l.orders ?? {};
    const style = o.styles?.name ?? o.product_name ?? "?";
    // Price resolution: order snapshot → sub-cat default → style default → 0
    const price =
      o.tailor_price != null ? Number(o.tailor_price)
      : o.sub_categories?.tailor_price != null ? Number(o.sub_categories.tailor_price)
      : Number(o.styles?.tailor_price ?? 0);
    const stage = l.stage ?? l.status ?? "";
    const k = `${worker}|${style}|${stage}`;
    const e = map.get(k) ?? { worker, style, stage, pieces: 0, price };
    e.pieces += 1;
    map.set(k, e);
  }
  const rows = Array.from(map.values()).map((e) => ({
    Worker: e.worker, Style: e.style, Stage: e.stage, Pieces: e.pieces,
    "Price/Piece (₹)": e.price.toFixed(2), "Subtotal (₹)": (e.pieces * e.price).toFixed(2),
  }));

  // worker totals
  const totals = new Map<string, { pieces: number; total: number }>();
  for (const r of rows) {
    const t = totals.get(r.Worker) ?? { pieces: 0, total: 0 };
    t.pieces += r.Pieces;
    t.total += parseFloat(r["Subtotal (₹)"]);
    totals.set(r.Worker, t);
  }
  const summary = Array.from(totals.entries()).map(([w, t]) => ({
    Worker: w, "Total Pieces": t.pieces, "Total Earnings (₹)": t.total.toFixed(2),
  }));
  const grand = summary.reduce((s, r) => s + parseFloat(r["Total Earnings (₹)"]), 0);

  return (
    <ReportShell title="Worker Salary Calculation Report" exportRows={[...rows, ...summary.map((s) => ({ Worker: s.Worker, Stage: "TOTAL", Pieces: s["Total Pieces"], "Subtotal (₹)": s["Total Earnings (₹)"] }))]}
      exportName={`salary-${from}-to-${to}`}
      filters={<><DateInput label="From" value={from} onChange={setFrom} /><DateInput label="To" value={to} onChange={setTo} /></>}>
      {loading ? <Spinner /> : (
        <div className="space-y-4">
          <DataGrid rows={rows} loading={false} compact />
          <SubSection title="Per-Worker Summary">
            <DataGrid rows={summary} loading={false} compact />
            <div className="text-right font-semibold mt-2">Grand Total: ₹{grand.toFixed(2)}</div>
          </SubSection>
        </div>
      )}
    </ReportShell>
  );
}

/* ---------------- 6. Efficiency ---------------- */
function EfficiencyReport() {
  const { from, to, setFrom, setTo } = useDateRange(30);
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => { void load(); }, [from, to]);
  async function load() {
    setLoading(true);
    const { data } = await supabase.from("production_log").select("stage, status, duration_minutes, completed_at")
      .gte("created_at", from).lte("created_at", to + "T23:59:59")
      .not("duration_minutes", "is", null)
      .limit(10000);
    setLogs(data ?? []);
    setLoading(false);
  }

  const map = new Map<string, number[]>();
  for (const l of logs) {
    const stage = l.stage ?? l.status ?? "?";
    const arr = map.get(stage) ?? [];
    arr.push(l.duration_minutes);
    map.set(stage, arr);
  }
  const stageRows = Array.from(map.entries()).map(([stage, arr]) => {
    const sum = arr.reduce((s, x) => s + x, 0);
    const avg = sum / arr.length;
    return { Stage: stage, "Avg Time (hrs)": (avg / 60).toFixed(2), Fastest: (Math.min(...arr) / 60).toFixed(2), Slowest: (Math.max(...arr) / 60).toFixed(2), "Orders Sampled": arr.length, _avg: avg };
  }).sort((a, b) => b._avg - a._avg);
  // bottleneck flag: avg > 1.5x next-slowest
  const flagged = stageRows.map((r, i) => {
    const next = stageRows[i + 1];
    return { ...r, Bottleneck: next && r._avg > next._avg * 1.5 ? "🚩 Yes" : "" };
  });
  const exportRows = flagged.map(({ _avg, ...x }) => x);

  return (
    <ReportShell title="Team Efficiency Report" exportRows={exportRows} exportName={`efficiency-${from}-to-${to}`}
      filters={<><DateInput label="From" value={from} onChange={setFrom} /><DateInput label="To" value={to} onChange={setTo} /></>}>
      {loading ? <Spinner /> : <DataGrid rows={exportRows} loading={false} />}
    </ReportShell>
  );
}

/* ---------------- 7. On-Hold ---------------- */
function OnHoldReport() {
  const { from, to, setFrom, setTo } = useDateRange(30);
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "resolved">("all");

  useEffect(() => { void load(); }, [from, to]);
  async function load() {
    setLoading(true);
    const { data } = await supabase.from("holds").select("*, orders(order_no, product_name, vendors(name))")
      .gte("raised_at", from).lte("raised_at", to + "T23:59:59")
      .order("raised_at", { ascending: false });
    setData(data ?? []);
    setLoading(false);
  }
  const filtered = data.filter((h) => statusFilter === "all" ? true : statusFilter === "active" ? !h.resolved_at : !!h.resolved_at);
  const rows = filtered.map((h) => {
    const dur = h.resolved_at ? Math.round((new Date(h.resolved_at).getTime() - new Date(h.raised_at).getTime()) / 3600000) : null;
    return {
      "Order No": h.orders?.order_no ?? "—", Product: h.orders?.product_name ?? "—", Vendor: h.orders?.vendors?.name ?? "—",
      "Hold Reason": h.reason, "Raised By": h.responsible_team ?? "—", "Raised At": new Date(h.raised_at).toLocaleString(),
      Resolved: h.resolved_at ? new Date(h.resolved_at).toLocaleString() : "Active",
      "Duration (hrs)": dur ?? "—", "Responsible Team": h.responsible_team ?? "—",
    };
  });
  const active = data.filter((h) => !h.resolved_at).length;
  const reasonCount = new Map<string, number>();
  for (const h of data) reasonCount.set(h.reason ?? "?", (reasonCount.get(h.reason ?? "?") ?? 0) + 1);
  const topReason = Array.from(reasonCount.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "—";
  const resolved = data.filter((h) => h.resolved_at);
  const avgRes = resolved.length ? Math.round(resolved.reduce((s, h) => s + (new Date(h.resolved_at).getTime() - new Date(h.raised_at).getTime()), 0) / resolved.length / 3600000) : 0;

  return (
    <ReportShell title="On-Hold Report" exportRows={rows} exportName={`on-hold-${from}-to-${to}`}
      filters={<>
        <DateInput label="From" value={from} onChange={setFrom} />
        <DateInput label="To" value={to} onChange={setTo} />
        <div><Label className="text-xs">Status</Label>
          <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as any)}>
            <SelectTrigger className="w-[140px]"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">All</SelectItem><SelectItem value="active">Active</SelectItem><SelectItem value="resolved">Resolved</SelectItem></SelectContent>
          </Select>
        </div>
      </>}>
      <div className="text-sm text-muted-foreground mb-3 flex gap-4 flex-wrap">
        <span><strong>{active}</strong> active</span>
        <span>Top reason: <strong>{topReason}</strong></span>
        <span>Avg resolution: <strong>{avgRes}h</strong></span>
      </div>
      {loading ? <Spinner /> : <DataGrid rows={rows} loading={false} />}
    </ReportShell>
  );
}

/* ---------------- 8. QC ---------------- */
function QcReport() {
  const { from, to, setFrom, setTo } = useDateRange(30);
  const [results, setResults] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => { void load(); }, [from, to]);
  async function load() {
    setLoading(true);
    const { data } = await supabase.from("qc_results").select("*, orders(order_no, product_name, alteration_attempts, styles:style_id(name)), workers:inspected_by(name)")
      .gte("inspected_at", from).lte("inspected_at", to + "T23:59:59");
    setResults(data ?? []);
    setLoading(false);
  }

  const total = results.length;
  const pass = results.filter((r) => r.result === "pass").length;
  const fix = results.filter((r) => r.result === "correctable_fail" || r.result === "fail_correctable").length;
  const rej = results.filter((r) => r.result === "non_correctable_fail" || r.result === "fail_non_correctable").length;
  const avgAlt = total ? (results.reduce((s, r) => s + (r.orders?.alteration_attempts ?? 0), 0) / total).toFixed(2) : "0";

  // by style
  const sMap = new Map<string, { name: string; total: number; pass: number; fix: number; rej: number; alt: number }>();
  for (const r of results) {
    const name = r.orders?.styles?.name ?? "?";
    const e = sMap.get(name) ?? { name, total: 0, pass: 0, fix: 0, rej: 0, alt: 0 };
    e.total++; if (r.result === "pass") e.pass++;
    else if (String(r.result).includes("correctable") && !String(r.result).includes("non")) e.fix++;
    else if (String(r.result).includes("non")) e.rej++;
    e.alt += r.orders?.alteration_attempts ?? 0;
    sMap.set(name, e);
  }
  const byStyle = Array.from(sMap.values()).map((e) => ({
    Style: e.name, Inspected: e.total, Pass: e.pass, "Correctable Fail": e.fix, "Non-Correctable": e.rej,
    "Pass Rate %": e.total ? Math.round(e.pass * 100 / e.total) : 0,
    "Avg Alterations": e.total ? (e.alt / e.total).toFixed(2) : 0,
    _low: e.total > 0 && e.pass / e.total < 0.8,
  }));

  // by QC worker
  const wMap = new Map<string, { name: string; total: number; pass: number; fail: number }>();
  for (const r of results) {
    const name = r.workers?.name ?? "?";
    const e = wMap.get(name) ?? { name, total: 0, pass: 0, fail: 0 };
    e.total++; if (r.result === "pass") e.pass++; else e.fail++;
    wMap.set(name, e);
  }
  const byWorker = Array.from(wMap.values()).map((e) => ({
    "QC Worker": e.name, Inspected: e.total, Pass: e.pass, Fail: e.fail,
    "Pass Rate %": e.total ? Math.round(e.pass * 100 / e.total) : 0,
  }));

  return (
    <ReportShell title="QC Report" exportRows={byStyle.map(({ _low, ...x }) => x)} exportName={`qc-${from}-to-${to}`}
      filters={<><DateInput label="From" value={from} onChange={setFrom} /><DateInput label="To" value={to} onChange={setTo} /></>}>
      {loading ? <Spinner /> : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <Stat label="Total Inspected" value={total} />
            <Stat label="Pass Rate %" value={total ? Math.round(pass * 100 / total) + "%" : "—"} />
            <Stat label="Correctable Fail %" value={total ? Math.round(fix * 100 / total) + "%" : "—"} />
            <Stat label="Non-Correctable %" value={total ? Math.round(rej * 100 / total) + "%" : "—"} />
            <Stat label="Avg Alteration Rounds" value={avgAlt} />
          </div>
          <SubSection title="By Style">
            <DataGrid rows={byStyle} loading={false} compact hideKeys={["_low"]}
              rowClass={(r) => r._low ? "bg-destructive/10" : ""} />
          </SubSection>
          <SubSection title="By QC Worker"><DataGrid rows={byWorker} loading={false} compact /></SubSection>
        </div>
      )}
    </ReportShell>
  );
}

/* ---------------- 9. Ready Stock ---------------- */
function ReadyStockReport() {
  const [stock, setStock] = useState<any[]>([]);
  const [moves, setMoves] = useState<any[]>([]);
  const [writeoffs, setWriteoffs] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => { void load(); }, []);
  async function load() {
    setLoading(true);
    const [s, m, r] = await Promise.all([
      supabase.from("ready_stock").select("*, styles(name)"),
      supabase.from("stock_movements" as any).select("*, styles(name)").order("created_at", { ascending: false }).limit(500),
      supabase.from("returns_log" as any).select("*, styles(name)").eq("status", "write_off").order("created_at", { ascending: false }),
    ]);
    setStock(s.data ?? []); setMoves((m.data as any[]) ?? []); setWriteoffs((r.data as any[]) ?? []);
    setLoading(false);
  }

  // Pivot per (style, size)
  const pivot = new Map<string, { Style: string; Size: string; Semi: number; Full: number; Last: string; Min: number }>();
  for (const r of stock) {
    const k = `${r.style_id}|${r.size}`;
    const e = pivot.get(k) ?? { Style: r.styles?.name ?? "?", Size: r.size ?? "", Semi: 0, Full: 0, Last: r.updated_at, Min: r.min_stock };
    if (r.type === "semi_stitched") e.Semi += r.qty;
    if (r.type === "fully_stitched") e.Full += r.qty;
    if (r.updated_at > e.Last) e.Last = r.updated_at;
    e.Min = r.min_stock;
    pivot.set(k, e);
  }
  const inv = Array.from(pivot.values()).map((e) => ({
    Style: e.Style, Size: e.Size, "Semi-Stitched": e.Semi, "Fully Stitched": e.Full,
    "Last Movement": new Date(e.Last).toLocaleDateString(),
    "Low Stock Alert": (e.Semi + e.Full) < e.Min ? "⚠️" : "",
  }));

  const writeoffRows = writeoffs.map((r) => ({
    Date: new Date(r.inspected_at ?? r.created_at).toLocaleDateString(),
    Style: r.styles?.name ?? "—", Size: r.size ?? "—",
    Reason: r.write_off_reason ?? "—", "Written off by": r.inspected_by_name ?? "—",
  }));

  return (
    <ReportShell title="Ready Stock Report" exportRows={inv} exportName="ready-stock"
      filters={<span className="text-xs text-muted-foreground">Current inventory snapshot</span>}>
      {loading ? <Spinner /> : (
        <div className="space-y-4">
          <SubSection title="Current Inventory"><DataGrid rows={inv} loading={false} compact /></SubSection>
          <SubSection title="Recent Movements (last 50)">
            <DataGrid rows={moves.slice(0, 50).map((m) => ({
              Date: new Date(m.created_at).toLocaleDateString(),
              Style: m.styles?.name ?? "—", Size: m.size ?? "", Type: m.type, "Δ Qty": m.qty_change, By: m.actor_name ?? "—",
            }))} loading={false} compact />
          </SubSection>
          <SubSection title="Write-off Log"><DataGrid rows={writeoffRows} loading={false} compact /></SubSection>
        </div>
      )}
    </ReportShell>
  );
}

/* ---------------- 10. Vendor ---------------- */
function VendorReport() {
  const { from, to, setFrom, setTo } = useDateRange(30);
  const [orders, setOrders] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => { void load(); }, [from, to]);
  async function load() {
    setLoading(true);
    const { data } = await supabase.from("orders").select("vendor_id, current_status, sla_deadline, shipped_date, order_date, vendors(name)")
      .gte("imported_at", from).lte("imported_at", to + "T23:59:59").limit(5000);
    setOrders(data ?? []);
    setLoading(false);
  }

  const map = new Map<string, { vendor: string; total: number; on_time: number; breached: number; pending: number; days_total: number; days_count: number }>();
  for (const o of orders) {
    const k = o.vendor_id ?? "—";
    const e = map.get(k) ?? { vendor: o.vendors?.name ?? "?", total: 0, on_time: 0, breached: 0, pending: 0, days_total: 0, days_count: 0 };
    e.total++;
    if (o.current_status === "dispatched" && o.shipped_date && o.sla_deadline) {
      if (o.shipped_date <= o.sla_deadline) e.on_time++; else e.breached++;
      if (o.order_date) { e.days_total += Math.ceil((new Date(o.shipped_date).getTime() - new Date(o.order_date).getTime()) / 86400000); e.days_count++; }
    } else if (!["dispatched", "delivered", "cancelled"].includes(o.current_status)) e.pending++;
    map.set(k, e);
  }
  const rows = Array.from(map.values()).map((e) => ({
    Vendor: e.vendor, "Total Orders": e.total, "On Time": e.on_time, "Breached": e.breached,
    "On Time %": (e.on_time + e.breached) ? Math.round(e.on_time * 100 / (e.on_time + e.breached)) : 0,
    "Avg Production Days": e.days_count ? (e.days_total / e.days_count).toFixed(1) : "—",
    "Pending": e.pending,
  })).sort((a, b) => Number(b["On Time %"]) - Number(a["On Time %"]));

  return (
    <ReportShell title="Vendor Performance Report" exportRows={rows} exportName={`vendor-${from}-to-${to}`}
      filters={<><DateInput label="From" value={from} onChange={setFrom} /><DateInput label="To" value={to} onChange={setTo} /></>}>
      {loading ? <Spinner /> : <DataGrid rows={rows} loading={false} />}
    </ReportShell>
  );
}

/* ---------------- 11. Style ---------------- */
function StyleReport() {
  const { from, to, setFrom, setTo } = useDateRange(60);
  const [orders, setOrders] = useState<any[]>([]);
  const [qc, setQc] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => { void load(); }, [from, to]);
  async function load() {
    setLoading(true);
    const [o, q] = await Promise.all([
      supabase.from("orders").select("style_id, product_name, size, current_status, order_date, shipped_date, alteration_attempts, styles(name)").gte("imported_at", from).lte("imported_at", to + "T23:59:59").limit(5000),
      supabase.from("qc_results").select("result, orders(style_id, styles:style_id(name))").gte("inspected_at", from).lte("inspected_at", to + "T23:59:59"),
    ]);
    setOrders(o.data ?? []); setQc(q.data ?? []);
    setLoading(false);
  }

  const sMap = new Map<string, { name: string; total: number; days_total: number; days_count: number; alts: number; sizes: Map<string, number> }>();
  for (const o of orders) {
    const name = o.styles?.name ?? o.product_name ?? "?";
    const e = sMap.get(name) ?? { name, total: 0, days_total: 0, days_count: 0, alts: 0, sizes: new Map() };
    e.total++;
    if (o.shipped_date && o.order_date) { e.days_total += Math.ceil((new Date(o.shipped_date).getTime() - new Date(o.order_date).getTime()) / 86400000); e.days_count++; }
    e.alts += o.alteration_attempts ?? 0;
    if (o.size) e.sizes.set(o.size, (e.sizes.get(o.size) ?? 0) + 1);
    sMap.set(name, e);
  }
  // qc pass per style
  const qcMap = new Map<string, { total: number; pass: number }>();
  for (const r of qc) {
    const name = r.orders?.styles?.name ?? "?";
    const e = qcMap.get(name) ?? { total: 0, pass: 0 };
    e.total++; if (r.result === "pass") e.pass++;
    qcMap.set(name, e);
  }
  const rows = Array.from(sMap.values()).map((e) => {
    const qc = qcMap.get(e.name);
    const passRate = qc?.total ? Math.round(qc.pass * 100 / qc.total) : null;
    const topSize = Array.from(e.sizes.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "—";
    return {
      Style: e.name, "Total Orders": e.total,
      "Avg Production Days": e.days_count ? (e.days_total / e.days_count).toFixed(1) : "—",
      "QC Pass Rate %": passRate ?? "—",
      "Avg Alteration Rounds": e.total ? (e.alts / e.total).toFixed(2) : 0,
      "Most Used Size": topSize,
      _slow: e.days_count > 0 && (e.days_total / e.days_count) > 14,
      _fail: passRate !== null && passRate < 80,
    };
  });

  return (
    <ReportShell title="Style Performance Report" exportRows={rows.map(({ _slow, _fail, ...x }) => x)} exportName={`style-${from}-to-${to}`}
      filters={<><DateInput label="From" value={from} onChange={setFrom} /><DateInput label="To" value={to} onChange={setTo} /></>}>
      {loading ? <Spinner /> : (
        <DataGrid rows={rows} loading={false} hideKeys={["_slow", "_fail"]}
          rowClass={(r) => r._fail ? "bg-destructive/10" : r._slow ? "bg-warning/10" : ""}
        />
      )}
    </ReportShell>
  );
}

/* ---------------- atoms ---------------- */
function Spinner() { return <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>; }

function SubSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="font-medium text-sm mb-2">{title}</h3>
      {children}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: any }) {
  return (
    <Card className="p-3">
      <div className="text-2xl font-semibold">{value}</div>
      <div className="text-[11px] uppercase text-muted-foreground mt-1">{label}</div>
    </Card>
  );
}

function DataGrid({ rows, loading, compact, hideKeys = [], rowClass }: {
  rows: any[]; loading: boolean; compact?: boolean; hideKeys?: string[];
  rowClass?: (r: any) => string;
}) {
  if (loading) return <Spinner />;
  if (!rows.length) return <div className="text-center text-sm text-muted-foreground py-8">No data.</div>;
  const keys = Object.keys(rows[0]).filter((k) => !hideKeys.includes(k));
  return (
    <div className="rounded-lg border bg-card overflow-x-auto max-h-[600px]">
      <Table>
        <TableHeader>
          <TableRow>{keys.map((k) => <TableHead key={k} className={compact ? "py-1 text-xs" : ""}>{k}</TableHead>)}</TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r, i) => (
            <TableRow key={i} className={rowClass?.(r) ?? ""}>
              {keys.map((k) => <TableCell key={k} className={compact ? "py-1 text-xs" : ""}>{String(r[k] ?? "")}</TableCell>)}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
