import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { PageHeader } from "@/components/ComingSoon";
import { Loader2, Search, AlertTriangle, ChevronDown, ChevronRight, Printer, ArrowRight, LayoutGrid, List as ListIcon } from "lucide-react";
import { toast } from "sonner";
import {
  STATUS_LABELS, STATUS_ORDER, EXECUTION_LABELS,
  vendorBadgeClass, slaDays, slaTone, daysInStatus, dwellTone,
  type OrderStatus, type ExecutionMode,
} from "@/lib/orderStatus";
import { StatusPill } from "@/components/orders/StatusPill";
import { PriorityPill } from "@/components/orders/PriorityPill";
import { PRIORITY_RANK, type OrderPriority } from "@/lib/priority";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { OrderDrawer } from "@/components/orders/OrderDrawer";
import { printLabels } from "@/components/orders/QRLabel";
import { useAuth } from "@/contexts/AuthContext";

interface BoardOrder {
  id: string;
  order_no: string;
  original_order_no: string | null;
  product_name: string;
  size: string | null;
  customisation: string | null;
  execution: ExecutionMode | null;
  current_status: OrderStatus;
  priority: OrderPriority | null;
  sla_deadline: string | null;
  status_changed_at: string;
  hold_active: boolean;
  worker_assigned: string | null;
  vendor_id: string | null;
  vendors?: { name: string; prefix: string } | null;
}

const DONE_STATUSES: OrderStatus[] = [
  "finishing_packing",
  "finishing_done_awaiting_siblings",
  "packed_ready",
  "dispatched",
  "delivered",
];

function siblingKey(o: { original_order_no: string | null; order_no: string }): string {
  return (o.original_order_no || o.order_no || "").trim();
}

const COLUMN_ORDER = STATUS_ORDER; // 10 columns

export default function Production() {
  const { isAdmin, roles } = useAuth();
  const isPM = isAdmin || roles.includes("production_manager");
  const [params, setParams] = useSearchParams();
  const [rows, setRows] = useState<BoardOrder[]>([]);
  const [vendors, setVendors] = useState<{ id: string; name: string }[]>([]);
  const [workers, setWorkers] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<"kanban" | "list">("kanban");
  const [search, setSearch] = useState("");
  const [vendorFilter, setVendorFilter] = useState("all");
  const [execFilter, setExecFilter] = useState("all");
  const [workerFilter, setWorkerFilter] = useState("all");
  const [slaFilter, setSlaFilter] = useState("all");
  const [sortMode, setSortMode] = useState<"recent" | "order_no" | "priority" | "sla">("recent");
  const [openId, setOpenId] = useState<string | null>(params.get("open"));
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  useEffect(() => {
    void load();
  }, []);

  useEffect(() => {
    const o = params.get("open");
    if (o) setOpenId(o);
  }, [params]);

  async function load() {
    setLoading(true);
    const [oRes, vRes, wRes] = await Promise.all([
      supabase
        .from("orders")
        .select("id, order_no, original_order_no, product_name, size, customisation, execution, current_status, priority, sla_deadline, status_changed_at, hold_active, worker_assigned, vendor_id, vendors(name, prefix)")
        .order("status_changed_at", { ascending: false })
        .limit(2000),
      supabase.from("vendors").select("id, name").order("name"),
      supabase.from("workers").select("id, name").order("name"),
    ]);
    if (oRes.error) toast.error(oRes.error.message);
    setRows((oRes.data ?? []) as unknown as BoardOrder[]);
    setVendors(vRes.data ?? []);
    setWorkers(wRes.data ?? []);
    setLoading(false);
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((o) => {
      if (q && !o.order_no.toLowerCase().includes(q) && !o.product_name?.toLowerCase().includes(q)) return false;
      if (vendorFilter !== "all" && o.vendor_id !== vendorFilter) return false;
      if (execFilter !== "all" && o.execution !== execFilter) return false;
      if (workerFilter !== "all" && o.worker_assigned !== workerFilter) return false;
      if (slaFilter !== "all") {
        const d = slaDays(o.sla_deadline);
        if (slaFilter === "breached" && (d === null || d >= 0)) return false;
        if (slaFilter === "at_risk" && (d === null || d < 0 || d > 2)) return false;
        if (slaFilter === "on_track" && (d === null || d <= 2)) return false;
      }
      return true;
    });
  }, [rows, search, vendorFilter, execFilter, workerFilter, slaFilter]);

  // Sibling stats: { siblingKey: { total, done, ids } }
  const siblingStats = useMemo(() => {
    const m = new Map<string, { total: number; done: number }>();
    for (const o of rows) {
      const k = siblingKey(o);
      if (!k) continue;
      const cur = m.get(k) ?? { total: 0, done: 0 };
      cur.total += 1;
      if (DONE_STATUSES.includes(o.current_status)) cur.done += 1;
      m.set(k, cur);
    }
    return m;
  }, [rows]);

  function sortRows(arr: BoardOrder[]): BoardOrder[] {
    const a = [...arr];
    switch (sortMode) {
      case "order_no":
        a.sort((x, y) => (x.order_no ?? "").localeCompare(y.order_no ?? "", undefined, { numeric: true }));
        break;
      case "priority":
        a.sort((x, y) => {
          const pr =
            PRIORITY_RANK[(x.priority ?? "normal") as OrderPriority] -
            PRIORITY_RANK[(y.priority ?? "normal") as OrderPriority];
          if (pr !== 0) return pr;
          return (x.sla_deadline ?? "9999-12-31").localeCompare(y.sla_deadline ?? "9999-12-31");
        });
        break;
      case "sla":
        a.sort((x, y) =>
          (x.sla_deadline ?? "9999-12-31").localeCompare(y.sla_deadline ?? "9999-12-31")
        );
        break;
      default:
        a.sort((x, y) => (y.status_changed_at ?? "").localeCompare(x.status_changed_at ?? ""));
    }
    return a;
  }

  const sortedFiltered = useMemo(() => sortRows(filtered), [filtered, sortMode]);

  const grouped = useMemo(() => {
    const g: Record<string, BoardOrder[]> = {};
    for (const s of COLUMN_ORDER) g[s] = [];
    for (const o of sortedFiltered) {
      if (g[o.current_status]) g[o.current_status].push(o);
    }
    return g;
  }, [sortedFiltered]);

  function toggleSel(id: string) {
    setSelected((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  }
  function clearSel() { setSelected(new Set()); }

  async function bulkAdvance(target: OrderStatus) {
    const ids = Array.from(selected);
    if (!ids.length) return;
    const { error } = await supabase.from("orders").update({ current_status: target }).in("id", ids);
    if (error) return toast.error(error.message);
    toast.success(`${ids.length} orders → ${STATUS_LABELS[target]}`);
    clearSel();
    void load();
  }

  async function bulkPrint() {
    const ids = Array.from(selected);
    const list = rows.filter((r) => ids.includes(r.id));
    await printLabels(list);
  }

  function openDrawer(id: string) {
    setOpenId(id);
    const np = new URLSearchParams(params); np.set("open", id); setParams(np, { replace: true });
  }
  function closeDrawer() {
    setOpenId(null);
    const np = new URLSearchParams(params); np.delete("open"); setParams(np, { replace: true });
  }

  return (
    <div className="p-4 md:p-6 max-w-[1600px] mx-auto">
      <PageHeader
        title="Production Board"
        description="Live status of every order across the floor"
        action={
          <div className="inline-flex bg-muted rounded-md p-0.5">
            <Button
              variant={view === "kanban" ? "default" : "ghost"} size="sm"
              onClick={() => setView("kanban")}
            >
              <LayoutGrid className="h-4 w-4" /> Kanban
            </Button>
            <Button
              variant={view === "list" ? "default" : "ghost"} size="sm"
              onClick={() => setView("list")}
            >
              <ListIcon className="h-4 w-4" /> List
            </Button>
          </div>
        }
      />

      {/* Filters bar */}
      <div className="flex flex-wrap gap-2 mb-4">
        <div className="relative flex-1 min-w-[180px] max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order or product…"
            className="pl-9"
          />
        </div>
        <FilterSelect value={vendorFilter} onChange={setVendorFilter} placeholder="Vendor"
          options={[{ v: "all", l: "All vendors" }, ...vendors.map((v) => ({ v: v.id, l: v.name }))]} />
        <FilterSelect value={execFilter} onChange={setExecFilter} placeholder="Execution"
          options={[{ v: "all", l: "All execution" }, ...Object.entries(EXECUTION_LABELS).map(([v, l]) => ({ v, l }))]} />
        <FilterSelect value={workerFilter} onChange={setWorkerFilter} placeholder="Worker"
          options={[{ v: "all", l: "All workers" }, ...workers.map((w) => ({ v: w.id, l: w.name }))]} />
        <FilterSelect value={slaFilter} onChange={setSlaFilter} placeholder="SLA"
          options={[
            { v: "all", l: "All SLA" },
            { v: "on_track", l: "🟢 On Track" },
            { v: "at_risk", l: "🟡 At Risk" },
            { v: "breached", l: "🔴 Breached" },
          ]} />
        <FilterSelect value={sortMode} onChange={(v) => setSortMode(v as typeof sortMode)} placeholder="Sort"
          options={[
            { v: "recent", l: "Sort: Most recent" },
            { v: "order_no", l: "Sort: Order No" },
            { v: "priority", l: "Sort: Priority" },
            { v: "sla", l: "Sort: SLA Deadline" },
          ]} />
      </div>

      {/* Bulk action bar */}
      {selected.size > 0 && (
        <div className="sticky top-14 z-20 mb-3 flex flex-wrap items-center gap-2 bg-primary text-primary-foreground p-2 rounded-md shadow">
          <span className="text-sm font-medium">{selected.size} selected</span>
          <span className="flex-1" />
          <Button size="sm" variant="secondary" onClick={bulkPrint}>
            <Printer className="h-4 w-4" /> Print QR
          </Button>
          {isPM && (
            <Select onValueChange={(v) => void bulkAdvance(v as OrderStatus)}>
              <SelectTrigger className="w-[200px] bg-secondary text-secondary-foreground"><SelectValue placeholder="Bulk update status…" /></SelectTrigger>
              <SelectContent>
                {STATUS_ORDER.map((s) => (
                  <SelectItem key={s} value={s}>→ {STATUS_LABELS[s]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Button size="sm" variant="ghost" className="text-primary-foreground" onClick={clearSel}>Clear</Button>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-10">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      ) : view === "kanban" ? (
        <KanbanView
          grouped={grouped}
          collapsed={collapsed}
          setCollapsed={setCollapsed}
          onOpen={openDrawer}
          siblingStats={siblingStats}
        />
      ) : (
        <ListView
          rows={sortedFiltered} workers={workers}
          selected={selected} toggle={toggleSel}
          onOpen={openDrawer} canSelect={isPM}
          siblingStats={siblingStats}
        />
      )}

      <OrderDrawer
        orderId={openId}
        onClose={closeDrawer}
        onChanged={load}
      />
    </div>
  );
}

/* -------- Kanban -------- */

function KanbanView({
  grouped, collapsed, setCollapsed, onOpen, siblingStats,
}: {
  grouped: Record<string, BoardOrder[]>;
  collapsed: Record<string, boolean>;
  setCollapsed: (v: Record<string, boolean>) => void;
  onOpen: (id: string) => void;
  siblingStats: Map<string, { total: number; done: number }>;
}) {
  return (
    <>
      {/* Desktop: horizontal columns */}
      <div className="hidden md:flex gap-3 overflow-x-auto pb-3">
        {COLUMN_ORDER.map((s) => (
          <div key={s} className="w-72 shrink-0 bg-muted/40 rounded-lg flex flex-col">
            <div className="px-3 py-2 border-b border-border flex items-center justify-between sticky top-0 bg-muted/40 backdrop-blur z-10">
              <span className="text-xs font-semibold uppercase tracking-wide text-primary">
                {STATUS_LABELS[s]}
              </span>
              <span className="text-xs font-medium bg-card px-2 py-0.5 rounded-full">
                {grouped[s].length}
              </span>
            </div>
            <div className="p-2 space-y-2 flex-1 overflow-y-auto max-h-[calc(100vh-300px)]">
              {grouped[s].length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-6">—</p>
              ) : (
                grouped[s].map((o) => (
                  <OrderCard key={o.id} o={o} onOpen={onOpen} siblingStats={siblingStats} />
                ))
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Mobile: vertical collapsible */}
      <div className="md:hidden space-y-2">
        {COLUMN_ORDER.map((s) => {
          const isCol = collapsed[s] !== false; // default collapsed except first
          const open = !isCol;
          return (
            <div key={s} className="bg-card border rounded-lg overflow-hidden">
              <button
                onClick={() => setCollapsed({ ...collapsed, [s]: open })}
                className="w-full flex items-center justify-between p-3 text-left"
              >
                <div className="flex items-center gap-2">
                  {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                  <StatusPill status={s} size="md" />
                </div>
                <span className="text-xs font-medium bg-muted px-2 py-0.5 rounded-full">
                  {grouped[s].length}
                </span>
              </button>
              {open && (
                <div className="p-2 space-y-2 border-t bg-muted/30">
                  {grouped[s].length === 0 ? (
                    <p className="text-xs text-muted-foreground text-center py-4">No orders</p>
                  ) : (
                    grouped[s].map((o) => (
                      <OrderCard key={o.id} o={o} onOpen={onOpen} siblingStats={siblingStats} />
                    ))
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

function SiblingBadge({
  o, siblingStats,
}: {
  o: Pick<BoardOrder, "original_order_no" | "order_no">;
  siblingStats: Map<string, { total: number; done: number }>;
}) {
  const k = siblingKey(o);
  const s = k ? siblingStats.get(k) : undefined;
  if (!s || s.total <= 1) return null;
  const allDone = s.done === s.total;
  return (
    <span
      className={`status-pill text-[10px] ${
        allDone ? "bg-success/20 text-success-foreground" : "bg-primary/10 text-primary"
      }`}
      title={`${s.done} of ${s.total} sibling pieces complete`}
    >
      🧩 [{s.done}/{s.total} done]
    </span>
  );
}

function OrderCard({
  o, onOpen, siblingStats,
}: {
  o: BoardOrder;
  onOpen: (id: string) => void;
  siblingStats: Map<string, { total: number; done: number }>;
}) {
  const days = slaDays(o.sla_deadline);
  const tone = slaTone(days);
  const dwell = daysInStatus(o.status_changed_at);
  const pr = (o.priority ?? "normal") as OrderPriority;
  const accent =
    pr === "urgent"
      ? "border-l-2 border-l-destructive"
      : pr === "high"
      ? "border-l-2 border-l-warning"
      : "";
  return (
    <button
      onClick={() => onOpen(o.id)}
      className={`w-full text-left bg-card border rounded-md p-2.5 hover:shadow-md transition-shadow ${accent}`}
    >
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className="font-mono font-bold text-sm text-primary">{o.order_no}</span>
        <div className="flex items-center gap-1">
          <PriorityPill priority={pr} showLabel={false} />
          {o.vendors?.prefix && (
            <span className={`status-pill border text-[10px] ${vendorBadgeClass(o.vendors.prefix)}`}>
              {o.vendors.prefix}
            </span>
          )}
        </div>
      </div>
      <div className="text-xs font-medium line-clamp-1">{o.product_name}</div>
      <div className="text-[11px] text-muted-foreground mt-0.5">Size: {o.size ?? "—"}</div>
      <div className="flex flex-wrap items-center gap-1.5 mt-2">
        <span className={`status-pill text-[10px] ${tone.className}`}>
          {tone.emoji} {tone.label}
        </span>
        <span className={`text-[10px] ${dwellTone(dwell)}`}>{dwell}d in stage</span>
        <SiblingBadge o={o} siblingStats={siblingStats} />
        {o.customisation && (
          <span className="text-warning-foreground" title={o.customisation}>
            <AlertTriangle className="h-3 w-3 inline" />
          </span>
        )}
        {o.hold_active && (
          <span className="status-pill text-[10px] bg-destructive/15 text-destructive animate-pulse">
            🔴 ON HOLD
          </span>
        )}
      </div>
    </button>
  );
}

/* -------- List -------- */

function ListView({
  rows, workers, selected, toggle, onOpen, canSelect, siblingStats,
}: {
  rows: BoardOrder[];
  workers: { id: string; name: string }[];
  selected: Set<string>;
  toggle: (id: string) => void;
  onOpen: (id: string) => void;
  canSelect: boolean;
  siblingStats: Map<string, { total: number; done: number }>;
}) {
  const wmap = Object.fromEntries(workers.map((w) => [w.id, w.name]));
  const totalCols = canSelect ? 12 : 11;
  return (
    <div className="rounded-lg border bg-card overflow-x-auto max-h-[calc(100vh-260px)] relative">
      <Table>
        <TableHeader className="sticky top-0 z-10 bg-card shadow-[inset_0_-1px_0_hsl(var(--border))]">
          <TableRow>
            {canSelect && <TableHead className="w-8"></TableHead>}
            <TableHead>Order No</TableHead>
            <TableHead>Priority</TableHead>
            <TableHead>Product</TableHead>
            <TableHead>Size</TableHead>
            <TableHead>Vendor</TableHead>
            <TableHead>Execution</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Worker</TableHead>
            <TableHead>Status Since</TableHead>
            <TableHead>SLA</TableHead>
            <TableHead>Hold</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={totalCols} className="text-center py-12 text-muted-foreground">
                No orders match these filters.
              </TableCell>
            </TableRow>
          ) : (
            rows.map((o) => {
              const days = slaDays(o.sla_deadline);
              const tone = slaTone(days);
              const dwell = daysInStatus(o.status_changed_at);
              const pr = (o.priority ?? "normal") as OrderPriority;
              const accent =
                pr === "urgent"
                  ? "border-l-2 border-l-destructive"
                  : pr === "high"
                  ? "border-l-2 border-l-warning"
                  : "";
              return (
                <TableRow
                  key={o.id}
                  className={`cursor-pointer hover:bg-muted/40 ${accent}`}
                  onClick={() => onOpen(o.id)}
                >
                  {canSelect && (
                    <TableCell onClick={(e) => e.stopPropagation()}>
                      <Checkbox checked={selected.has(o.id)} onCheckedChange={() => toggle(o.id)} />
                    </TableCell>
                  )}
                  <TableCell className="font-mono text-xs font-semibold text-primary">
                    <div className="flex items-center gap-1.5">
                      <span>{o.order_no}</span>
                      <SiblingBadge o={o} siblingStats={siblingStats} />
                    </div>
                  </TableCell>
                  <TableCell><PriorityPill priority={pr} /></TableCell>
                  <TableCell className="font-medium">{o.product_name}</TableCell>
                  <TableCell>{o.size ?? "—"}</TableCell>
                  <TableCell>
                    {o.vendors && (
                      <span className={`status-pill border text-[10px] ${vendorBadgeClass(o.vendors.prefix)}`}>
                        {o.vendors.prefix} · {o.vendors.name}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-xs">{o.execution ? EXECUTION_LABELS[o.execution] : "—"}</TableCell>
                  <TableCell>
                    <StatusPill status={o.current_status} />
                  </TableCell>
                  <TableCell className="text-xs">{o.worker_assigned ? wmap[o.worker_assigned] ?? "—" : "—"}</TableCell>
                  <TableCell className={`text-xs ${dwellTone(dwell)}`}>{dwell}d</TableCell>
                  <TableCell><span className={`status-pill ${tone.className}`}>{tone.emoji} {tone.label}</span></TableCell>
                  <TableCell>
                    {o.hold_active ? (
                      <span className="status-pill bg-destructive/15 text-destructive animate-pulse">ON HOLD</span>
                    ) : (
                      <span className="text-muted-foreground text-xs">—</span>
                    )}
                  </TableCell>
                </TableRow>
              );
            })
          )}
        </TableBody>
      </Table>
    </div>
  );
}

function FilterSelect({
  value, onChange, placeholder, options,
}: {
  value: string; onChange: (v: string) => void; placeholder: string;
  options: { v: string; l: string }[];
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="w-[160px]"><SelectValue placeholder={placeholder} /></SelectTrigger>
      <SelectContent className="max-h-72">
        {options.map((o) => (
          <SelectItem key={o.v} value={o.v}>{o.l}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
