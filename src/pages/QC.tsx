import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/ComingSoon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";
import { Loader2, Search, ClipboardCheck, Wrench, History as HistoryIcon, CheckCircle2 } from "lucide-react";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  slaTone, slaDays, vendorBadgeClass,
  EXECUTION_LABELS, type OrderStatus, type ExecutionMode,
} from "@/lib/orderStatus";
import { QCInspectionModal } from "@/components/qc/QCInspectionModal";
import { CompleteAlterationDialog } from "@/components/qc/CompleteAlterationDialog";
import { OrderDrawer } from "@/components/orders/OrderDrawer";

interface QCOrder {
  id: string;
  order_no: string;
  product_name: string;
  size: string | null;
  current_status: OrderStatus;
  execution: ExecutionMode | null;
  sla_deadline: string | null;
  status_changed_at: string;
  style_id: string | null;
  sub_category_id: string | null;
  qc_attempts: number;
  alteration_attempts: number;
  notes: string | null;
  vendors?: { name: string; prefix: string } | null;
}

interface QCResultRow {
  id: string;
  order_id: string | null;
  result: string | null;
  inspected_at: string;
  notes: string | null;
  attempt_number: number;
  inspected_by: string | null;
  orders?: { order_no: string; product_name: string; style_id: string | null } | null;
}

export default function QC() {
  const [tab, setTab] = useState("queue");
  const [queue, setQueue] = useState<QCOrder[]>([]);
  const [alteration, setAlteration] = useState<QCOrder[]>([]);
  const [history, setHistory] = useState<QCResultRow[]>([]);
  const [kpis, setKpis] = useState({ pending: 0, passedToday: 0, failedToday: 0, alteration: 0 });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [inspecting, setInspecting] = useState<QCOrder | null>(null);
  const [completing, setCompleting] = useState<QCOrder | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    void load();
  }, []);

  async function load() {
    setLoading(true);
    const today = new Date(); today.setHours(0,0,0,0);
    const todayIso = today.toISOString();

    const [qRes, aRes, hRes, passToday, failToday] = await Promise.all([
      supabase.from("orders")
        .select("id, order_no, product_name, size, current_status, execution, sla_deadline, status_changed_at, style_id, sub_category_id, qc_attempts, alteration_attempts, notes, vendors(name, prefix)")
        .eq("current_status", "product_received")
        .order("status_changed_at", { ascending: true }),
      supabase.from("orders")
        .select("id, order_no, product_name, size, current_status, execution, sla_deadline, status_changed_at, style_id, sub_category_id, qc_attempts, alteration_attempts, notes, vendors(name, prefix)")
        .eq("current_status", "alteration")
        .order("status_changed_at", { ascending: true }),
      supabase.from("qc_results")
        .select("id, order_id, result, inspected_at, notes, attempt_number, inspected_by, orders(order_no, product_name, style_id)")
        .order("inspected_at", { ascending: false })
        .limit(200),
      supabase.from("qc_results").select("id", { count: "exact", head: true })
        .eq("result", "pass").gte("inspected_at", todayIso),
      supabase.from("qc_results").select("id", { count: "exact", head: true })
        .in("result", ["correctable_fail", "non_correctable_fail"]).gte("inspected_at", todayIso),
    ]);

    setQueue((qRes.data ?? []) as unknown as QCOrder[]);
    setAlteration((aRes.data ?? []) as unknown as QCOrder[]);
    setHistory((hRes.data ?? []) as unknown as QCResultRow[]);
    setKpis({
      pending: qRes.data?.length ?? 0,
      alteration: aRes.data?.length ?? 0,
      passedToday: passToday.count ?? 0,
      failedToday: failToday.count ?? 0,
    });
    setLoading(false);
  }

  const filteredQueue = useMemo(() => filterRows(queue, search), [queue, search]);
  const filteredAlteration = useMemo(() => filterRows(alteration, search), [alteration, search]);
  const filteredHistory = useMemo(() => {
    if (!search) return history;
    const s = search.toLowerCase();
    return history.filter((h) =>
      h.orders?.order_no?.toLowerCase().includes(s) ||
      h.orders?.product_name?.toLowerCase().includes(s) ||
      h.result?.toLowerCase().includes(s)
    );
  }, [history, search]);

  return (
    <div className="p-4 md:p-6 max-w-[1400px] mx-auto">
      <PageHeader title="QC" description="Inspect, log, and route orders post-production." />

      {/* KPI strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
        <Kpi label="Pending QC" value={kpis.pending} tone="primary" />
        <Kpi label="Passed Today" value={kpis.passedToday} tone="success" />
        <Kpi label="Failed Today" value={kpis.failedToday} tone="destructive" />
        <Kpi label="In Alteration" value={kpis.alteration} tone="warning" />
      </div>

      <div className="relative mb-3 max-w-sm">
        <Search className="h-4 w-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <Input className="pl-8" placeholder="Search…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="queue"><ClipboardCheck className="h-4 w-4" /> QC Queue ({kpis.pending})</TabsTrigger>
          <TabsTrigger value="alteration"><Wrench className="h-4 w-4" /> Alteration Queue ({kpis.alteration})</TabsTrigger>
          <TabsTrigger value="history"><HistoryIcon className="h-4 w-4" /> QC History</TabsTrigger>
        </TabsList>

        <TabsContent value="queue">
          {loading ? <LoadingRow /> : (
            <QueueTable
              rows={filteredQueue}
              onInspect={(o) => setInspecting(o)}
              onOpen={(id) => setOpenId(id)}
            />
          )}
        </TabsContent>

        <TabsContent value="alteration">
          {loading ? <LoadingRow /> : (
            <AlterationTable
              rows={filteredAlteration}
              onOpen={(id) => setOpenId(id)}
              onComplete={(o) => setCompleting(o)}
            />
          )}
        </TabsContent>

        <TabsContent value="history">
          {loading ? <LoadingRow /> : (
            <HistoryTable rows={filteredHistory} onOpen={(id) => setOpenId(id)} />
          )}
        </TabsContent>
      </Tabs>

      {inspecting && (
        <QCInspectionModal
          order={inspecting}
          open={!!inspecting}
          onClose={() => setInspecting(null)}
          onDone={() => { void load(); }}
        />
      )}
      {completing && (
        <CompleteAlterationDialog
          open={!!completing}
          onClose={() => setCompleting(null)}
          onDone={() => { void load(); }}
          order={completing}
        />
      )}
      {openId && (
        <OrderDrawer orderId={openId} onClose={() => setOpenId(null)} onChanged={() => void load()} />
      )}
    </div>
  );
}

function filterRows(rows: QCOrder[], s: string) {
  if (!s) return rows;
  const q = s.toLowerCase();
  return rows.filter((r) =>
    r.order_no?.toLowerCase().includes(q) ||
    r.product_name?.toLowerCase().includes(q) ||
    r.size?.toLowerCase().includes(q) ||
    r.vendors?.prefix?.toLowerCase().includes(q)
  );
}

function LoadingRow() {
  return (
    <div className="py-12 flex justify-center">
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
    </div>
  );
}

function Kpi({ label, value, tone }: { label: string; value: number; tone: "primary" | "success" | "destructive" | "warning" }) {
  const cls = {
    primary: "text-primary",
    success: "text-success",
    destructive: "text-destructive",
    warning: "text-warning-foreground",
  }[tone];
  return (
    <Card className="p-3">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={`text-2xl font-bold mt-1 ${cls}`}>{value}</p>
    </Card>
  );
}

function QueueTable({ rows, onInspect, onOpen }: { rows: QCOrder[]; onInspect: (o: QCOrder) => void; onOpen: (id: string) => void }) {
  if (!rows.length) return <EmptyState label="No orders pending QC." />;
  return (
    <div className="border rounded-md overflow-x-auto bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Order No</TableHead>
            <TableHead>Product</TableHead>
            <TableHead>Size</TableHead>
            <TableHead>Vendor</TableHead>
            <TableHead>SLA</TableHead>
            <TableHead>Days Waiting</TableHead>
            <TableHead>Execution</TableHead>
            <TableHead className="text-right">Action</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => {
            const tone = slaTone(slaDays(r.sla_deadline));
            const days = Math.floor((Date.now() - new Date(r.status_changed_at).getTime()) / 86400000);
            return (
              <TableRow key={r.id} className="cursor-pointer" onClick={() => onOpen(r.id)}>
                <TableCell className="font-mono font-semibold">{r.order_no}</TableCell>
                <TableCell>{r.product_name}</TableCell>
                <TableCell>{r.size ?? "—"}</TableCell>
                <TableCell>
                  {r.vendors?.prefix && (
                    <span className={`status-pill border ${vendorBadgeClass(r.vendors.prefix)}`}>
                      {r.vendors.prefix}
                    </span>
                  )}
                </TableCell>
                <TableCell><span className={`status-pill ${tone.className}`}>{tone.emoji} {tone.label}</span></TableCell>
                <TableCell>{days}d</TableCell>
                <TableCell className="text-xs text-muted-foreground">{r.execution ? EXECUTION_LABELS[r.execution] : "—"}</TableCell>
                <TableCell className="text-right">
                  <Button size="sm" onClick={(e) => { e.stopPropagation(); onInspect(r); }}>
                    Begin QC
                  </Button>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

function AlterationTable({
  rows,
  onOpen,
  onComplete,
}: {
  rows: QCOrder[];
  onOpen: (id: string) => void;
  onComplete: (o: QCOrder) => void;
}) {
  if (!rows.length) return <EmptyState label="Nothing in Alteration." />;
  return (
    <div className="border rounded-md overflow-x-auto bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Order No</TableHead>
            <TableHead>Product</TableHead>
            <TableHead>Size</TableHead>
            <TableHead>Issue</TableHead>
            <TableHead>Round</TableHead>
            <TableHead>Waiting Since</TableHead>
            <TableHead>Alt SLA</TableHead>
            <TableHead className="text-right">Action</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => {
            const since = new Date(r.status_changed_at);
            const hours = Math.floor((Date.now() - since.getTime()) / 3600000);
            const overdue = hours >= 24;
            return (
              <TableRow key={r.id} className="cursor-pointer" onClick={() => onOpen(r.id)}>
                <TableCell className="font-mono font-semibold">{r.order_no}</TableCell>
                <TableCell>{r.product_name}</TableCell>
                <TableCell>{r.size ?? "—"}</TableCell>
                <TableCell className="text-xs max-w-[260px] truncate">{r.notes ?? "—"}</TableCell>
                <TableCell>
                  <span className={`status-pill ${r.alteration_attempts >= 3 ? "bg-destructive/15 text-destructive" : "bg-muted text-foreground"}`}>
                    Round {r.alteration_attempts || 1}
                  </span>
                </TableCell>
                <TableCell>{hours}h</TableCell>
                <TableCell>
                  <span className={`status-pill ${overdue ? "bg-destructive/15 text-destructive" : "bg-success/15 text-success"}`}>
                    {overdue ? "🔴 Overdue" : "🟢 On time"}
                  </span>
                </TableCell>
                <TableCell className="text-right">
                  <Button
                    size="sm"
                    onClick={(e) => { e.stopPropagation(); onComplete(r); }}
                  >
                    <CheckCircle2 className="h-4 w-4" /> Complete → QC
                  </Button>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

function HistoryTable({ rows, onOpen }: { rows: QCResultRow[]; onOpen: (id: string) => void }) {
  if (!rows.length) return <EmptyState label="No QC history yet." />;
  return (
    <div className="border rounded-md overflow-x-auto bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Order</TableHead>
            <TableHead>Product</TableHead>
            <TableHead>Result</TableHead>
            <TableHead>Attempt</TableHead>
            <TableHead>Notes</TableHead>
            <TableHead>Inspected At</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.id} className="cursor-pointer" onClick={() => r.order_id && onOpen(r.order_id)}>
              <TableCell className="font-mono">{r.orders?.order_no ?? "—"}</TableCell>
              <TableCell>{r.orders?.product_name ?? "—"}</TableCell>
              <TableCell><ResultBadge r={r.result} /></TableCell>
              <TableCell>#{r.attempt_number}</TableCell>
              <TableCell className="text-xs max-w-[280px] truncate">{r.notes ?? "—"}</TableCell>
              <TableCell className="text-xs text-muted-foreground">{new Date(r.inspected_at).toLocaleString()}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function ResultBadge({ r }: { r: string | null }) {
  if (r === "pass") return <span className="status-pill bg-success/15 text-success">✅ Pass</span>;
  if (r === "correctable_fail") return <span className="status-pill bg-warning/20 text-warning-foreground">🔧 Correctable</span>;
  if (r === "non_correctable_fail") return <span className="status-pill bg-destructive/15 text-destructive">🔴 Non-Correctable</span>;
  return <span className="status-pill bg-muted text-muted-foreground">{r ?? "—"}</span>;
}

function EmptyState({ label }: { label: string }) {
  return (
    <div className="border rounded-md bg-card py-12 text-center text-sm text-muted-foreground">
      {label}
    </div>
  );
}
