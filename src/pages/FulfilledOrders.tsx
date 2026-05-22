import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/ComingSoon";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Calendar } from "@/components/ui/calendar";
import { OrderDrawer } from "@/components/orders/OrderDrawer";
import {
  CalendarIcon,
  Download,
  Loader2,
  ChevronUp,
  ChevronDown,
  Filter,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import { toast } from "sonner";

type Row = {
  id: string;
  order_no: string | null;
  original_order_no: string | null;
  product_name: string | null;
  size: string | null;
  qty: number;
  customer_name: string | null;
  source: string | null;
  state: string | null;
  shipped_date: string | null;
  tracking_number: string | null;
  carrier: string | null;
  total_value: number | null;
  current_status: string;
  customisation: string | null;
  payment_mode: string | null;
  customer_notes: string | null;
  vendor_id: string | null;
  style_id: string | null;
  vendors?: { name: string | null } | null;
  styles?: { name: string | null } | null;
};

const PAGE_SIZE = 50;

function MultiSelect({
  label,
  options,
  selected,
  onChange,
}: {
  label: string;
  options: string[];
  selected: string[];
  onChange: (v: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const toggle = (v: string) =>
    onChange(selected.includes(v) ? selected.filter((x) => x !== v) : [...selected, v]);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="h-9 justify-between min-w-[140px]">
          <span className="truncate">
            {label}
            {selected.length > 0 && (
              <Badge variant="secondary" className="ml-1.5 h-4 px-1 text-[10px]">
                {selected.length}
              </Badge>
            )}
          </span>
          <Filter className="h-3.5 w-3.5 opacity-60 ml-1" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-56 p-2 max-h-72 overflow-y-auto" align="start">
        {options.length === 0 ? (
          <div className="text-xs text-muted-foreground py-2">No options</div>
        ) : (
          <div className="space-y-1">
            {selected.length > 0 && (
              <Button
                size="sm"
                variant="ghost"
                className="w-full justify-start h-7 text-xs"
                onClick={() => onChange([])}
              >
                Clear
              </Button>
            )}
            {options.map((o) => (
              <label
                key={o}
                className="flex items-center gap-2 text-sm px-1.5 py-1 rounded hover:bg-muted cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={selected.includes(o)}
                  onChange={() => toggle(o)}
                  className="h-3.5 w-3.5"
                />
                <span className="truncate">{o}</span>
              </label>
            ))}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

function DateBtn({
  value,
  onChange,
  placeholder,
}: {
  value: Date | undefined;
  onChange: (d: Date | undefined) => void;
  placeholder: string;
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className={cn(
            "h-9 justify-start text-left font-normal min-w-[130px]",
            !value && "text-muted-foreground",
          )}
        >
          <CalendarIcon className="h-3.5 w-3.5 mr-1.5" />
          {value ? format(value, "dd MMM yyyy") : placeholder}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={value}
          onSelect={onChange}
          initialFocus
          className={cn("p-3 pointer-events-auto")}
        />
      </PopoverContent>
    </Popover>
  );
}

function startOf(d: Date) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}
function isoDate(d: Date) {
  return format(d, "yyyy-MM-dd");
}

const QUICK_RANGES = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "7d", label: "Last 7 Days" },
  { key: "30d", label: "Last 30 Days" },
  { key: "custom", label: "Custom" },
] as const;

export default function FulfilledOrders() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState<string | null>(null);

  const today = startOf(new Date());
  const default30 = new Date(today);
  default30.setDate(default30.getDate() - 30);

  const [quick, setQuick] = useState<string>("30d");
  const [from, setFrom] = useState<Date | undefined>(default30);
  const [to, setTo] = useState<Date | undefined>(today);
  const [search, setSearch] = useState("");
  const [sources, setSources] = useState<string[]>([]);
  const [vendors, setVendors] = useState<string[]>([]);
  const [styles, setStyles] = useState<string[]>([]);
  const [states, setStates] = useState<string[]>([]);
  const [couriers, setCouriers] = useState<string[]>([]);
  const [tracking, setTracking] = useState<"all" | "yes" | "no">("all");
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ key: keyof Row | "vendor" | "style"; dir: "asc" | "desc" }>(
    { key: "shipped_date", dir: "desc" },
  );

  const applyQuick = (k: string) => {
    setQuick(k);
    const t = startOf(new Date());
    if (k === "today") {
      setFrom(t);
      setTo(t);
    } else if (k === "yesterday") {
      const y = new Date(t);
      y.setDate(y.getDate() - 1);
      setFrom(y);
      setTo(y);
    } else if (k === "7d") {
      const f = new Date(t);
      f.setDate(f.getDate() - 7);
      setFrom(f);
      setTo(t);
    } else if (k === "30d") {
      const f = new Date(t);
      f.setDate(f.getDate() - 30);
      setFrom(f);
      setTo(t);
    }
  };

  const load = async () => {
    setLoading(true);
    let q = supabase
      .from("orders")
      .select(
        "id, order_no, original_order_no, product_name, size, qty, customer_name, source, state, shipped_date, tracking_number, carrier, total_value, current_status, customisation, payment_mode, customer_notes, vendor_id, style_id, vendors(name), styles(name)",
      )
      .in("current_status", ["dispatched", "delivered"])
      .order("shipped_date", { ascending: false })
      .limit(2000);

    if (from) q = q.gte("shipped_date", isoDate(from));
    if (to) q = q.lte("shipped_date", isoDate(to));

    const { data, error } = await q;
    if (error) {
      toast.error(error.message);
      setLoading(false);
      return;
    }
    setRows((data as any) || []);
    setLoading(false);
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from?.getTime(), to?.getTime()]);

  // Derived options
  const opts = useMemo(() => {
    const s = new Set<string>();
    const v = new Set<string>();
    const st = new Set<string>();
    const stt = new Set<string>();
    const c = new Set<string>();
    rows.forEach((r) => {
      if (r.source) s.add(r.source);
      if (r.vendors?.name) v.add(r.vendors.name);
      if (r.styles?.name) st.add(r.styles.name);
      if (r.state) stt.add(r.state);
      if (r.carrier) c.add(r.carrier);
    });
    const sortArr = (a: Set<string>) => Array.from(a).sort();
    return {
      sources: sortArr(s),
      vendors: sortArr(v),
      styles: sortArr(st),
      states: sortArr(stt),
      couriers: sortArr(c),
    };
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (sources.length && !sources.includes(r.source ?? "")) return false;
      if (vendors.length && !vendors.includes(r.vendors?.name ?? "")) return false;
      if (styles.length && !styles.includes(r.styles?.name ?? "")) return false;
      if (states.length && !states.includes(r.state ?? "")) return false;
      if (couriers.length && !couriers.includes(r.carrier ?? "")) return false;
      if (tracking === "yes" && !r.tracking_number) return false;
      if (tracking === "no" && r.tracking_number) return false;
      if (q) {
        const hay = [
          r.order_no,
          r.original_order_no,
          r.product_name,
          r.customer_name,
          r.tracking_number,
          r.styles?.name,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, sources, vendors, styles, states, couriers, tracking, search]);

  const sorted = useMemo(() => {
    const arr = [...filtered];
    const key = sort.key;
    const dir = sort.dir === "asc" ? 1 : -1;
    arr.sort((a, b) => {
      const av =
        key === "vendor"
          ? a.vendors?.name ?? ""
          : key === "style"
            ? a.styles?.name ?? ""
            : ((a as any)[key] ?? "");
      const bv =
        key === "vendor"
          ? b.vendors?.name ?? ""
          : key === "style"
            ? b.styles?.name ?? ""
            : ((b as any)[key] ?? "");
      if (av < bv) return -1 * dir;
      if (av > bv) return 1 * dir;
      return 0;
    });
    return arr;
  }, [filtered, sort]);

  const paged = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));

  // KPIs
  const kpis = useMemo(() => {
    const todayIso = isoDate(today);
    const weekStart = new Date(today);
    weekStart.setDate(weekStart.getDate() - 7);
    const weekIso = isoDate(weekStart);

    const total = filtered.length;
    const totalValue = filtered.reduce((s, r) => s + Number(r.total_value || 0), 0);
    const todays = filtered.filter((r) => r.shipped_date === todayIso).length;
    const week = filtered.filter((r) => r.shipped_date && r.shipped_date >= weekIso).length;
    const aov = total ? totalValue / total : 0;
    return { total, totalValue, todays, week, aov };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtered]);

  const toggleSort = (k: typeof sort.key) => {
    setSort((s) => (s.key === k ? { key: k, dir: s.dir === "asc" ? "desc" : "asc" } : { key: k, dir: "desc" }));
  };

  const SortHead = ({ k, children }: { k: typeof sort.key; children: React.ReactNode }) => (
    <TableHead
      className="cursor-pointer select-none whitespace-nowrap"
      onClick={() => toggleSort(k)}
    >
      <span className="inline-flex items-center gap-1">
        {children}
        {sort.key === k &&
          (sort.dir === "asc" ? (
            <ChevronUp className="h-3 w-3" />
          ) : (
            <ChevronDown className="h-3 w-3" />
          ))}
      </span>
    </TableHead>
  );

  const setQuickButton = (preset: string) => {
    if (preset === "today") {
      applyQuick("today");
    } else if (preset === "week") {
      applyQuick("7d");
    } else if (preset === "missing_tracking") {
      setTracking("no");
    } else {
      // source filter
      const src = preset;
      setSources([src]);
    }
  };

  const exportCSV = () => {
    const headers = [
      "order_number",
      "product_name",
      "style_name",
      "size",
      "qty",
      "customer_name",
      "ekanta_price",
      "total_value",
      "order_date",
      "shipping_date",
      "source",
      "state",
      "tracking_id",
      "courier_name",
      "customisations",
      "payment_mode",
      "vendor_name",
      "customernotes",
    ];
    const escape = (v: any) => {
      const s = v == null ? "" : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [headers.join(",")];
    filtered.forEach((r) => {
      lines.push(
        [
          r.order_no,
          r.product_name,
          r.styles?.name,
          r.size,
          r.qty,
          r.customer_name,
          r.total_value,
          r.total_value,
          "",
          r.shipped_date,
          r.source,
          r.state,
          r.tracking_number,
          r.carrier,
          r.customisation,
          r.payment_mode,
          r.vendors?.name,
          r.customer_notes,
        ]
          .map(escape)
          .join(","),
      );
    });
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `fulfilled-orders-${isoDate(new Date())}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${filtered.length} orders`);
  };

  return (
    <div className="p-4 md:p-6 max-w-[1400px] mx-auto">
      <div className="flex items-start justify-between gap-3 flex-wrap mb-4">
        <PageHeader
          title="Fulfilled Orders"
          description="Shipped & delivered orders with KPIs, filters, and Primary Software export."
        />
        <Button onClick={exportCSV} className="shrink-0">
          <Download className="h-4 w-4 mr-1.5" /> Export for Primary Software
        </Button>
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-2 mb-4">
        <Kpi label="Total Fulfilled" value={kpis.total.toLocaleString()} />
        <Kpi label="Total Value" value={`₹${Math.round(kpis.totalValue).toLocaleString()}`} />
        <Kpi label="Today's Shipments" value={kpis.todays.toLocaleString()} />
        <Kpi label="This Week" value={kpis.week.toLocaleString()} />
        <Kpi label="Avg Order Value" value={`₹${Math.round(kpis.aov).toLocaleString()}`} />
      </div>

      {/* Filters */}
      <Card className="p-3 mb-3">
        <div className="flex flex-wrap items-center gap-2">
          <Select value={quick} onValueChange={applyQuick}>
            <SelectTrigger className="h-9 w-[140px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {QUICK_RANGES.map((r) => (
                <SelectItem key={r.key} value={r.key}>
                  {r.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <DateBtn
            value={from}
            onChange={(d) => {
              setFrom(d);
              setQuick("custom");
            }}
            placeholder="From"
          />
          <span className="text-xs text-muted-foreground">to</span>
          <DateBtn
            value={to}
            onChange={(d) => {
              setTo(d);
              setQuick("custom");
            }}
            placeholder="To"
          />

          <MultiSelect label="Source" options={opts.sources} selected={sources} onChange={setSources} />
          <MultiSelect label="Vendor" options={opts.vendors} selected={vendors} onChange={setVendors} />
          <MultiSelect label="Style" options={opts.styles} selected={styles} onChange={setStyles} />
          <MultiSelect label="State" options={opts.states} selected={states} onChange={setStates} />
          <MultiSelect label="Courier" options={opts.couriers} selected={couriers} onChange={setCouriers} />

          <Select value={tracking} onValueChange={(v: any) => setTracking(v)}>
            <SelectTrigger className="h-9 w-[150px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tracking: All</SelectItem>
              <SelectItem value="yes">Has Tracking</SelectItem>
              <SelectItem value="no">Missing Tracking</SelectItem>
            </SelectContent>
          </Select>

          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order, customer, tracking…"
            className="h-9 w-[220px] ml-auto"
          />
        </div>

        {/* Quick filter chips */}
        <div className="flex flex-wrap gap-1.5 mt-3">
          {[
            { k: "today", label: "Today's Shipments" },
            { k: "week", label: "This Week" },
            { k: "missing_tracking", label: "Missing Tracking ID" },
            { k: "Website", label: "Website" },
            { k: "Shobitam", label: "Shobitam" },
            { k: "Tamara", label: "Tamara" },
            { k: "Nykaa", label: "Nykaa" },
          ].map((b) => (
            <Button
              key={b.k}
              variant="outline"
              size="sm"
              className="h-7 text-xs"
              onClick={() => setQuickButton(b.k)}
            >
              {b.label}
            </Button>
          ))}
          {(sources.length ||
            vendors.length ||
            styles.length ||
            states.length ||
            couriers.length ||
            tracking !== "all" ||
            search) && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 text-xs"
              onClick={() => {
                setSources([]);
                setVendors([]);
                setStyles([]);
                setStates([]);
                setCouriers([]);
                setTracking("all");
                setSearch("");
              }}
            >
              Clear all filters
            </Button>
          )}
        </div>
      </Card>

      {/* Table */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <SortHead k="order_no">Order No</SortHead>
                <SortHead k="style">Style</SortHead>
                <SortHead k="size">Size</SortHead>
                <SortHead k="qty">Qty</SortHead>
                <SortHead k="customer_name">Customer</SortHead>
                <SortHead k="source">Source</SortHead>
                <SortHead k="vendor">Vendor</SortHead>
                <SortHead k="shipped_date">Shipped</SortHead>
                <TableHead>Tracking</TableHead>
                <SortHead k="carrier">Courier</SortHead>
                <SortHead k="state">State</SortHead>
                <SortHead k="total_value">Total ₹</SortHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={12} className="text-center py-10">
                    <Loader2 className="h-5 w-5 animate-spin inline" />
                  </TableCell>
                </TableRow>
              ) : paged.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={12} className="text-center py-10 text-muted-foreground">
                    No fulfilled orders match the current filters.
                  </TableCell>
                </TableRow>
              ) : (
                paged.map((r) => (
                  <TableRow
                    key={r.id}
                    className="cursor-pointer hover:bg-muted/40"
                    onClick={() => setOpenId(r.id)}
                  >
                    <TableCell className="font-mono text-xs">{r.order_no ?? "—"}</TableCell>
                    <TableCell className="text-xs">{r.styles?.name ?? "—"}</TableCell>
                    <TableCell className="text-xs">{r.size ?? "—"}</TableCell>
                    <TableCell className="text-xs">{r.qty}</TableCell>
                    <TableCell className="text-xs">{r.customer_name ?? "—"}</TableCell>
                    <TableCell className="text-xs">{r.source ?? "—"}</TableCell>
                    <TableCell className="text-xs">{r.vendors?.name ?? "—"}</TableCell>
                    <TableCell className="text-xs">{r.shipped_date ?? "—"}</TableCell>
                    <TableCell className="font-mono text-[11px]">
                      {r.tracking_number ?? <span className="text-destructive">missing</span>}
                    </TableCell>
                    <TableCell className="text-xs">{r.carrier ?? "—"}</TableCell>
                    <TableCell className="text-xs">{r.state ?? "—"}</TableCell>
                    <TableCell className="text-xs">
                      ₹{Number(r.total_value || 0).toLocaleString()}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
        {sorted.length > PAGE_SIZE && (
          <div className="flex items-center justify-between p-3 border-t text-xs">
            <span className="text-muted-foreground">
              Showing {(page - 1) * PAGE_SIZE + 1}-{Math.min(page * PAGE_SIZE, sorted.length)} of{" "}
              {sorted.length}
            </span>
            <div className="flex gap-1">
              <Button
                variant="outline"
                size="sm"
                disabled={page === 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Prev
              </Button>
              <span className="px-2 self-center">
                {page} / {totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </Card>

      <OrderDrawer orderId={openId} onClose={() => setOpenId(null)} onChanged={load} />
    </div>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <Card className="p-3">
      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="text-xl font-semibold mt-1">{value}</div>
    </Card>
  );
}
