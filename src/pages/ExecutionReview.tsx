import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/ComingSoon";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Textarea } from "@/components/ui/textarea";
import { Loader2, CheckCircle2, XCircle, Search, Package, Boxes, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { EXECUTION_LABELS, type OrderStatus, type ExecutionMode, vendorBadgeClass } from "@/lib/orderStatus";
import { PriorityPill } from "@/components/orders/PriorityPill";
import { deleteOrdersCascade } from "@/lib/deleteOrder";

interface ReviewRow {
  id: string;
  order_no: string;
  product_name: string | null;
  size: string | null;
  pod: string | null;
  sla_deadline: string | null;
  imported_at: string | null;
  priority: "urgent" | "high" | "normal";
  style_id: string | null;
  vendors?: { name: string; prefix: string } | null;
  // computed
  ready_match?: {
    type: "fully_stitched" | "semi_stitched";
    ready_stock_id: string;
    matched_size: string;
    available: number;
  } | null;
}

export default function ExecutionReview() {
  const { user, workerName, isAdmin } = useAuth();
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [rejectFor, setRejectFor] = useState<ReviewRow | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<ReviewRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => { void load(); }, []);

  async function load() {
    setLoading(true);
    const { data, error } = await supabase
      .from("orders")
      .select("id, order_no, product_name, size, pod, sla_deadline, imported_at, priority, style_id, vendors(name, prefix)")
      .eq("current_status", "pending_review" as OrderStatus)
      .order("imported_at", { ascending: true });
    if (error) {
      toast.error(error.message);
      setLoading(false);
      return;
    }
    const base = (data ?? []) as unknown as ReviewRow[];

    // Recompute ready-stock match for each row (live availability)
    const styleIds = Array.from(new Set(base.map((r) => r.style_id).filter(Boolean) as string[]));
    let stockByStyle: Record<string, { id: string; size: string; qty: number; reserved_qty: number; type: string }[]> = {};
    let rulesByStyle: Record<string, Record<string, string[]>> = {};
    if (styleIds.length) {
      const [stockRes, rulesRes] = await Promise.all([
        supabase.from("ready_stock")
          .select("id, style_id, size, qty, reserved_qty, type")
          .in("style_id", styleIds),
        supabase.from("style_semi_stitch_rules")
          .select("style_id, semi_stitch_size, can_fulfil_sizes")
          .in("style_id", styleIds),
      ]);
      for (const s of stockRes.data ?? []) {
        const k = s.style_id!;
        (stockByStyle[k] ??= []).push({
          id: s.id, size: s.size ?? "", qty: s.qty ?? 0, reserved_qty: s.reserved_qty ?? 0, type: s.type ?? "",
        });
      }
      for (const r of rulesRes.data ?? []) {
        const m = (rulesByStyle[r.style_id] ??= {});
        m[String(r.semi_stitch_size)] = Array.isArray(r.can_fulfil_sizes) ? (r.can_fulfil_sizes as any[]).map(String) : [];
      }
    }

    for (const r of base) {
      r.ready_match = null;
      if (!r.style_id || !r.size) continue;
      const list = stockByStyle[r.style_id] ?? [];
      const fully = list.find(
        (s) => s.type === "fully_stitched" && s.size.toLowerCase() === r.size!.toLowerCase() && (s.qty - s.reserved_qty) > 0
      );
      if (fully) {
        r.ready_match = { type: "fully_stitched", ready_stock_id: fully.id, matched_size: fully.size, available: fully.qty - fully.reserved_qty };
        continue;
      }
      const rules = rulesByStyle[r.style_id] ?? {};
      const semi = list.find(
        (s) => s.type === "semi_stitched" && (s.qty - s.reserved_qty) > 0 && (rules[s.size] ?? []).some((x) => x.toLowerCase() === r.size!.toLowerCase())
      );
      if (semi) {
        r.ready_match = { type: "semi_stitched", ready_stock_id: semi.id, matched_size: semi.size, available: semi.qty - semi.reserved_qty };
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

  function toggle(id: string) {
    setSelected((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  }

  async function approveOne(r: ReviewRow, useReadyStock: boolean) {
    if (!user) return;
    setBusy(true);
    try {
      let execution: ExecutionMode = "chennai_mto";
      let next_status: OrderStatus = "order_pasted";
      let stockId: string | null = null;
      let stockType: "fully_stitched" | "semi_stitched" | null = null;

      if (useReadyStock && r.ready_match) {
        stockId = r.ready_match.ready_stock_id;
        stockType = r.ready_match.type;
        if (r.ready_match.type === "fully_stitched") {
          execution = "fully_stitched_ready_stock";
          next_status = "qc";
        } else {
          execution = "semi_stitch_ready_stock";
          next_status = "stitching";
        }
      }

      const { error } = await supabase
        .from("orders")
        .update({ current_status: next_status, execution })
        .eq("id", r.id);
      if (error) throw error;

      if (stockId && stockType) {
        const { data: cur } = await supabase
          .from("ready_stock").select("reserved_qty").eq("id", stockId).maybeSingle();
        await supabase.from("ready_stock")
          .update({ reserved_qty: (cur?.reserved_qty ?? 0) + 1, updated_at: new Date().toISOString() })
          .eq("id", stockId);
      }

      await supabase.from("communication_log").insert({
        order_id: r.id,
        event_type: "execution_approved",
        message: `Execution approved → ${EXECUTION_LABELS[execution]}${stockId ? ` (ready stock reserved)` : ""}`,
        actor_name: workerName ?? user.email ?? "Admin",
        created_by: user.id,
      });

      toast.success(`${r.order_no} approved → ${EXECUTION_LABELS[execution]}`);
      await load();
    } catch (e: any) {
      toast.error(e.message ?? String(e));
    } finally {
      setBusy(false);
    }
  }

  async function bulkApprove(useReadyStockWhereAvailable: boolean) {
    const targets = filtered.filter((r) => selected.has(r.id));
    if (!targets.length) {
      toast.error("Select at least one order");
      return;
    }
    setBusy(true);
    let ok = 0, fail = 0;
    for (const r of targets) {
      try {
        await approveOneInline(r, useReadyStockWhereAvailable && !!r.ready_match);
        ok++;
      } catch { fail++; }
    }
    setBusy(false);
    if (ok) toast.success(`${ok} approved`);
    if (fail) toast.error(`${fail} failed`);
    await load();
  }

  // inline (no per-call load) variant for bulk
  async function approveOneInline(r: ReviewRow, useReadyStock: boolean) {
    if (!user) throw new Error("No user");
    let execution: ExecutionMode = "chennai_mto";
    let next_status: OrderStatus = "order_pasted";
    let stockId: string | null = null;
    if (useReadyStock && r.ready_match) {
      stockId = r.ready_match.ready_stock_id;
      if (r.ready_match.type === "fully_stitched") { execution = "fully_stitched_ready_stock"; next_status = "qc"; }
      else { execution = "semi_stitch_ready_stock"; next_status = "stitching"; }
    }
    const { error } = await supabase.from("orders")
      .update({ current_status: next_status, execution }).eq("id", r.id);
    if (error) throw error;
    if (stockId) {
      const { data: cur } = await supabase.from("ready_stock").select("reserved_qty").eq("id", stockId).maybeSingle();
      await supabase.from("ready_stock")
        .update({ reserved_qty: (cur?.reserved_qty ?? 0) + 1, updated_at: new Date().toISOString() })
        .eq("id", stockId);
    }
    await supabase.from("communication_log").insert({
      order_id: r.id,
      event_type: "execution_approved",
      message: `Execution approved → ${EXECUTION_LABELS[execution]}${stockId ? ` (ready stock reserved)` : ""}`,
      actor_name: workerName ?? user.email ?? "Admin",
      created_by: user.id,
    });
  }

  async function rejectOrder() {
    if (!rejectFor || !user) return;
    if (!rejectReason.trim()) {
      toast.error("Reason required");
      return;
    }
    setBusy(true);
    try {
      const { error } = await supabase.from("orders")
        .update({ current_status: "cancelled" as OrderStatus })
        .eq("id", rejectFor.id);
      if (error) throw error;
      await supabase.from("communication_log").insert({
        order_id: rejectFor.id,
        event_type: "execution_rejected",
        message: `Execution rejected — Reason: ${rejectReason.trim()}`,
        actor_name: workerName ?? user.email ?? "Admin",
        created_by: user.id,
      });
      toast.success(`${rejectFor.order_no} rejected`);
      setRejectFor(null);
      setRejectReason("");
      await load();
    } catch (e: any) {
      toast.error(e.message ?? String(e));
    } finally {
      setBusy(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteOrdersCascade([deleteTarget.id]);
      setRows((r) => r.filter((o) => o.id !== deleteTarget.id));
      toast.success(`Order ${deleteTarget.order_no} deleted`);
      setDeleteTarget(null);
    } catch (e: any) {
      toast.error(e.message ?? "Delete failed");
    } finally {
      setDeleting(false);
    }
  }

  const stockMatchedCount = filtered.filter((r) => r.ready_match).length;

  return (
    <div className="p-4 md:p-6 max-w-[1400px] mx-auto">
      <PageHeader
        title="Execution Review"
        description="Approve imported MTO orders to release them into production. Approve from ready stock to skip ahead, or send to MTO for full production."
        action={
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => bulkApprove(false)} disabled={selected.size === 0 || busy}>
              Approve Selected → MTO ({selected.size})
            </Button>
            <Button onClick={() => bulkApprove(true)} disabled={selected.size === 0 || busy}>
              Approve Selected (use Ready Stock) ({selected.size})
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-5">
        <Card className="p-3">
          <p className="text-xs text-muted-foreground">Pending Review</p>
          <p className="text-2xl font-bold mt-1 text-primary">{rows.length}</p>
        </Card>
        <Card className="p-3">
          <p className="text-xs text-muted-foreground">Ready-Stock Match</p>
          <p className="text-2xl font-bold mt-1 text-success">{stockMatchedCount}</p>
        </Card>
        <Card className="p-3">
          <p className="text-xs text-muted-foreground">Selected</p>
          <p className="text-2xl font-bold mt-1">{selected.size}</p>
        </Card>
      </div>

      <div className="relative mb-3 max-w-sm">
        <Search className="h-4 w-4 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <Input className="pl-8" placeholder="Search order, product…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      {loading ? (
        <div className="py-12 flex justify-center"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
      ) : filtered.length === 0 ? (
        <div className="border rounded-md bg-card py-12 text-center text-sm text-muted-foreground">
          No orders pending review.
        </div>
      ) : (
        <div className="border rounded-md bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-8"></TableHead>
                <TableHead>Order No</TableHead>
                <TableHead>Vendor</TableHead>
                <TableHead>Product</TableHead>
                <TableHead>Size</TableHead>
                
                <TableHead>Priority</TableHead>
                <TableHead>SLA</TableHead>
                <TableHead>Stock</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>
                    <Checkbox checked={selected.has(r.id)} onCheckedChange={() => toggle(r.id)} />
                  </TableCell>
                  <TableCell className="font-mono">{r.order_no}</TableCell>
                  <TableCell>
                    <span className={`status-pill border ${vendorBadgeClass(r.vendors?.prefix)}`}>
                      {r.vendors?.prefix ?? "—"}
                    </span>
                  </TableCell>
                  <TableCell className="max-w-[180px] truncate">{r.product_name ?? "—"}</TableCell>
                  <TableCell>{r.size ?? "—"}</TableCell>
                  
                  <TableCell><PriorityPill priority={r.priority} /></TableCell>
                  <TableCell className="text-xs">{r.sla_deadline ?? "—"}</TableCell>
                  <TableCell>
                    {r.ready_match ? (
                      <span className="inline-flex items-center gap-1 text-xs text-success font-medium">
                        {r.ready_match.type === "fully_stitched" ? <Package className="h-3 w-3" /> : <Boxes className="h-3 w-3" />}
                        {r.ready_match.type === "fully_stitched" ? "Fully" : `Semi (${r.ready_match.matched_size})`}
                        <span className="text-muted-foreground">· {r.ready_match.available} avail</span>
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">No match</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex gap-1 justify-end">
                      {r.ready_match && (
                        <Button size="sm" variant="default" disabled={busy} onClick={() => approveOne(r, true)}>
                          <CheckCircle2 className="h-3.5 w-3.5" /> Use Stock
                        </Button>
                      )}
                      <Button size="sm" variant="outline" disabled={busy} onClick={() => approveOne(r, false)}>
                        <CheckCircle2 className="h-3.5 w-3.5" /> MTO
                      </Button>
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => { setRejectFor(r); setRejectReason(""); }}>
                        <XCircle className="h-3.5 w-3.5 text-destructive" />
                      </Button>
                      {isAdmin && (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          title="Delete order permanently"
                          onClick={() => setDeleteTarget(r)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-destructive" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={!!rejectFor} onOpenChange={(v) => !v && setRejectFor(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reject Order — {rejectFor?.order_no}</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">
              The order will be marked Cancelled. A note with this reason is logged to the timeline.
            </p>
            <Textarea
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Reason for rejection (e.g. duplicate, customer cancelled, out of stock)"
              rows={3}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectFor(null)} disabled={busy}>Cancel</Button>
            <Button variant="destructive" onClick={rejectOrder} disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Reject Order
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(v) => !v && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete {deleteTarget?.order_no} — {deleteTarget?.product_name ?? ""}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete this order and all its production history.
              This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); void confirmDelete(); }}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Delete Permanently
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
