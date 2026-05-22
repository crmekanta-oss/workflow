import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/ComingSoon";
import { ORDER_COLS_BASE } from "@/lib/orderColumns";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Bell, Loader2 } from "lucide-react";
import { slaDays, STATUS_LABELS, type OrderStatus } from "@/lib/orderStatus";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";

export default function SlaBreach() {
  const { user, workerName } = useAuth();
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    void load();
    const t = setInterval(load, 5 * 60 * 1000);
    return () => clearInterval(t);
  }, []);

  async function load() {
    setLoading(true);
    const { data } = await supabase
      .from("orders")
      .select(`${ORDER_COLS_BASE}, vendors(name), workers:worker_assigned(name)`)
      .not("current_status", "in", "(dispatched,delivered,cancelled)")
      .not("sla_deadline", "is", null)
      .limit(2000);
    setData(data ?? []);
    setLoading(false);
  }

  const breached = data.filter((o) => (slaDays(o.sla_deadline) ?? 0) < 0).sort((a, b) => (slaDays(a.sla_deadline) ?? 0) - (slaDays(b.sla_deadline) ?? 0));
  const atRisk = data.filter((o) => { const d = slaDays(o.sla_deadline); return d !== null && d >= 0 && d <= 1; });
  const onTrack = data.filter((o) => { const d = slaDays(o.sla_deadline); return d !== null && d > 1; }).sort((a, b) => (slaDays(a.sla_deadline) ?? 0) - (slaDays(b.sla_deadline) ?? 0)).slice(0, 20);

  async function sendAlert() {
    if (!user) return;
    setSending(true);
    try {
      const { data: workers } = await supabase.from("workers").select("user_id").not("user_id", "is", null).eq("active", true);
      const recips = (workers ?? []).map((w) => w.user_id).filter(Boolean) as string[];
      if (!recips.length) { toast.error("No active workers"); setSending(false); return; }
      const rows = recips.map((uid) => ({
        user_id: uid, type: "sla_alert",
        message: `⚠️ ${breached.length} orders past SLA — please action.`,
      }));
      const { error } = await supabase.from("notifications").insert(rows);
      if (error) throw error;
      toast.success(`Alert sent to ${recips.length} team members`);
    } catch (e: any) { toast.error(e.message ?? "Failed"); } finally { setSending(false); }
  }

  return (
    <div className="p-4 md:p-6 max-w-[1400px] mx-auto">
      <PageHeader
        title="SLA Breach Dashboard"
        description="Auto-refreshes every 5 minutes"
        action={<Button onClick={sendAlert} disabled={sending || !breached.length}><Bell className="h-4 w-4" /> Send Alert to Team</Button>}
      />
      {loading ? <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div> : (
        <div className="space-y-5">
          <SlaTable title={`🔴 BREACHED (${breached.length})`} rows={breached} tone="danger" extraCol="overdue" />
          <SlaTable title={`🟡 AT RISK (${atRisk.length})`} rows={atRisk} tone="warning" extraCol="hours" />
          <SlaTable title={`🟢 ON TRACK — top 20 closest`} rows={onTrack} tone="success" extraCol="left" />
        </div>
      )}
    </div>
  );
}

function SlaTable({ title, rows, tone, extraCol }: { title: string; rows: any[]; tone: "danger" | "warning" | "success"; extraCol: "overdue" | "hours" | "left" }) {
  const cls = tone === "danger" ? "border-destructive/30" : tone === "warning" ? "border-warning/40" : "border-success/30";
  return (
    <Card className={`p-0 border-2 ${cls}`}>
      <div className="px-4 py-2 border-b font-semibold text-sm">{title}</div>
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Order No</TableHead><TableHead>Product</TableHead><TableHead>Vendor</TableHead>
              <TableHead>Order Date</TableHead><TableHead>SLA</TableHead>
              <TableHead>{extraCol === "overdue" ? "Days Overdue" : extraCol === "hours" ? "Hours Left" : "Days Left"}</TableHead>
              <TableHead>Status</TableHead><TableHead>Worker</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 ? (
              <TableRow><TableCell colSpan={8} className="text-center text-muted-foreground py-6">None.</TableCell></TableRow>
            ) : rows.map((o) => {
              const d = slaDays(o.sla_deadline);
              const hoursLeft = o.sla_deadline ? Math.max(0, Math.round((new Date(o.sla_deadline + "T23:59:59").getTime() - Date.now()) / 3600000)) : 0;
              return (
                <TableRow key={o.id}>
                  <TableCell className="font-mono text-xs">{o.order_no}</TableCell>
                  <TableCell>{o.product_name}</TableCell>
                  <TableCell className="text-xs">{o.vendors?.name ?? "—"}</TableCell>
                  <TableCell className="text-xs">{o.order_date ?? "—"}</TableCell>
                  <TableCell className="text-xs">{o.sla_deadline ?? "—"}</TableCell>
                  <TableCell className="font-mono text-xs">
                    {extraCol === "overdue" ? `${Math.abs(d ?? 0)}d` : extraCol === "hours" ? `${hoursLeft}h` : `${d ?? 0}d`}
                  </TableCell>
                  <TableCell className="text-xs">{STATUS_LABELS[o.current_status as OrderStatus]}</TableCell>
                  <TableCell className="text-xs">{(o as any).workers?.name ?? "—"}</TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </Card>
  );
}
