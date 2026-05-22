import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/ComingSoon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Card } from "@/components/ui/card";
import { Loader2, Search, Package, Truck } from "lucide-react";
import { toast } from "sonner";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Accordion, AccordionContent, AccordionItem, AccordionTrigger,
} from "@/components/ui/accordion";
import {
  slaTone, slaDays, vendorBadgeClass, type OrderStatus,
} from "@/lib/orderStatus";
import { OrderDrawer } from "@/components/orders/OrderDrawer";
import { useAuth } from "@/contexts/AuthContext";
import { applyPackingTransition } from "@/lib/packingRules";

interface FinRow {
  id: string;
  order_no: string;
  original_order_no: string | null;
  product_name: string;
  size: string | null;
  current_status: OrderStatus;
  sla_deadline: string | null;
  status_changed_at: string;
  vendors?: { name: string; prefix: string } | null;
}

export default function Finishing() {
  const { user, workerName } = useAuth();
  const [tab, setTab] = useState("finishing");
  const [finishing, setFinishing] = useState<FinRow[]>([]);
  const [pending, setPending] = useState<FinRow[]>([]);
  const [siblingMap, setSiblingMap] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void load();
  }, []);

  async function load() {
    setLoading(true);
    const [fRes, pRes] = await Promise.all([
      supabase.from("orders")
        .select("id, order_no, original_order_no, product_name, size, current_status, sla_deadline, status_changed_at, vendors(name, prefix)")
        .in("current_status", ["finishing_packing", "finishing_done_awaiting_siblings"])
        .order("status_changed_at", { ascending: true }),
      supabase.from("orders")
        .select("id, order_no, original_order_no, product_name, size, current_status, sla_deadline, status_changed_at, vendors(name, prefix)")
        .eq("current_status", "pending_vendor_shipment")
        .order("status_changed_at", { ascending: true }),
    ]);
    const fin = (fRes.data ?? []) as unknown as FinRow[];
    setFinishing(fin);
    setPending((pRes.data ?? []) as unknown as FinRow[]);

    // sibling counts for EK multi badges
    const origNos = Array.from(new Set(fin.map((r) => r.original_order_no).filter(Boolean))) as string[];
    if (origNos.length) {
      const { data } = await supabase
        .from("orders").select("original_order_no")
        .in("original_order_no", origNos);
      const counts: Record<string, number> = {};
      (data ?? []).forEach((r) => {
        if (r.original_order_no) counts[r.original_order_no] = (counts[r.original_order_no] ?? 0) + 1;
      });
      setSiblingMap(counts);
    } else setSiblingMap({});

    setLoading(false);
  }

  const filteredFin = useMemo(() => filterRows(finishing, search), [finishing, search]);
  const filteredPending = useMemo(() => filterRows(pending, search), [pending, search]);

  // Group pending by vendor
  const groupedPending = useMemo(() => {
    const m = new Map<string, { name: string; prefix: string; rows: FinRow[] }>();
    filteredPending.forEach((r) => {
      const prefix = r.vendors?.prefix ?? "—";
      const name = r.vendors?.name ?? "Unknown";
      const k = prefix;
      if (!m.has(k)) m.set(k, { name, prefix, rows: [] });
      m.get(k)!.rows.push(r);
    });
    return Array.from(m.values());
  }, [filteredPending]);

  async function completeFinishing(o: FinRow) {
    if (!user) return;
    setBusy(true);
    const result = await applyPackingTransition(o.id);
    await supabase.from("communication_log").insert({
      order_id: o.id,
      event_type: "finishing_complete",
      message: `${workerName ?? user.email} completed Finishing. ${result.message}`,
      actor_name: workerName ?? user.email ?? "Worker",
      created_by: user.id,
    });
    // Notifications
    if (result.finalStatus === "packed_ready") {
      const { data: fp } = await supabase.from("user_roles").select("user_id")
        .in("role", ["finishing_packing", "production_manager", "admin"]);
      if (fp?.length) {
        await supabase.from("notifications").insert(
          fp.map((u) => ({
            user_id: u.user_id,
            type: "ready_to_pack",
            message: result.affected.length > 1
              ? `Order ${o.original_order_no} — All ${result.affected.length} items done. Pack together now.`
              : `${o.order_no} is ready to pack.`,
            order_id: o.id,
          }))
        );
      }
    }
    toast.success(result.message);
    setBusy(false);
    void load();
  }

  async function packVendorBatch(rows: FinRow[]) {
    if (!user || !rows.length) return;
    setBusy(true);
    const ids = rows.map((r) => r.id);
    const { error } = await supabase.from("orders")
      .update({ current_status: "packed_ready" }).in("id", ids);
    if (error) { toast.error(error.message); setBusy(false); return; }
    const vendorName = rows[0]?.vendors?.name ?? "vendor";
    await supabase.from("communication_log").insert(
      rows.map((r) => ({
        order_id: r.id,
        event_type: "vendor_packed",
        message: `${workerName ?? user.email} packed ${vendorName} batch of ${rows.length} orders.`,
        actor_name: workerName ?? user.email ?? "Worker",
        created_by: user.id,
      }))
    );
    toast.success(`Packed ${rows.length} ${vendorName} order(s)`);
    setBusy(false);
    void load();
  }

  return (
    <div className="p-4 md:p-6 max-w-[1400px] mx-auto">
      <PageHeader title="Finishing & Packing" description="Finishing queue and pending vendor shipments." />

      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-5">
        <Kpi label="In Finishing" value={finishing.filter((f) => f.current_status === "finishing_packing").length} />
        <Kpi label="Awaiting Siblings" value={finishing.filter((f) => f.current_status === "finishing_done_awaiting_siblings").length} />
        <Kpi label="Pending Vendor Ship" value={pending.length} />
      </div>

      <div className="relative mb-3 max-w-sm">
        <Search className="h-4 w-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <Input className="pl-8" placeholder="Search…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="finishing"><Package className="h-4 w-4" /> Finishing Queue</TabsTrigger>
          <TabsTrigger value="vendor"><Truck className="h-4 w-4" /> Pending Vendor Shipment</TabsTrigger>
        </TabsList>

        <TabsContent value="finishing">
          {loading ? <LoadingRow /> : (
            <FinishingTable
              rows={filteredFin}
              siblingMap={siblingMap}
              onComplete={completeFinishing}
              onOpen={(id) => setOpenId(id)}
              busy={busy}
            />
          )}
        </TabsContent>

        <TabsContent value="vendor">
          {loading ? <LoadingRow /> : groupedPending.length === 0 ? (
            <Empty label="No pending vendor shipments." />
          ) : (
            <Accordion type="multiple" className="space-y-2">
              {groupedPending.map((g) => (
                <AccordionItem key={g.prefix} value={g.prefix} className="border rounded-md bg-card px-4">
                  <AccordionTrigger className="py-3">
                    <div className="flex items-center gap-3">
                      <span className={`status-pill border ${vendorBadgeClass(g.prefix)}`}>{g.prefix}</span>
                      <span className="font-semibold">{g.name}</span>
                      <span className="text-xs text-muted-foreground">({g.rows.length} orders)</span>
                    </div>
                  </AccordionTrigger>
                  <AccordionContent>
                    <div className="flex justify-end mb-2">
                      <Button size="sm" disabled={busy} onClick={() => packVendorBatch(g.rows)}>
                        Pack All — {g.name}
                      </Button>
                    </div>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Order No</TableHead>
                          <TableHead>Product</TableHead>
                          <TableHead>Size</TableHead>
                          <TableHead>Finishing Date</TableHead>
                          <TableHead>Days Waiting</TableHead>
                          <TableHead className="text-right">Action</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {g.rows.map((r) => {
                          const days = Math.floor((Date.now() - new Date(r.status_changed_at).getTime()) / 86400000);
                          return (
                            <TableRow key={r.id} className="cursor-pointer" onClick={() => setOpenId(r.id)}>
                              <TableCell className="font-mono">{r.order_no}</TableCell>
                              <TableCell>{r.product_name}</TableCell>
                              <TableCell>{r.size ?? "—"}</TableCell>
                              <TableCell className="text-xs">{new Date(r.status_changed_at).toLocaleDateString()}</TableCell>
                              <TableCell>{days}d</TableCell>
                              <TableCell className="text-right">
                                <Button size="sm" variant="outline" disabled={busy}
                                  onClick={(e) => { e.stopPropagation(); packVendorBatch([r]); }}>
                                  Pack & Ready
                                </Button>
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
        </TabsContent>
      </Tabs>

      {openId && (
        <OrderDrawer orderId={openId} onClose={() => setOpenId(null)} onChanged={() => void load()} />
      )}
    </div>
  );
}

function filterRows(rows: FinRow[], s: string) {
  if (!s) return rows;
  const q = s.toLowerCase();
  return rows.filter((r) =>
    r.order_no?.toLowerCase().includes(q) ||
    r.product_name?.toLowerCase().includes(q) ||
    r.vendors?.prefix?.toLowerCase().includes(q)
  );
}

function Kpi({ label, value }: { label: string; value: number }) {
  return (
    <Card className="p-3">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="text-2xl font-bold mt-1 text-primary">{value}</p>
    </Card>
  );
}

function LoadingRow() {
  return <div className="py-12 flex justify-center"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
}

function Empty({ label }: { label: string }) {
  return <div className="border rounded-md bg-card py-12 text-center text-sm text-muted-foreground">{label}</div>;
}

function FinishingTable({ rows, siblingMap, onComplete, onOpen, busy }: {
  rows: FinRow[]; siblingMap: Record<string, number>;
  onComplete: (o: FinRow) => void; onOpen: (id: string) => void; busy: boolean;
}) {
  if (!rows.length) return <Empty label="No orders in Finishing." />;
  return (
    <div className="border rounded-md overflow-x-auto bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Order No</TableHead>
            <TableHead>Product</TableHead>
            <TableHead>Size</TableHead>
            <TableHead>Vendor</TableHead>
            <TableHead>Packing Type</TableHead>
            <TableHead>SLA</TableHead>
            <TableHead className="text-right">Action</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => {
            const tone = slaTone(slaDays(r.sla_deadline));
            const isEK = (r.vendors?.prefix ?? "").toUpperCase() === "EK";
            const sibCount = r.original_order_no ? (siblingMap[r.original_order_no] ?? 1) : 1;
            const isAwaiting = r.current_status === "finishing_done_awaiting_siblings";
            let pack: { label: string; cls: string };
            if (!isEK) pack = { label: "🟢 Vendor Batch", cls: "bg-success/15 text-success" };
            else if (sibCount > 1) pack = { label: `🟡 Multi (${sibCount} items)`, cls: "bg-warning/20 text-warning-foreground" };
            else pack = { label: "🔵 Single", cls: "bg-blue-100 text-blue-700" };
            return (
              <TableRow key={r.id} className="cursor-pointer" onClick={() => onOpen(r.id)}>
                <TableCell className="font-mono font-semibold">{r.order_no}</TableCell>
                <TableCell>{r.product_name}</TableCell>
                <TableCell>{r.size ?? "—"}</TableCell>
                <TableCell>
                  {r.vendors?.prefix && (
                    <span className={`status-pill border ${vendorBadgeClass(r.vendors.prefix)}`}>{r.vendors.prefix}</span>
                  )}
                </TableCell>
                <TableCell><span className={`status-pill ${pack.cls}`}>{pack.label}</span></TableCell>
                <TableCell><span className={`status-pill ${tone.className}`}>{tone.emoji} {tone.label}</span></TableCell>
                <TableCell className="text-right">
                  {isAwaiting ? (
                    <span className="text-xs text-warning-foreground">Awaiting siblings</span>
                  ) : (
                    <Button size="sm" disabled={busy} onClick={(e) => { e.stopPropagation(); onComplete(r); }}>
                      Complete Finishing
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
