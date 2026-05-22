import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { PRIORITY_LABELS, type OrderPriority } from "@/lib/priority";
import {
  fetchSubCategories,
  fetchStyleSubCategoryIds,
  type SubCategory,
} from "@/lib/subCategories";

interface EditableOrder {
  id: string;
  order_no: string;
  product_name: string | null;
  size: string | null;
  customer_name: string | null;
  customer_address: string | null;
  customisation: string | null;
  notes: string | null;
  sla_deadline: string | null;
  priority: OrderPriority | null;
  style_id?: string | null;
  sub_category_id?: string | null;
  tailor_price?: number | null;
}

const FIELD_LABELS: Record<string, string> = {
  product_name: "Product",
  size: "Size",
  customer_name: "Customer Name",
  customer_address: "Customer Address",
  customisation: "Customisation",
  notes: "Notes",
  sla_deadline: "SLA Deadline",
  priority: "Priority",
  sub_category_id: "Sub-Category",
  tailor_price: "Tailor Price",
};

const NONE = "__none__";

function diffString(
  before: EditableOrder,
  after: EditableOrder,
  subCatNameById: Record<string, string>
): { field: string; from: string; to: string }[] {
  const changes: { field: string; from: string; to: string }[] = [];
  (Object.keys(FIELD_LABELS) as (keyof EditableOrder)[]).forEach((k) => {
    let a: string;
    let b: string;
    if (k === "sub_category_id") {
      a = before.sub_category_id ? subCatNameById[before.sub_category_id] ?? before.sub_category_id : "—";
      b = after.sub_category_id ? subCatNameById[after.sub_category_id] ?? after.sub_category_id : "—";
    } else if (k === "tailor_price") {
      a = before.tailor_price == null ? "—" : `₹${Number(before.tailor_price).toFixed(2)}`;
      b = after.tailor_price == null ? "—" : `₹${Number(after.tailor_price).toFixed(2)}`;
    } else {
      a = String(before[k] ?? "");
      b = String(after[k] ?? "");
    }
    if (a !== b) {
      changes.push({
        field: FIELD_LABELS[k as string],
        from: a || "—",
        to: b || "—",
      });
    }
  });
  return changes;
}

export function EditOrderDialog({
  order,
  open,
  onClose,
  onSaved,
}: {
  order: EditableOrder | null;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const { user, workerName } = useAuth();
  const [draft, setDraft] = useState<EditableOrder | null>(order);
  const [saving, setSaving] = useState(false);
  const [allSubCats, setAllSubCats] = useState<SubCategory[]>([]);
  const [linkedIds, setLinkedIds] = useState<string[]>([]);

  useEffect(() => {
    setDraft(order);
  }, [order]);

  useEffect(() => {
    if (!open) return;
    fetchSubCategories().then(setAllSubCats).catch(() => setAllSubCats([]));
  }, [open]);

  useEffect(() => {
    if (!open || !order?.style_id) {
      setLinkedIds([]);
      return;
    }
    fetchStyleSubCategoryIds(order.style_id)
      .then(setLinkedIds)
      .catch(() => setLinkedIds([]));
  }, [open, order?.style_id]);

  const subCatNameById = useMemo(() => {
    const m: Record<string, string> = {};
    allSubCats.forEach((s) => (m[s.id] = s.name));
    return m;
  }, [allSubCats]);

  const availableSubCats = useMemo(() => {
    // If the style has linked sub-cats, filter to those (plus the currently-selected one).
    const allowed = new Set(linkedIds);
    if (draft?.sub_category_id) allowed.add(draft.sub_category_id);
    if (allowed.size === 0) return allSubCats.filter((s) => s.active);
    return allSubCats.filter(
      (s) => allowed.has(s.id) && (s.active || s.id === draft?.sub_category_id)
    );
  }, [allSubCats, linkedIds, draft?.sub_category_id]);

  if (!order || !draft) return null;

  function update<K extends keyof EditableOrder>(k: K, v: EditableOrder[K]) {
    setDraft((d) => (d ? { ...d, [k]: v } : d));
  }

  function applySubCategory(id: string | null) {
    setDraft((d) => {
      if (!d) return d;
      const sc = id ? allSubCats.find((s) => s.id === id) : null;
      // Snapshot tailor price from sub-cat if user hasn't entered an override yet
      const shouldSnapshot =
        sc && (d.tailor_price == null || Number(d.tailor_price) === 0);
      return {
        ...d,
        sub_category_id: id,
        tailor_price: shouldSnapshot ? sc!.tailor_price : d.tailor_price,
      };
    });
  }

  async function save() {
    if (!order || !draft || !user) return;
    const changes = diffString(order, draft, subCatNameById);
    if (changes.length === 0) {
      toast.info("No changes");
      onClose();
      return;
    }
    setSaving(true);
    const { error } = await supabase
      .from("orders")
      .update({
        product_name: draft.product_name,
        size: draft.size,
        customer_name: draft.customer_name,
        customer_address: draft.customer_address,
        customisation: draft.customisation,
        notes: draft.notes,
        sla_deadline: draft.sla_deadline,
        priority: draft.priority ?? "normal",
        sub_category_id: draft.sub_category_id ?? null,
        tailor_price:
          draft.tailor_price === null || draft.tailor_price === undefined
            ? null
            : Number(draft.tailor_price),
      } as any)
      .eq("id", order.id);
    if (error) {
      setSaving(false);
      return toast.error(error.message);
    }
    const summary = changes
      .map((c) => `• ${c.field}: "${c.from}" → "${c.to}"`)
      .join("\n");
    await supabase.from("communication_log").insert({
      order_id: order.id,
      event_type: "order_edited",
      message: `Order edited:\n${summary}`,
      actor_name: workerName ?? user.email ?? "User",
      created_by: user.id,
    });
    setSaving(false);
    toast.success("Order updated");
    onSaved();
    onClose();
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit Order {order.order_no}</DialogTitle>
          <DialogDescription>
            Changes are logged to the order activity log.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
          <Field label="Priority">
            <Select
              value={draft.priority ?? "normal"}
              onValueChange={(v) => update("priority", v as OrderPriority)}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(["urgent", "high", "normal"] as OrderPriority[]).map((p) => (
                  <SelectItem key={p} value={p}>
                    {PRIORITY_LABELS[p]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <Field label="Sub-Category (variant)">
            <Select
              value={draft.sub_category_id ?? NONE}
              onValueChange={(v) => applySubCategory(v === NONE ? null : v)}
            >
              <SelectTrigger>
                <SelectValue placeholder="None" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>— None —</SelectItem>
                {availableSubCats.map((s) => (
                  <SelectItem key={s.id} value={s.id}>
                    {s.name} · ₹{s.tailor_price.toFixed(0)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {linkedIds.length === 0 && order.style_id && (
              <p className="text-[11px] text-muted-foreground mt-1">
                This style has no linked sub-categories. Showing all active variants.
              </p>
            )}
          </Field>

          <Field label="Tailor Price (₹)">
            <div className="flex gap-2">
              <Input
                type="number"
                step="0.01"
                min={0}
                value={draft.tailor_price ?? ""}
                onChange={(e) =>
                  update(
                    "tailor_price",
                    e.target.value === "" ? null : parseFloat(e.target.value)
                  )
                }
                placeholder="Auto-fills from sub-category"
              />
              {draft.sub_category_id && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const sc = allSubCats.find((s) => s.id === draft.sub_category_id);
                    if (sc) update("tailor_price", sc.tailor_price);
                  }}
                >
                  Reset to sub-cat
                </Button>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground mt-1">
              Snapshot saved on the order. Reports & payouts use this value.
            </p>
          </Field>

          <Field label="Product">
            <Input
              value={draft.product_name ?? ""}
              onChange={(e) => update("product_name", e.target.value)}
            />
          </Field>

          <Field label="Size">
            <Input
              value={draft.size ?? ""}
              onChange={(e) => update("size", e.target.value)}
            />
          </Field>

          <Field label="SLA Deadline">
            <Input
              type="date"
              value={draft.sla_deadline ?? ""}
              onChange={(e) => update("sla_deadline", e.target.value || null)}
            />
          </Field>

          <Field label="Customer Name">
            <Input
              value={draft.customer_name ?? ""}
              onChange={(e) => update("customer_name", e.target.value)}
            />
          </Field>

          <Field label="Customer Address">
            <Textarea
              rows={2}
              value={draft.customer_address ?? ""}
              onChange={(e) => update("customer_address", e.target.value)}
            />
          </Field>

          <Field label="Customisation">
            <Textarea
              rows={2}
              value={draft.customisation ?? ""}
              onChange={(e) => update("customisation", e.target.value)}
            />
          </Field>

          <Field label="Internal Notes">
            <Textarea
              rows={2}
              value={draft.notes ?? ""}
              onChange={(e) => update("notes", e.target.value)}
            />
          </Field>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            Save Changes
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}
