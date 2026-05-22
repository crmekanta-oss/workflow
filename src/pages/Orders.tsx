import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { PageHeader } from "@/components/ComingSoon";
import { Loader2, Upload, Download, AlertTriangle, Search, MoreVertical, Trash2, Eye } from "lucide-react";
import { toast } from "sonner";
import {
  STATUS_LABELS,
  EXECUTION_LABELS,
  POD_LABELS,
  slaDays,
  slaTone,
  type OrderStatus,
  type ExecutionMode,
  type PodType,
} from "@/lib/orderStatus";
import { StatusPill } from "@/components/orders/StatusPill";
import { PriorityPill } from "@/components/orders/PriorityPill";
import { PRIORITY_LABELS, PRIORITY_RANK, type OrderPriority } from "@/lib/priority";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { OrderDrawer } from "@/components/orders/OrderDrawer";
import { ImportWizard } from "@/components/orders/ImportWizard";
import { ORDER_COLS_BASE } from "@/lib/orderColumns";
import { useAuth } from "@/contexts/AuthContext";
import { deleteOrdersCascade } from "@/lib/deleteOrder";
import * as XLSX from "xlsx";

interface OrderRow {
  id: string;
  order_no: string;
  product_name: string;
  size: string | null;
  customisation: string | null;
  execution: ExecutionMode | null;
  pod: PodType | null;
  current_status: OrderStatus;
  priority: OrderPriority | null;
  sla_deadline: string | null;
  order_date: string | null;
  imported_at: string;
  vendor_id: string | null;
  vendors?: { name: string; prefix: string } | null;
}

export default function Orders() {
  const { isAdmin } = useAuth();
  const [rows, setRows] = useState<OrderRow[]>([]);
  const [vendors, setVendors] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [vendorFilter, setVendorFilter] = useState<string>("all");
  const [execFilter, setExecFilter] = useState<string>("all");
  const [podFilter, setPodFilter] = useState<string>("all");
  const [priorityFilter, setPriorityFilter] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ key: string; dir: "asc" | "desc" }>({
    key: "imported_at",
    dir: "desc",
  });
  const [openId, setOpenId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [deleteTarget, setDeleteTarget] = useState<OrderRow | null>(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    void load();
  }, []);

  async function load() {
    setLoading(true);
    const [oRes, vRes] = await Promise.all([
      supabase
        .from("orders")
        .select(`${ORDER_COLS_BASE}, vendors(name, prefix)`)
        .order("imported_at", { ascending: false })
        .limit(2000),
      supabase.from("vendors").select("id, name").order("name"),
    ]);
    if (oRes.error) toast.error(oRes.error.message);
    setRows((oRes.data ?? []) as unknown as OrderRow[]);
    setVendors(vRes.data ?? []);
    setLoading(false);
  }

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let r = rows;
    if (q) {
      r = r.filter(
        (o) =>
          o.order_no?.toLowerCase().includes(q) ||
          o.product_name?.toLowerCase().includes(q) ||
          o.vendors?.name.toLowerCase().includes(q)
      );
    }
    if (statusFilter !== "all") r = r.filter((o) => o.current_status === statusFilter);
    if (vendorFilter !== "all") r = r.filter((o) => o.vendor_id === vendorFilter);
    if (execFilter !== "all") r = r.filter((o) => o.execution === execFilter);
    if (podFilter !== "all") r = r.filter((o) => o.pod === podFilter);
    if (priorityFilter !== "all")
      r = r.filter((o) => (o.priority ?? "normal") === priorityFilter);

    const get = (o: OrderRow): string | number => {
      switch (sort.key) {
        case "order_no":
          return o.order_no ?? "";
        case "product_name":
          return o.product_name ?? "";
        case "vendor":
          return o.vendors?.name ?? "";
        case "sla":
          return o.sla_deadline ?? "9999-12-31";
        case "order_date":
          return o.order_date ?? "";
        case "priority":
          return PRIORITY_RANK[(o.priority ?? "normal") as OrderPriority];
        default:
          return o.imported_at;
      }
    };
    return [...r].sort((a, b) => {
      const av = get(a);
      const bv = get(b);
      if (av < bv) return sort.dir === "asc" ? -1 : 1;
      if (av > bv) return sort.dir === "asc" ? 1 : -1;
      return 0;
    });
  }, [rows, search, statusFilter, vendorFilter, execFilter, podFilter, priorityFilter, sort]);

  const pageSize = 50;
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  function toggleSort(key: string) {
    setSort((p) => (p.key === key ? { key, dir: p.dir === "asc" ? "desc" : "asc" } : { key, dir: "asc" }));
  }

  function exportXlsx() {
    if (filtered.length === 0) {
      toast.error("Nothing to export");
      return;
    }
    const out = filtered.map((o) => ({
      "Order No": o.order_no,
      Product: o.product_name,
      Size: o.size,
      Vendor: o.vendors?.name ?? "",
      Execution: o.execution ? EXECUTION_LABELS[o.execution] : "",
      POD: o.pod ? POD_LABELS[o.pod] : "",
      Priority: PRIORITY_LABELS[(o.priority ?? "normal") as OrderPriority],
      Status: STATUS_LABELS[o.current_status],
      "SLA Deadline": o.sla_deadline ?? "",
      "Order Date": o.order_date ?? "",
      Customisation: o.customisation ?? "",
    }));
    const ws = XLSX.utils.json_to_sheet(out);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Orders");
    XLSX.writeFile(wb, `workchart-orders-${new Date().toISOString().slice(0, 10)}.xlsx`);
  }

  function toggleRow(id: string) {
    setSelected((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  }

  function togglePage() {
    setSelected((p) => {
      const ids = pageRows.map((r) => r.id);
      const allSel = ids.every((i) => p.has(i));
      const n = new Set(p);
      if (allSel) ids.forEach((i) => n.delete(i));
      else ids.forEach((i) => n.add(i));
      return n;
    });
  }

  async function confirmDeleteOne() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteOrdersCascade([deleteTarget.id]);
      setRows((r) => r.filter((o) => o.id !== deleteTarget.id));
      setSelected((p) => {
        const n = new Set(p);
        n.delete(deleteTarget.id);
        return n;
      });
      toast.success(`Order ${deleteTarget.order_no} deleted`);
      setDeleteTarget(null);
    } catch (e: any) {
      toast.error(e.message ?? "Delete failed");
    } finally {
      setDeleting(false);
    }
  }

  async function confirmBulkDelete() {
    const ids = Array.from(selected);
    if (!ids.length) return;
    setDeleting(true);
    try {
      await deleteOrdersCascade(ids);
      setRows((r) => r.filter((o) => !selected.has(o.id)));
      toast.success(`${ids.length} orders deleted`);
      setSelected(new Set());
      setBulkDeleteOpen(false);
    } catch (e: any) {
      toast.error(e.message ?? "Bulk delete failed");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="p-4 md:p-6 max-w-[1400px] mx-auto">
      <PageHeader
        title="Orders"
        description="All imported orders across the production floor"
        action={
          <div className="flex gap-2">
            <Button variant="outline" onClick={exportXlsx}>
              <Download className="h-4 w-4" /> Export
            </Button>
            <Button onClick={() => setImportOpen(true)}>
              <Upload className="h-4 w-4" /> Import Orders
            </Button>
          </div>
        }
      />

      {/* Filters */}
      <div className="flex flex-wrap gap-2 mb-4">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search order, product, vendor…"
            className="pl-9"
          />
        </div>
        <FilterSelect
          value={statusFilter}
          onChange={setStatusFilter}
          placeholder="Status"
          options={[
            { v: "all", l: "All status" },
            ...Object.entries(STATUS_LABELS).map(([v, l]) => ({ v, l })),
          ]}
        />
        <FilterSelect
          value={vendorFilter}
          onChange={setVendorFilter}
          placeholder="Vendor"
          options={[{ v: "all", l: "All vendors" }, ...vendors.map((v) => ({ v: v.id, l: v.name }))]}
        />
        <FilterSelect
          value={execFilter}
          onChange={setExecFilter}
          placeholder="Execution"
          options={[
            { v: "all", l: "All execution" },
            ...Object.entries(EXECUTION_LABELS).map(([v, l]) => ({ v, l })),
          ]}
        />
        <FilterSelect
          value={podFilter}
          onChange={setPodFilter}
          placeholder="POD"
          options={[
            { v: "all", l: "All POD" },
            ...Object.entries(POD_LABELS).map(([v, l]) => ({ v, l })),
          ]}
        />
        <FilterSelect
          value={priorityFilter}
          onChange={setPriorityFilter}
          placeholder="Priority"
          options={[
            { v: "all", l: "All priority" },
            { v: "urgent", l: "🔥 Urgent" },
            { v: "high", l: "⚡ High" },
            { v: "normal", l: "• Normal" },
          ]}
        />
      </div>

      {isAdmin && selected.size > 0 && (
        <div className="mb-3 flex items-center gap-3 px-3 py-2 rounded-md border bg-muted/40">
          <span className="text-sm font-medium">{selected.size} selected</span>
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Clear</Button>
          <div className="flex-1" />
          <Button size="sm" variant="destructive" onClick={() => setBulkDeleteOpen(true)}>
            <Trash2 className="h-4 w-4" /> Delete Selected ({selected.size})
          </Button>
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-10">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <div className="rounded-lg border bg-card overflow-x-auto max-h-[calc(100vh-260px)] relative">
          <Table>
            <TableHeader className="sticky top-0 z-10 bg-card shadow-[inset_0_-1px_0_hsl(var(--border))]">
              <TableRow>
                {isAdmin && (
                  <TableHead className="w-8">
                    <Checkbox
                      checked={pageRows.length > 0 && pageRows.every((r) => selected.has(r.id))}
                      onCheckedChange={togglePage}
                      onClick={(e) => e.stopPropagation()}
                    />
                  </TableHead>
                )}
                <SortHead k="order_no" sort={sort} onClick={toggleSort}>Order No</SortHead>
                <SortHead k="priority" sort={sort} onClick={toggleSort}>Priority</SortHead>
                <SortHead k="product_name" sort={sort} onClick={toggleSort}>Product</SortHead>
                <TableHead>Size</TableHead>
                <SortHead k="vendor" sort={sort} onClick={toggleSort}>Vendor</SortHead>
                <TableHead>Execution</TableHead>
                <TableHead>POD</TableHead>
                <TableHead>Status</TableHead>
                <SortHead k="sla" sort={sort} onClick={toggleSort}>SLA</SortHead>
                <TableHead className="text-center">Custom</TableHead>
                <SortHead k="order_date" sort={sort} onClick={toggleSort}>Order Date</SortHead>
                <TableHead>Pasted</TableHead>
                {isAdmin && <TableHead className="w-10"></TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {pageRows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={isAdmin ? 14 : 12} className="text-center text-muted-foreground py-12">
                    No orders. Click <span className="font-medium">Import Orders</span> to add some.
                  </TableCell>
                </TableRow>
              ) : (
                pageRows.map((o) => {
                  const days = slaDays(o.sla_deadline);
                  const tone = slaTone(days);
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
                      onClick={() => setOpenId(o.id)}
                      className={`cursor-pointer hover:bg-muted/40 ${accent}`}
                    >
                      {isAdmin && (
                        <TableCell onClick={(e) => e.stopPropagation()}>
                          <Checkbox
                            checked={selected.has(o.id)}
                            onCheckedChange={() => toggleRow(o.id)}
                          />
                        </TableCell>
                      )}
                      <TableCell className="font-mono text-xs font-semibold text-primary">
                        {o.order_no}
                      </TableCell>
                      <TableCell>
                        <PriorityPill priority={pr} />
                      </TableCell>
                      <TableCell className="font-medium">{o.product_name}</TableCell>
                      <TableCell>{o.size ?? "—"}</TableCell>
                      <TableCell>{o.vendors?.name ?? "—"}</TableCell>
                      <TableCell className="text-xs">
                        {o.execution ? EXECUTION_LABELS[o.execution] : "—"}
                      </TableCell>
                      <TableCell>
                        {o.pod ? (
                          <span className={`status-pill ${o.pod === "UNRESOLVED" ? "bg-warning/20 text-warning-foreground" : "bg-muted"}`}>
                            {POD_LABELS[o.pod]}
                          </span>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell>
                        <StatusPill status={o.current_status} />
                      </TableCell>
                      <TableCell>
                        <span className={`status-pill ${tone.className}`}>{tone.label}</span>
                      </TableCell>
                      <TableCell className="text-center">
                        {o.customisation ? (
                          <AlertTriangle className="h-4 w-4 text-warning inline" />
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs">{o.order_date ?? "—"}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {new Date(o.imported_at).toLocaleDateString()}
                      </TableCell>
                      {isAdmin && (
                        <TableCell onClick={(e) => e.stopPropagation()}>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-8 w-8">
                                <MoreVertical className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => setOpenId(o.id)}>
                                <Eye className="h-4 w-4 mr-2" /> View Details
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                className="text-destructive focus:text-destructive"
                                onClick={() => setDeleteTarget(o)}
                              >
                                <Trash2 className="h-4 w-4 mr-2" /> Delete Order
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm mt-3">
          <span className="text-muted-foreground">
            Page {safePage} of {totalPages} · {filtered.length} orders
          </span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={safePage === 1} onClick={() => setPage((p) => p - 1)}>
              Prev
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={safePage === totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}

      <OrderDrawer
        orderId={openId}
        onClose={() => setOpenId(null)}
        onChanged={() => {
          load();
        }}
      />
      <ImportWizard
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onComplete={() => {
          setImportOpen(false);
          load();
        }}
      />

      <AlertDialog open={!!deleteTarget} onOpenChange={(v) => !v && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete {deleteTarget?.order_no} — {deleteTarget?.product_name}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete this order and all its production history.
              This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); void confirmDeleteOne(); }}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Delete Permanently
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={bulkDeleteOpen} onOpenChange={setBulkDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {selected.size} orders permanently?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete the selected orders and all their production
              history. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); void confirmBulkDelete(); }}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Delete {selected.size} Orders
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function FilterSelect({
  value,
  onChange,
  placeholder,
  options,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  options: { v: string; l: string }[];
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="w-[160px]">
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent className="max-h-72">
        {options.map((o) => (
          <SelectItem key={o.v} value={o.v}>
            {o.l}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function SortHead({
  k,
  sort,
  onClick,
  children,
}: {
  k: string;
  sort: { key: string; dir: "asc" | "desc" };
  onClick: (k: string) => void;
  children: React.ReactNode;
}) {
  return (
    <TableHead onClick={() => onClick(k)} className="cursor-pointer select-none">
      {children}
      {sort.key === k && (sort.dir === "asc" ? " ▲" : " ▼")}
    </TableHead>
  );
}
