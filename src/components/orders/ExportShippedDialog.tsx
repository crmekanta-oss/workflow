import { useState } from "react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select, SelectTrigger, SelectValue, SelectContent, SelectItem,
} from "@/components/ui/select";
import { Loader2, Download } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { EXECUTION_LABELS } from "@/lib/orderStatus";
import { ORDER_COLS_BASE } from "@/lib/orderColumns";
import * as XLSX from "xlsx";

export function ExportShippedDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const today = new Date().toISOString().slice(0, 10);
  const monthAgo = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const [from, setFrom] = useState(monthAgo);
  const [to, setTo] = useState(today);
  const [vendor, setVendor] = useState("all");
  const [format, setFormat] = useState<"csv" | "xlsx">("csv");
  const [busy, setBusy] = useState(false);
  const [vendors, setVendors] = useState<{ id: string; name: string }[]>([]);

  async function loadVendors() {
    const { data } = await supabase.from("vendors").select("id, name").order("name");
    setVendors(data ?? []);
  }

  if (open && vendors.length === 0) void loadVendors();

  async function run() {
    setBusy(true);
    let q = supabase
      .from("orders")
      .select(`${ORDER_COLS_BASE}, vendors(name, prefix), workers!orders_worker_assigned_fkey(name)`)
      .eq("current_status", "dispatched")
      .gte("shipped_date", from)
      .lte("shipped_date", to)
      .order("shipped_date", { ascending: false });
    if (vendor !== "all") q = q.eq("vendor_id", vendor);
    const { data, error } = await q;
    if (error) {
      // Fallback without joined workers if FK not present
      const { data: data2, error: err2 } = await supabase
        .from("orders")
        .select(`${ORDER_COLS_BASE}, vendors(name, prefix)`)
        .eq("current_status", "dispatched")
        .gte("shipped_date", from)
        .lte("shipped_date", to)
        .order("shipped_date", { ascending: false });
      if (err2) { toast.error(err2.message); setBusy(false); return; }
      await enrichAndExport((data2 ?? []) as any[]);
      return;
    }
    await enrichAndExport((data ?? []) as any[]);
  }

  async function enrichAndExport(data: any[]) {
    // Fetch PII per order via RPC (returns nothing for non-privileged users)
    const enriched = await Promise.all(
      data.map(async (o) => {
        const { data: pii } = await supabase.rpc("get_order_pii", { _order_id: o.id });
        const p = (pii?.[0] ?? {}) as { customer_name?: string; customer_address?: string; tracking_number?: string };
        return {
          ...o,
          customer_name: p.customer_name ?? null,
          customer_address: p.customer_address ?? null,
          tracking_number: p.tracking_number ?? null,
        };
      })
    );
    finishExport(enriched);
  }

  function finishExport(data: any[]) {
    if (data.length === 0) {
      toast.error("No shipped orders match the filters");
      setBusy(false);
      return;
    }
    const rows = data.map((o) => {
      const totalDays =
        o.order_date && o.shipped_date
          ? Math.ceil(
              (new Date(o.shipped_date).getTime() - new Date(o.order_date).getTime()) / 86400000
            )
          : "";
      return {
        "Order No": o.order_no,
        "Original Order No": o.original_order_no,
        "Product Name": o.product_name,
        Size: o.size,
        Vendor: o.vendors?.name ?? "",
        "Customer Name": o.customer_name,
        "Customer Address": o.customer_address,
        "Order Date": o.order_date,
        "Shipped Date": o.shipped_date,
        Carrier: o.carrier,
        "Tracking Number": o.tracking_number,
        "SLA Status": o.sla_status === "on_time" ? "On Time" : o.sla_status === "breached" ? "Breached" : "",
        "Total Production Days": totalDays,
        "Worker Assigned": o.workers?.name ?? "",
        "QC Attempts": o.qc_attempts ?? 0,
        Customisation: o.customisation,
        "Execution Type": o.execution ? EXECUTION_LABELS[o.execution as keyof typeof EXECUTION_LABELS] : "",
      };
    });
    const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 15);
    const fname = `Ekanta_Shipped_${stamp}.${format}`;
    if (format === "csv") {
      const ws = XLSX.utils.json_to_sheet(rows);
      const csv = XLSX.utils.sheet_to_csv(ws);
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      downloadBlob(blob, fname);
    } else {
      const ws = XLSX.utils.json_to_sheet(rows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Shipped");
      XLSX.writeFile(wb, fname);
    }
    toast.success(`Exported ${rows.length} order(s)`);
    setBusy(false);
    onClose();
  }

  function downloadBlob(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && !busy && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Export Shipped Orders</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs font-medium mb-1 block">From</label>
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </div>
            <div>
              <label className="text-xs font-medium mb-1 block">To</label>
              <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
          </div>
          <div>
            <label className="text-xs font-medium mb-1 block">Vendor</label>
            <Select value={vendor} onValueChange={setVendor}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All vendors</SelectItem>
                {vendors.map((v) => (
                  <SelectItem key={v.id} value={v.id}>{v.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <label className="text-xs font-medium mb-1 block">Format</label>
            <Select value={format} onValueChange={(v: any) => setFormat(v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="csv">CSV</SelectItem>
                <SelectItem value="xlsx">Excel (.xlsx)</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={run} disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Export
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
