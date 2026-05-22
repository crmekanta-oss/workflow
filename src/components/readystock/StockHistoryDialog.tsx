import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { Loader2 } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export function StockHistoryDialog({
  open,
  onClose,
  rowId,
  styleId,
  size,
  title,
}: {
  open: boolean;
  onClose: () => void;
  rowId?: string | null;
  styleId?: string | null;
  size?: string | null;
  title: string;
}) {
  const [rows, setRows] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    void load();
  }, [open, rowId, styleId, size]);

  async function load() {
    setLoading(true);
    let q = supabase.from("stock_movements" as any).select("*").order("created_at", { ascending: false }).limit(200);
    if (rowId) q = q.eq("ready_stock_id", rowId);
    else if (styleId) q = q.eq("style_id", styleId);
    if (size) q = q.eq("size", size);
    const { data } = await q;
    setRows((data as any[]) ?? []);
    setLoading(false);
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Stock History — {title}</DialogTitle>
        </DialogHeader>
        {loading ? (
          <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        ) : (
          <div className="max-h-[60vh] overflow-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Δ Qty</TableHead>
                  <TableHead>Source / Reason</TableHead>
                  <TableHead>By</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.length === 0 ? (
                  <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground py-6">No history.</TableCell></TableRow>
                ) : rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="text-xs">{new Date(r.created_at).toLocaleString()}</TableCell>
                    <TableCell className="capitalize">{r.type}</TableCell>
                    <TableCell className={r.qty_change > 0 ? "text-success font-mono" : "text-destructive font-mono"}>
                      {r.qty_change > 0 ? "+" : ""}{r.qty_change}
                    </TableCell>
                    <TableCell className="text-xs">{r.source ?? r.reason ?? r.notes ?? "—"}</TableCell>
                    <TableCell className="text-xs">{r.actor_name ?? "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
