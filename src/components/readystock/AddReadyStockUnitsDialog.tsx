import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { sizesForCategory } from "@/lib/sizes";
import {
  buildUniqueCode,
  logAction,
  nextSeries,
  type StockUnitType,
  type ReadyStockUnit,
} from "@/lib/readyStockHelpers";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";

type StyleOpt = { id: string; name: string; sku: string | null; style_code: string; category: string };

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onCreated: (units: ReadyStockUnit[]) => void;
  defaultSource?: "Production" | "Return" | "Exchange" | "Manual";
}

export function AddReadyStockUnitsDialog({ open, onOpenChange, onCreated, defaultSource = "Production" }: Props) {
  const [styles, setStyles] = useState<StyleOpt[]>([]);
  const [styleId, setStyleId] = useState<string>("");
  const [size, setSize] = useState<string>("");
  const [type, setType] = useState<StockUnitType>("semi_stitch");
  const [qty, setQty] = useState<number>(1);
  const [condition, setCondition] = useState<string>("new");
  const [source, setSource] = useState<string>(defaultSource);
  const [notes, setNotes] = useState("");
  const [seriesOverride, setSeriesOverride] = useState<string>("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSource(defaultSource);
    setCondition(defaultSource === "Return" ? "return" : defaultSource === "Exchange" ? "exchange" : "new");
    supabase
      .from("styles")
      .select("id,name,sku,style_code,category")
      .eq("active", true)
      .order("name")
      .then(({ data }) => setStyles((data as StyleOpt[]) ?? []));
  }, [open, defaultSource]);

  const style = useMemo(() => styles.find((s) => s.id === styleId), [styles, styleId]);
  const sizeOptions = useMemo(() => sizesForCategory(style?.category), [style]);

  async function submit() {
    if (!style || !size || !qty || qty < 1) {
      toast.error("Style, size and quantity are required");
      return;
    }
    setBusy(true);
    try {
      const sku = (style.sku ?? style.style_code).trim();
      let start = seriesOverride.trim()
        ? Math.max(1, parseInt(seriesOverride, 10) || 1)
        : await nextSeries(style.id, size, type);

      const { data: u } = await supabase.auth.getUser();
      const addedBy = u.user?.email ?? "system";
      const isInspect = source === "Return" && condition === "needs_inspection";

      const rows = Array.from({ length: qty }, (_, i) => {
        const seriesNum = start + i;
        return {
          unique_code: buildUniqueCode(sku, size, type, seriesNum),
          style_id: style.id,
          style_name: style.name,
          sku,
          size,
          stock_type: type,
          series: seriesNum,
          condition,
          status: isInspect ? "pending_inspection" : "available",
          source,
          notes: notes || null,
          added_by: addedBy,
        };
      });

      const { data, error } = await supabase
        .from("ready_stock_inventory")
        .insert(rows)
        .select("*");
      if (error) throw error;
      const created = (data ?? []) as ReadyStockUnit[];
      // log
      await Promise.all(created.map((c) => logAction(c, "added", { notes: source })));
      toast.success(`${created.length} unit${created.length > 1 ? "s" : ""} added`);
      onCreated(created);
      onOpenChange(false);
      // reset
      setQty(1);
      setNotes("");
      setSeriesOverride("");
    } catch (e: any) {
      toast.error(e.message ?? "Failed to add stock");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Add Ready Stock Units</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3">
          <div>
            <Label>Style</Label>
            <Select value={styleId} onValueChange={setStyleId}>
              <SelectTrigger><SelectValue placeholder="Select style" /></SelectTrigger>
              <SelectContent className="max-h-72">
                {styles.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name} {s.sku ? `(${s.sku})` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Size</Label>
              <Select value={size} onValueChange={setSize}>
                <SelectTrigger><SelectValue placeholder="Size" /></SelectTrigger>
                <SelectContent>
                  {sizeOptions.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Type</Label>
              <Select value={type} onValueChange={(v) => setType(v as StockUnitType)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="semi_stitch">Semi-Stitch (SS)</SelectItem>
                  <SelectItem value="full_stitch">Full-Stitch (FS)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Quantity</Label>
              <Input type="number" min={1} value={qty} onChange={(e) => setQty(parseInt(e.target.value || "1", 10))} />
            </div>
            <div>
              <Label>Series start (optional)</Label>
              <Input placeholder="auto" value={seriesOverride} onChange={(e) => setSeriesOverride(e.target.value)} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Condition</Label>
              <Select value={condition} onValueChange={setCondition}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="new">New</SelectItem>
                  <SelectItem value="return">Return</SelectItem>
                  <SelectItem value="exchange">Exchange</SelectItem>
                  {source === "Return" && <SelectItem value="needs_inspection">Needs Inspection</SelectItem>}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Source</Label>
              <Select value={source} onValueChange={setSource}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Production">Production</SelectItem>
                  <SelectItem value="Return">Return</SelectItem>
                  <SelectItem value="Exchange">Exchange</SelectItem>
                  <SelectItem value="Manual">Manual</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Label>Notes</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
          </div>
          {style && size && (
            <p className="text-xs text-muted-foreground">
              Preview: <code>{buildUniqueCode((style.sku ?? style.style_code).trim(), size, type, parseInt(seriesOverride || "?", 10) || "auto" as any)}</code>
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</Button>
          <Button onClick={submit} disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Generate
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
