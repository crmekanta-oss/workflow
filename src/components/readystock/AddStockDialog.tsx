import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { addStock, type StockType } from "@/lib/stockHelpers";
import { toast } from "sonner";
import { ADULT_SIZES, KIDS_SIZES } from "@/lib/sizes";

const SOURCES = [
  "New Production",
  "Return - Sellable",
  "Transfer",
];

export function AddStockDialog({
  open,
  onClose,
  onSaved,
  defaultType = "semi_stitched",
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  defaultType?: StockType;
}) {
  const { user, workerName } = useAuth();
  const [styles, setStyles] = useState<{ id: string; name: string; category: string }[]>([]);
  const [styleId, setStyleId] = useState("");
  const [size, setSize] = useState("");
  const [qty, setQty] = useState("1");
  const [source, setSource] = useState(SOURCES[0]);
  const [notes, setNotes] = useState("");
  const [type, setType] = useState<StockType>(defaultType);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setType(defaultType);
      setStyleId("");
      setSize("");
      setQty("1");
      setSource(SOURCES[0]);
      setNotes("");
      void load();
    }
  }, [open, defaultType]);

  async function load() {
    const { data } = await supabase
      .from("styles")
      .select("id, name, category")
      .eq("active", true)
      .order("name");
    setStyles(data ?? []);
  }

  const selectedStyle = styles.find((s) => s.id === styleId);
  const sizes = String(selectedStyle?.category ?? "").startsWith("kids") ? KIDS_SIZES : ADULT_SIZES;

  async function save() {
    if (!user || !styleId || !size || !qty) {
      toast.error("Fill all fields");
      return;
    }
    const n = parseInt(qty, 10);
    if (isNaN(n) || n <= 0) {
      toast.error("Quantity must be > 0");
      return;
    }
    setBusy(true);
    try {
      await addStock({
        styleId,
        size,
        type,
        qty: n,
        source,
        notes,
        userId: user.id,
        actorName: workerName ?? undefined,
      });
      toast.success("Stock added");
      onSaved();
      onClose();
    } catch (e: any) {
      toast.error(e.message ?? "Failed to add stock");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add Stock</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>Stock Type</Label>
            <Select value={type} onValueChange={(v) => setType(v as StockType)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="semi_stitched">Semi-Stitched</SelectItem>
                <SelectItem value="fully_stitched">Fully Stitched</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Style</Label>
            <Select value={styleId} onValueChange={setStyleId}>
              <SelectTrigger><SelectValue placeholder="Pick style…" /></SelectTrigger>
              <SelectContent className="max-h-72">
                {styles.map((s) => (
                  <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Size</Label>
            <Select value={size} onValueChange={setSize} disabled={!styleId}>
              <SelectTrigger><SelectValue placeholder="Pick size…" /></SelectTrigger>
              <SelectContent>
                {sizes.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Quantity</Label>
            <Input type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} />
          </div>
          <div>
            <Label>Source</Label>
            <Select value={source} onValueChange={setSource}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {SOURCES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Notes</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional notes…" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={save} disabled={busy}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
