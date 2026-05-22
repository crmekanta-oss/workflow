import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/ComingSoon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Accordion, AccordionContent, AccordionItem, AccordionTrigger,
} from "@/components/ui/accordion";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Tooltip, TooltipContent, TooltipTrigger,
} from "@/components/ui/tooltip";
import { Loader2, Truck, Download, Search, Lock } from "lucide-react";
import { toast } from "sonner";
import { POD_LABELS, vendorBadgeClass, type PodType, type OrderStatus } from "@/lib/orderStatus";
import { ShipDialog } from "@/components/orders/ShipDialog";
import { BulkShipDialog } from "@/components/orders/BulkShipDialog";
import { ExportShippedDialog } from "@/components/orders/ExportShippedDialog";

interface ShipRow {
  id: string;
  order_no: string;
  product_name: string;
  size: string | null;
  
  pod: PodType | null;
  sla_deadline: string | null;
  status_changed_at: string;
  original_order_no: string | null;
  vendors?: { name: string; prefix: string } | null;
  // computed
  siblings_total: number;
  siblings_ready: number;
}

const POD_GROUPS: { key: PodType; label: string; carrier: string }[] = [
  { key: "TN", label: "TN — Delhivery", carrier: "Delhivery" },
  { key: "IND", label: "IND — Delhivery", carrier: "Delhivery" },
  { key: "INTL_ARAMEX", label: "INTL — Aramex", carrier: "Aramex" },
  { key: "INTL_UPS", label: "INTL — UPS", carrier: "UPS" },
  { key: "UNRESOLVED", label: "Unresolved", carrier: "" },
];

// Statuses that count as "ready or beyond" for sibling-gating purposes
const READY_OR_BEYOND: OrderStatus[] = [
  "packed_ready",
  "pending_vendor_shipment",
  "finishing_done_awaiting_siblings",
  "dispatched",
  "delivered",
];

export default function Shipping() {
  const [rows, setRows] = useState<ShipRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [shipOne, setShipOne] = useState<ShipRow | null>(null);
  const [bulkRows, setBulkRows] = useState<ShipRow[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [exportOpen, setExportOpen] = useState(false);

  useEffect(() => {
    void load();
  }, []);

  async function load() {
    setLoading(true);
    const { data, error } = await supabase
      .from("orders")
      .select("id, order_no, product_name, size, pod, sla_deadline, status_changed_at, original_order_no, vendors(name, prefix)")
      .eq("current_status", "packed_ready")
      .order("status_changed_at", { ascending: true });
    if (error) toast.error(error.message);
    const base = ((data ?? []) as unknown as ShipRow[]).map((r) => ({
      ...r,
      siblings_total: 1,
      siblings_ready: 1,
    }));

    // Sibling check: any other orders sharing original_order_no
    const origNos = Array.from(new Set(base.map((r) => r.original_order_no).filter(Boolean) as string[]));
    if (origNos.length) {
      const { data: sibs } = await supabase
        .from("orders")
        .select("original_order_no, current_status")
        .in("original_order_no", origNos);
      const groups = new Map<string, { total: number; ready: number }>();
      for (const s of sibs ?? []) {
        const k = s.original_order_no!;
        const g = groups.get(k) ?? { total: 0, ready: 0 };
        g.total += 1;
        if (READY_OR_BEYOND.includes(s.current_status as OrderStatus)) g.ready += 1;
        groups.set(k, g);
      }
      for (const r of base) {
        if (r.original_order_no && groups.has(r.original_order_no)) {
          const g = groups.get(r.original_order_no)!;
          r.siblings_total = g.total;
          r.siblings_ready = g.ready;
        }
      }
    }

    setRows(base);
    setSelected(new Set());
    setLoading(false);
  }

  const filtered = useMemo(() => {
    if (!search) return rows;
    const q = search.toLowerCase();
    return rows.filter((r) =>
      r.order_no?.toLowerCase().includes(q) ||
      r.product_name?.toLowerCase().includes(q)
    );
  }, [rows, search]);

  const grouped = useMemo(() => {
    return POD_GROUPS.map((g) => ({
      ...g,
      rows: filtered.filter((r) => (r.pod ?? "UNRESOLVED") === g.key),
    })).filter((g) => g.rows.length > 0);
  }, [filtered]);

  function isBlocked(r: ShipRow) {
    return r.siblings_total > 1 && r.siblings_ready < r.siblings_total;
  }

  function toggle(id: string) {
    const r = rows.find((x) => x.id === id);
    if (r && isBlocked(r)) {
      toast.error(`${r.order_no}: waiting for ${r.siblings_total - r.siblings_ready} sibling order(s)`);
      return;
    }
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  }

  function selectedRows() {
    return filtered.filter((r) => selected.has(r.id));
  }

  function openBulk() {
    const sel = selectedRows();
    if (sel.length === 0) {
      toast.error("Select at least one order");
      return;
    }
    const blocked = sel.filter(isBlocked);
    if (blocked.length) {
      toast.error(`${blocked.length} selected order(s) waiting for siblings`);
      return;
    }
    setBulkRows(sel);
  }

  const blockedCount = filtered.filter(isBlocked).length;

  return (
    <div className="p-4 md:p-6 max-w-[1400px] mx-auto">
      <PageHeader
        title="Ready to Ship"
        description="Pack & dispatch orders, track tracking numbers and SLA. Multi-piece orders ship only when all siblings are ready."
        action={
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setExportOpen(true)}>
              <Download className="h-4 w-4" /> Export Shipped
            </Button>
            <Button onClick={openBulk} disabled={selected.size === 0}>
              <Truck className="h-4 w-4" /> Mark Selected as Shipped ({selected.size})
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-5">
        {POD_GROUPS.map((g) => {
          const c = rows.filter((r) => (r.pod ?? "UNRESOLVED") === g.key).length;
          return (
            <Card key={g.key} className="p-3">
              <p className="text-xs text-muted-foreground">{g.label}</p>
              <p className="text-2xl font-bold mt-1 text-primary">{c}</p>
            </Card>
          );
        })}
        {blockedCount > 0 && (
          <Card className="p-3 border-warning/40 bg-warning/5">
            <p className="text-xs text-warning-foreground">Awaiting Siblings</p>
            <p className="text-2xl font-bold mt-1 text-warning-foreground">{blockedCount}</p>
          </Card>
        )}
      </div>

      <div className="relative mb-3 max-w-sm">
        <Search className="h-4 w-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <Input className="pl-8" placeholder="Search order, product…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      {loading ? (
        <div className="py-12 flex justify-center"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      ) : grouped.length === 0 ? (
        <div className="border rounded-md bg-card py-12 text-center text-sm text-muted-foreground">
          No orders ready to ship.
        </div>
      ) : (
        <Accordion type="multiple" defaultValue={grouped.map((g) => g.key)} className="space-y-2">
          {grouped.map((g) => (
            <AccordionItem key={g.key} value={g.key} className="border rounded-md bg-card px-4">
              <AccordionTrigger className="py-3">
                <div className="flex items-center gap-3">
                  <span className="font-semibold">{g.label}</span>
                  <span className="text-xs text-muted-foreground">({g.rows.length} orders)</span>
                </div>
              </AccordionTrigger>
              <AccordionContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-8"></TableHead>
                      <TableHead>Order No</TableHead>
                      <TableHead>Product</TableHead>
                      <TableHead>Size</TableHead>
                      
                      <TableHead>POD</TableHead>
                      <TableHead>Siblings</TableHead>
                      <TableHead>Days</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {g.rows.map((r) => {
                      const days = Math.floor((Date.now() - new Date(r.status_changed_at).getTime()) / 86400000);
                      const blocked = isBlocked(r);
                      return (
                        <TableRow key={r.id} className={blocked ? "bg-warning/5" : ""}>
                          <TableCell>
                            <Checkbox
                              checked={selected.has(r.id)}
                              disabled={blocked}
                              onCheckedChange={() => toggle(r.id)}
                            />
                          </TableCell>
                          <TableCell className="font-mono">{r.order_no}</TableCell>
                          <TableCell>{r.product_name}</TableCell>
                          <TableCell>{r.size ?? "—"}</TableCell>
                          
                          <TableCell>
                            <span className={`status-pill border ${vendorBadgeClass(r.vendors?.prefix)}`}>
                              {r.pod ? POD_LABELS[r.pod] : "—"}
                            </span>
                          </TableCell>
                          <TableCell>
                            {r.siblings_total > 1 ? (
                              <span className={`text-xs font-medium ${blocked ? "text-warning-foreground" : "text-success"}`}>
                                🧩 {r.siblings_ready}/{r.siblings_total} ready
                              </span>
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </TableCell>
                          <TableCell>{days}d</TableCell>
                          <TableCell className="text-right">
                            {blocked ? (
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button size="sm" variant="outline" disabled>
                                    <Lock className="h-4 w-4" /> Awaiting Siblings
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent>
                                  Cannot ship — {r.siblings_total - r.siblings_ready} sibling order(s) still in production
                                </TooltipContent>
                              </Tooltip>
                            ) : (
                              <Button size="sm" onClick={() => setShipOne(r)}>
                                <Truck className="h-4 w-4" /> Mark Shipped
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      )}

      {shipOne && (
        <ShipDialog
          orderId={shipOne.id}
          orderNo={shipOne.order_no}
          pod={shipOne.pod}
          slaDeadline={shipOne.sla_deadline}
          open={!!shipOne}
          onClose={() => setShipOne(null)}
          onDone={() => { void load(); }}
        />
      )}

      {bulkRows && (
        <BulkShipDialog
          rows={bulkRows}
          open={!!bulkRows}
          onClose={() => setBulkRows(null)}
          onDone={() => { void load(); }}
        />
      )}

      <ExportShippedDialog open={exportOpen} onClose={() => setExportOpen(false)} />
    </div>
  );
}
