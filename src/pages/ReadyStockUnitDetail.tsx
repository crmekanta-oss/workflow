import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ArrowLeft, Loader2, Printer } from "lucide-react";
import {
  STATUS_LABEL,
  STATUS_TONE,
  TYPE_SHORT,
  qrUrl,
  type ReadyStockUnit,
} from "@/lib/readyStockHelpers";
import { printStickers } from "@/components/readystock/QRLabel";
import { AssignReadyStockDialog } from "@/components/readystock/AssignReadyStockDialog";
import { WriteOffDialog } from "@/components/readystock/UnitActionsDialogs";

export default function ReadyStockUnitDetail() {
  const { code = "" } = useParams();
  const navigate = useNavigate();
  const [unit, setUnit] = useState<ReadyStockUnit | null>(null);
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [assignOpen, setAssignOpen] = useState(false);
  const [writeOpen, setWriteOpen] = useState(false);

  async function load() {
    setLoading(true);
    const decoded = decodeURIComponent(code);
    const { data: u } = await supabase
      .from("ready_stock_inventory")
      .select("*")
      .eq("unique_code", decoded)
      .maybeSingle();
    setUnit((u as ReadyStockUnit) ?? null);
    if (u) {
      const { data: l } = await supabase
        .from("ready_stock_log")
        .select("*")
        .eq("unique_code", decoded)
        .order("performed_at", { ascending: false });
      setLogs(l ?? []);
    }
    setLoading(false);
  }
  useEffect(() => {
    load();
  }, [code]);

  if (loading) return <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  if (!unit)
    return (
      <div className="space-y-4">
        <Button variant="ghost" onClick={() => navigate(-1)}><ArrowLeft className="h-4 w-4 mr-1" /> Back</Button>
        <Card className="p-6 text-center text-muted-foreground">Unit not found.</Card>
      </div>
    );

  return (
    <div className="space-y-4 max-w-3xl">
      <div className="flex items-center justify-between">
        <Button variant="ghost" onClick={() => navigate("/ready-stock")}>
          <ArrowLeft className="h-4 w-4 mr-1" /> Back to Ready Stock
        </Button>
        <Button variant="outline" onClick={() => printStickers([unit])}>
          <Printer className="h-4 w-4 mr-1" /> Print QR
        </Button>
      </div>

      <Card className="p-6">
        <div className="flex flex-col md:flex-row gap-6">
          <img src={qrUrl(unit.unique_code, 220)} alt={unit.unique_code} className="w-44 h-44 self-start" />
          <div className="flex-1 space-y-2">
            <div className="font-mono text-lg break-all">{unit.unique_code}</div>
            <Badge variant="outline" className={STATUS_TONE[unit.status]}>{STATUS_LABEL[unit.status]}</Badge>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm pt-2">
              <Field k="Style" v={unit.style_name} />
              <Field k="SKU" v={unit.sku} />
              <Field k="Size" v={unit.size} />
              <Field k="Type" v={unit.stock_type === "semi_stitch" ? "Semi-Stitch" : "Full-Stitch"} />
              <Field k="Condition" v={unit.condition} />
              <Field k="Source" v={unit.source} />
              <Field k="Added" v={new Date(unit.added_at).toLocaleString()} />
              <Field k="Added By" v={unit.added_by} />
              <Field k="Order" v={unit.order_number} />
              {unit.used_at && <Field k="Used At" v={new Date(unit.used_at).toLocaleString()} />}
              {unit.written_off_reason && <Field k="Write-off Reason" v={unit.written_off_reason} />}
            </dl>
            <div className="flex gap-2 pt-3">
              {unit.status === "available" && (
                <Button onClick={() => setAssignOpen(true)}>Assign to Order</Button>
              )}
              {(unit.status === "available" || unit.status === "reserved") && (
                <Button variant="outline" onClick={() => setWriteOpen(true)}>Write Off</Button>
              )}
            </div>
          </div>
        </div>
      </Card>

      <Card className="p-4">
        <h3 className="font-medium mb-3">Activity</h3>
        <div className="space-y-2">
          {logs.length === 0 && <p className="text-sm text-muted-foreground">No activity yet</p>}
          {logs.map((l) => (
            <div key={l.id} className="text-sm border-l-2 border-muted pl-3 py-1">
              <span className="font-medium capitalize">{l.action.replace(/_/g, " ")}</span>
              {l.order_number && <span> · {l.order_number}</span>}
              <span className="text-muted-foreground"> · {new Date(l.performed_at).toLocaleString()}</span>
              {l.performed_by && <span className="text-muted-foreground"> · {l.performed_by}</span>}
              {l.notes && <div className="text-xs text-muted-foreground">{l.notes}</div>}
            </div>
          ))}
        </div>
      </Card>

      <AssignReadyStockDialog open={assignOpen} onOpenChange={setAssignOpen} unit={unit} onAssigned={load} />
      <WriteOffDialog open={writeOpen} onOpenChange={setWriteOpen} unit={unit} onDone={load} />
    </div>
  );
}

function Field({ k, v }: { k: string; v: any }) {
  return (
    <>
      <dt className="text-muted-foreground">{k}</dt>
      <dd className="capitalize break-all">{v ?? "—"}</dd>
    </>
  );
}
