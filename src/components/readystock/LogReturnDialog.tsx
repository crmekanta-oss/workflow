import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { RETURN_REASONS } from "@/lib/stockHelpers";
import { ADULT_SIZES, KIDS_SIZES } from "@/lib/sizes";

export function LogReturnDialog({
  open,
  onClose,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { user, workerName } = useAuth();
  const [styles, setStyles] = useState<{ id: string; name: string; category: string }[]>([]);
  const [orderNo, setOrderNo] = useState("");
  const [styleId, setStyleId] = useState("");
  const [size, setSize] = useState("");
  const [reason, setReason] = useState(RETURN_REASONS[0].v);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setOrderNo(""); setStyleId(""); setSize(""); setReason(RETURN_REASONS[0].v); setNotes("");
      void load();
    }
  }, [open]);

  async function load() {
    const { data } = await supabase.from("styles").select("id, name, category").eq("active", true).order("name");
    setStyles(data ?? []);
  }

  const selectedStyle = styles.find((s) => s.id === styleId);
  const sizes = String(selectedStyle?.category ?? "").startsWith("kids") ? KIDS_SIZES : ADULT_SIZES;

  async function save() {
    if (!user || !styleId || !size) {
      toast.error("Style and size are required");
      return;
    }
    setBusy(true);
    try {
      // try to resolve order_id
      let order_id: string | null = null;
      if (orderNo.trim()) {
        const { data: o } = await supabase.from("orders").select("id").eq("order_no", orderNo.trim()).maybeSingle();
        order_id = o?.id ?? null;
      }
      const { error } = await supabase.from("returns_log" as any).insert({
        order_no: orderNo.trim() || null,
        order_id,
        style_id: styleId,
        size,
        return_reason: reason,
        status: "pending",
        notes: notes || null,
        logged_by: user.id,
        logged_by_name: workerName ?? null,
      } as any);
      if (error) throw error;
      toast.success("Return logged for inspection");
      onSaved();
      onClose();
    } catch (e: any) {
      toast.error(e.message ?? "Failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Log Return</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>Order No (optional)</Label>
            <Input value={orderNo} onChange={(e) => setOrderNo(e.target.value)} placeholder="e.g. EK1234" />
          </div>
          <div>
            <Label>Style</Label>
            <Select value={styleId} onValueChange={setStyleId}>
              <SelectTrigger><SelectValue placeholder="Pick style…" /></SelectTrigger>
              <SelectContent className="max-h-72">
                {styles.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Size</Label>
            <Select value={size} onValueChange={setSize} disabled={!styleId}>
              <SelectTrigger><SelectValue placeholder="Pick size…" /></SelectTrigger>
              <SelectContent>{sizes.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div>
            <Label>Return Reason</Label>
            <Select value={reason} onValueChange={setReason}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{RETURN_REASONS.map((r) => <SelectItem key={r.v} value={r.v}>{r.l}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div>
            <Label>Notes</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={save} disabled={busy}>Save — Add to Inspection Queue</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
