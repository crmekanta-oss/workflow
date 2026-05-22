import { useEffect, useState } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/ComingSoon";
import { DataTable, StatusPill } from "@/components/DataTable";
import { toast } from "sonner";
import { Plus, Loader2, Pencil, Trash2, GripVertical, Download, Upload, History } from "lucide-react";
import BulkUploadDialog from "@/components/styles/BulkUploadDialog";
import ImportHistoryDialog from "@/components/styles/ImportHistoryDialog";
import { downloadBasicTemplate, downloadBomTemplate } from "@/components/styles/styleTemplate";
import { ADULT_SIZES, KIDS_SIZES, CATEGORY_OPTIONS, isKidsCategory, type Category as SizeCategory } from "@/lib/sizes";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  fetchSubCategories,
  fetchStyleSubCategoryIds,
  replaceStyleSubCategories,
  type SubCategory,
} from "@/lib/subCategories";

type Category = SizeCategory;

interface StyleRow {
  id: string;
  style_code: string;
  sku: string | null;
  name: string;
  category: Category;
  sub_products: string[];
  tailor_price: number;
  active: boolean;
}

interface ChecklistItem {
  id?: string;
  item_text: string;
  sort_order: number;
}
interface SemiRule {
  id?: string;
  sub_type: string | null;
  semi_stitch_size: string;
  can_fulfil_sizes: string[];
}
interface BomRow {
  id?: string;
  fabric_name: string;
  size: string;
  qty_per_piece: number;
}
interface MeasurementRow {
  id?: string;
  size: string;
  body_part: string;
  value_cm: number | null;
  tolerance_cm: number | null;
}

const SUB_PRODUCTS = ["Dupatta", "Pant", "Blouse", "Other"];
const ADULT_DEFAULTS: Record<string, string[]> = {
  S: ["XS", "S", "M"],
  L: ["L", "XL", "XXL"],
};

const baseSchema = z.object({
  style_code: z.string().trim().min(1).max(20),
  sku: z.string().trim().max(40).optional().nullable(),
  name: z.string().trim().min(1, "Name required").max(120),
  category: z.enum(["women", "men", "kids-girls", "kids-boys"]),
  sub_products: z.array(z.string()),
  tailor_price: z.number().min(0).max(1000000),
  active: z.boolean(),
});

const emptyForm = {
  style_code: "",
  sku: "",
  name: "",
  category: "women" as Category,
  sub_products: [] as string[],
  other_sub_product: "",
  tailor_price: 0,
  active: true,
};

export default function Styles() {
  const [rows, setRows] = useState<StyleRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<StyleRow | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState("basic");
  const [checklist, setChecklist] = useState<ChecklistItem[]>([]);
  const [semiRules, setSemiRules] = useState<SemiRule[]>([]);
  const [kidsSubType, setKidsSubType] = useState<string>("Pavada Sattai");
  const [bom, setBom] = useState<BomRow[]>([]);
  const [measurements, setMeasurements] = useState<MeasurementRow[]>([]);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<StyleRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [allSubCategories, setAllSubCategories] = useState<SubCategory[]>([]);
  const [linkedSubCategoryIds, setLinkedSubCategoryIds] = useState<string[]>([]);

  useEffect(() => {
    fetchSubCategories().then(setAllSubCategories).catch(() => {/* ignore */});
  }, []);

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    const sid = deleteTarget.id;
    // Clean child rows first to avoid orphan references
    await Promise.all([
      supabase.from("style_qc_checklist").delete().eq("style_id", sid),
      supabase.from("style_semi_stitch_rules").delete().eq("style_id", sid),
      supabase.from("style_bom").delete().eq("style_id", sid),
      supabase.from("style_measurements").delete().eq("style_id", sid),
    ]);
    const { error } = await supabase.from("styles").delete().eq("id", sid);
    setDeleting(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setRows((prev) => prev.filter((r) => r.id !== sid));
    toast.success("Style deleted");
    setDeleteTarget(null);
  }

  useEffect(() => {
    load();
  }, []);

  async function load() {
    setLoading(true);
    const { data, error } = await supabase.from("styles").select("*").order("style_code");
    if (error) toast.error(error.message);
    setRows(
      ((data ?? []) as any[]).map((r) => ({
        ...r,
        sub_products: Array.isArray(r.sub_products) ? r.sub_products : [],
      }))
    );
    setLoading(false);
  }

  async function nextStyleCode(): Promise<string> {
    const { data } = await supabase
      .from("styles")
      .select("style_code")
      .like("style_code", "ES-%");
    const max = (data ?? [])
      .map((r) => parseInt(r.style_code.replace("ES-", ""), 10))
      .filter((n) => !isNaN(n))
      .reduce((a, b) => Math.max(a, b), 0);
    return `ES-${String(max + 1).padStart(3, "0")}`;
  }

  async function openNew() {
    const code = await nextStyleCode();
    setEditing(null);
    setForm({ ...emptyForm, style_code: code });
    setChecklist([]);
    setSemiRules([]);
    setBom([]);
    setMeasurements([]);
    setKidsSubType("Pavada Sattai");
    setLinkedSubCategoryIds([]);
    setErrors({});
    setTab("basic");
    setOpen(true);
  }

  async function openEdit(s: StyleRow) {
    setEditing(s);
    setForm({
      style_code: s.style_code,
      sku: s.sku ?? "",
      name: s.name,
      category: s.category,
      sub_products: s.sub_products.filter((p) => SUB_PRODUCTS.includes(p)),
      other_sub_product: s.sub_products.find((p) => !SUB_PRODUCTS.includes(p)) ?? "",
      tailor_price: Number(s.tailor_price),
      active: s.active,
    });
    setErrors({});
    setTab("basic");

    const [cl, sr, b, m, links] = await Promise.all([
      supabase.from("style_qc_checklist").select("*").eq("style_id", s.id).order("sort_order"),
      supabase.from("style_semi_stitch_rules").select("*").eq("style_id", s.id),
      supabase.from("style_bom").select("*").eq("style_id", s.id),
      supabase.from("style_measurements").select("*").eq("style_id", s.id).order("sort_order"),
      fetchStyleSubCategoryIds(s.id).catch(() => [] as string[]),
    ]);
    setChecklist((cl.data ?? []) as ChecklistItem[]);
    setLinkedSubCategoryIds(links);
    setSemiRules(
      ((sr.data ?? []) as any[]).map((r) => ({
        ...r,
        can_fulfil_sizes: Array.isArray(r.can_fulfil_sizes) ? r.can_fulfil_sizes : [],
      }))
    );
    setKidsSubType((sr.data?.[0] as any)?.sub_type ?? "Pavada Sattai");
    setBom(((b.data ?? []) as any[]).map((r) => ({ ...r, qty_per_piece: Number(r.qty_per_piece) })));
    setMeasurements(
      ((m.data ?? []) as any[]).map((r) => ({
        id: r.id,
        size: r.size,
        body_part: r.body_part,
        value_cm: r.value_cm == null ? null : Number(r.value_cm),
        tolerance_cm: r.tolerance_cm == null ? null : Number(r.tolerance_cm),
      }))
    );
    setOpen(true);
  }

  function kidsCanFulfil(sub: string, idx: number): string[] {
    if (sub === "Pavada Sattai") {
      return KIDS_SIZES.slice(Math.max(0, idx - 2), idx + 1);
    }
    // Frock — 2 down, 1 up
    return KIDS_SIZES.slice(Math.max(0, idx - 2), idx + 2);
  }

  async function save() {
    const merged = {
      style_code: form.style_code,
      sku: form.sku?.trim() ? form.sku.trim() : null,
      name: form.name,
      category: form.category,
      sub_products: [
        ...form.sub_products.filter((p) => p !== "Other"),
        ...(form.sub_products.includes("Other") && form.other_sub_product
          ? [form.other_sub_product.trim()]
          : []),
      ],
      tailor_price: form.tailor_price,
      active: form.active,
    };
    const parsed = baseSchema.safeParse(merged);
    if (!parsed.success) {
      const e: Record<string, string> = {};
      parsed.error.issues.forEach((i) => (e[i.path[0] as string] = i.message));
      setErrors(e);
      setTab("basic");
      return;
    }

    setSaving(true);
    const insertPayload = {
      style_code: parsed.data.style_code,
      sku: parsed.data.sku ?? null,
      name: parsed.data.name,
      category: parsed.data.category,
      sub_products: parsed.data.sub_products,
      tailor_price: parsed.data.tailor_price,
      active: parsed.data.active,
    };
    let styleId = editing?.id;
    if (editing) {
      const { error } = await supabase.from("styles").update(insertPayload).eq("id", editing.id);
      if (error) {
        setSaving(false);
        toast.error(error.message);
        return;
      }
    } else {
      const { data, error } = await supabase
        .from("styles")
        .insert([insertPayload])
        .select("id")
        .single();
      if (error) {
        setSaving(false);
        toast.error(error.message);
        return;
      }
      styleId = data.id;
    }
    if (!styleId) {
      setSaving(false);
      return;
    }

    // Replace child rows (simpler than diff)
    await Promise.all([
      supabase.from("style_qc_checklist").delete().eq("style_id", styleId),
      supabase.from("style_semi_stitch_rules").delete().eq("style_id", styleId),
      supabase.from("style_bom").delete().eq("style_id", styleId),
      supabase.from("style_measurements").delete().eq("style_id", styleId),
    ]);

    if (checklist.length) {
      await supabase.from("style_qc_checklist").insert(
        checklist.map((c, i) => ({
          style_id: styleId,
          item_text: c.item_text,
          sort_order: i,
        }))
      );
    }
    if (semiRules.length) {
      await supabase.from("style_semi_stitch_rules").insert(
        semiRules.map((r) => ({
          style_id: styleId,
          sub_type: isKidsCategory(form.category) ? kidsSubType : null,
          semi_stitch_size: r.semi_stitch_size,
          can_fulfil_sizes: r.can_fulfil_sizes,
        }))
      );
    }
    if (bom.length) {
      await supabase.from("style_bom").insert(
        bom.map((r) => ({
          style_id: styleId,
          fabric_name: r.fabric_name,
          size: r.size,
          qty_per_piece: r.qty_per_piece,
        }))
      );
    }
    const cleanMeas = measurements.filter((m) => m.size && m.body_part);
    if (cleanMeas.length) {
      await supabase.from("style_measurements").insert(
        cleanMeas.map((m, i) => ({
          style_id: styleId,
          size: m.size,
          body_part: m.body_part.trim(),
          value_cm: m.value_cm,
          tolerance_cm: m.tolerance_cm ?? 1.0,
          sort_order: i,
        }))
      );
    }

    try {
      await replaceStyleSubCategories(styleId, linkedSubCategoryIds);
    } catch (e: any) {
      toast.error(`Sub-category links: ${e.message}`);
    }

    setSaving(false);
    toast.success(editing ? "Style updated" : "Style created");
    setOpen(false);
    load();
  }

  return (
    <div className="p-4 md:p-6 max-w-6xl mx-auto">
      <PageHeader
        title="Styles"
        description="Catalog with BOM, QC checklist & size rules"
        action={
          <div className="flex flex-col items-end gap-1">
            <div className="flex flex-wrap gap-2">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm">
                    <Download className="h-4 w-4" /> Download Template
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={downloadBasicTemplate}>
                    Style Basic Info CSV
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={downloadBomTemplate}>
                    Style BOM CSV
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button variant="outline" size="sm" onClick={() => setBulkOpen(true)}>
                <Upload className="h-4 w-4" /> Bulk Upload
              </Button>
              <Button onClick={openNew} size="sm">
                <Plus className="h-4 w-4" /> Add Style
              </Button>
            </div>
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
            >
              <History className="h-3 w-3" /> Import History
            </button>
          </div>
        }
      />

      {loading ? (
        <div className="flex justify-center py-10">
          <Loader2 className="animate-spin text-muted-foreground" />
        </div>
      ) : (
        <DataTable
          rows={rows}
          searchKeys={["name", "style_code", "sku"]}
          columns={[
            {
              key: "code",
              header: "Style Code",
              cell: (r) => <span className="font-mono text-xs">{r.style_code}</span>,
              sortValue: (r) => r.style_code,
            },
            {
              key: "sku",
              header: "SKU",
              cell: (r) =>
                r.sku ? (
                  <span className="font-mono text-xs">{r.sku}</span>
                ) : (
                  <span className="text-xs text-muted-foreground">—</span>
                ),
              sortValue: (r) => (r.sku ?? "").toLowerCase(),
            },
            {
              key: "name",
              header: "Style Name",
              cell: (r) => <span className="font-medium">{r.name}</span>,
              sortValue: (r) => r.name.toLowerCase(),
            },
            {
              key: "cat",
              header: "Category",
              cell: (r) => (
                <span className="capitalize text-sm">{r.category}</span>
              ),
              sortValue: (r) => r.category,
            },
            {
              key: "subs",
              header: "Sub-Products",
              cell: (r) =>
                r.sub_products.length ? (
                  <div className="flex flex-wrap gap-1">
                    {r.sub_products.map((p) => (
                      <span key={p} className="status-pill bg-muted text-foreground">
                        {p}
                      </span>
                    ))}
                  </div>
                ) : (
                  "—"
                ),
            },
            {
              key: "price",
              header: "Tailor ₹",
              cell: (r) => `₹${Number(r.tailor_price).toFixed(2)}`,
              sortValue: (r) => Number(r.tailor_price),
            },
            { key: "status", header: "Status", cell: (r) => <StatusPill active={r.active} /> },
            {
              key: "actions",
              header: "",
              cell: (r) => (
                <div className="inline-flex gap-1">
                  <Button size="sm" variant="ghost" onClick={() => openEdit(r)}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setDeleteTarget(r)}
                    className="text-destructive hover:text-destructive hover:bg-destructive/10"
                    title="Delete style"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ),
            },
          ]}
        />
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Style" : "Add Style"}</DialogTitle>
          </DialogHeader>

          <Tabs value={tab} onValueChange={setTab}>
            <TabsList className="grid grid-cols-5 w-full">
              <TabsTrigger value="basic">Basic</TabsTrigger>
              <TabsTrigger value="qc">QC List</TabsTrigger>
              <TabsTrigger value="size">Size Rules</TabsTrigger>
              <TabsTrigger value="bom">BOM</TabsTrigger>
              <TabsTrigger value="measurements">Measurements</TabsTrigger>
            </TabsList>

            {/* BASIC */}
            <TabsContent value="basic" className="space-y-3 mt-4">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Style Code" error={errors.style_code} required>
                  <Input
                    value={form.style_code}
                    onChange={(e) => setForm({ ...form, style_code: e.target.value })}
                  />
                </Field>
                <Field label="Category" required>
                  <Select
                    value={form.category}
                    onValueChange={(v: Category) => setForm({ ...form, category: v })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CATEGORY_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              </div>
              <Field label="Style Name" error={errors.name} required>
                <Input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </Field>
              <Field label="SKU" error={errors.sku}>
                <Input
                  value={form.sku}
                  onChange={(e) => setForm({ ...form, sku: e.target.value })}
                  placeholder="e.g. MADHURI-PKG (Ekanta internal SKU)"
                />
              </Field>
              <Field label="Sub-Products">
                <div className="flex flex-wrap gap-3">
                  {SUB_PRODUCTS.map((sp) => (
                    <label key={sp} className="flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={form.sub_products.includes(sp)}
                        onCheckedChange={(checked) => {
                          setForm({
                            ...form,
                            sub_products: checked
                              ? [...form.sub_products, sp]
                              : form.sub_products.filter((p) => p !== sp),
                          });
                        }}
                      />
                      {sp}
                    </label>
                  ))}
                </div>
                {form.sub_products.includes("Other") && (
                  <Input
                    placeholder="Specify other sub-product"
                    value={form.other_sub_product}
                    onChange={(e) => setForm({ ...form, other_sub_product: e.target.value })}
                    className="mt-2"
                  />
                )}
              </Field>
              <Field label="Tailor Price / Piece (₹)" required>
                <Input
                  type="number"
                  step="0.01"
                  min={0}
                  value={form.tailor_price}
                  onChange={(e) =>
                    setForm({ ...form, tailor_price: parseFloat(e.target.value || "0") })
                  }
                />
              </Field>

              <Field label="Sub-Categories (variants)">
                <div className="space-y-2 rounded-md border p-3">
                  {allSubCategories.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      No sub-categories defined yet. Create them under Settings → Sub-Categories.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {allSubCategories
                        .filter((sc) => sc.active || linkedSubCategoryIds.includes(sc.id))
                        .map((sc) => {
                          const checked = linkedSubCategoryIds.includes(sc.id);
                          return (
                            <label
                              key={sc.id}
                              className={`inline-flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-sm cursor-pointer ${checked ? "border-primary bg-primary/5" : "border-border"}`}
                            >
                              <Checkbox
                                checked={checked}
                                onCheckedChange={(v) => {
                                  setLinkedSubCategoryIds((prev) =>
                                    v ? [...prev, sc.id] : prev.filter((x) => x !== sc.id)
                                  );
                                }}
                              />
                              <span>{sc.name}</span>
                              <span className="text-xs text-muted-foreground">
                                ₹{sc.tailor_price.toFixed(0)} · {sc.qc_checklist.length} QC
                              </span>
                            </label>
                          );
                        })}
                    </div>
                  )}
                  {linkedSubCategoryIds.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {linkedSubCategoryIds.map((id) => {
                        const sc = allSubCategories.find((x) => x.id === id);
                        if (!sc) return null;
                        return (
                          <Button
                            key={id}
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setForm((f) => ({ ...f, tailor_price: sc.tailor_price }));
                              setChecklist(
                                sc.qc_checklist.map((t, idx) => ({
                                  item_text: t,
                                  sort_order: idx,
                                }))
                              );
                              toast.success(`Loaded defaults from "${sc.name}"`);
                              setTab("qc");
                            }}
                          >
                            Use defaults from "{sc.name}"
                          </Button>
                        );
                      })}
                    </div>
                  )}
                  <p className="text-[11px] text-muted-foreground">
                    Selecting sub-categories lets order noting pick a variant. Click "Use defaults"
                    to copy that variant's QC checklist & tailor price into this style.
                  </p>
                  {linkedSubCategoryIds.length > 0 && (
                    <p className="text-[11px] text-warning-foreground bg-warning/10 border border-warning/30 rounded px-2 py-1">
                      ⚠ Clicking "Use defaults" overwrites this style's QC checklist and tailor price.
                    </p>
                  )}
                </div>
              </Field>

              <div className="flex items-center justify-between">
                <Label>Active</Label>
                <Switch
                  checked={form.active}
                  onCheckedChange={(v) => setForm({ ...form, active: v })}
                />
              </div>
            </TabsContent>

            {/* QC */}
            <TabsContent value="qc" className="space-y-2 mt-4">
              <p className="text-sm text-muted-foreground">
                Items that load automatically during QC for this style.
              </p>
              {checklist.map((c, i) => (
                <div key={i} className="flex items-center gap-2">
                  <GripVertical className="h-4 w-4 text-muted-foreground" />
                  <Input
                    value={c.item_text}
                    onChange={(e) => {
                      const next = [...checklist];
                      next[i].item_text = e.target.value;
                      setChecklist(next);
                    }}
                    placeholder="e.g. Stitching — No loose threads"
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setChecklist(checklist.filter((_, j) => j !== i))}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  setChecklist([...checklist, { item_text: "", sort_order: checklist.length }])
                }
              >
                <Plus className="h-4 w-4" /> Add checklist item
              </Button>
            </TabsContent>

            {/* SIZE RULES */}
            <TabsContent value="size" className="space-y-3 mt-4">
              {!isKidsCategory(form.category) ? (
                <>
                  <p className="text-sm text-muted-foreground">
                    Map a semi-stitch size → which final sizes it can fulfil.
                  </p>
                  {semiRules.map((rule, i) => (
                    <div key={i} className="border rounded-md p-3 space-y-2">
                      <div className="flex items-center gap-2">
                        <Select
                          value={rule.semi_stitch_size}
                          onValueChange={(v) => {
                            const next = [...semiRules];
                            next[i].semi_stitch_size = v;
                            if (ADULT_DEFAULTS[v]) next[i].can_fulfil_sizes = ADULT_DEFAULTS[v];
                            setSemiRules(next);
                          }}
                        >
                          <SelectTrigger className="w-32">
                            <SelectValue placeholder="Size" />
                          </SelectTrigger>
                          <SelectContent>
                            {ADULT_SIZES.map((s) => (
                              <SelectItem key={s} value={s}>
                                {s}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <span className="text-sm text-muted-foreground">can fulfil:</span>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="ml-auto"
                          onClick={() => setSemiRules(semiRules.filter((_, j) => j !== i))}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {ADULT_SIZES.map((s) => (
                          <label key={s} className="flex items-center gap-1 text-xs">
                            <Checkbox
                              checked={rule.can_fulfil_sizes.includes(s)}
                              onCheckedChange={(checked) => {
                                const next = [...semiRules];
                                next[i].can_fulfil_sizes = checked
                                  ? [...rule.can_fulfil_sizes, s]
                                  : rule.can_fulfil_sizes.filter((x) => x !== s);
                                setSemiRules(next);
                              }}
                            />
                            {s}
                          </label>
                        ))}
                      </div>
                    </div>
                  ))}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setSemiRules([
                        ...semiRules,
                        { semi_stitch_size: "S", can_fulfil_sizes: ADULT_DEFAULTS.S, sub_type: null },
                      ])
                    }
                  >
                    <Plus className="h-4 w-4" /> Add rule
                  </Button>
                </>
              ) : (
                <>
                  <Field label="Kids Sub-Type">
                    <Select value={kidsSubType} onValueChange={setKidsSubType}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Pavada Sattai">Pavada Sattai (2 down)</SelectItem>
                        <SelectItem value="Frock">Frock (2 down, 1 up)</SelectItem>
                        <SelectItem value="Other">Other</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                  <p className="text-xs text-muted-foreground">
                    Auto-calculated below based on kids size sequence.
                  </p>
                  <div className="border rounded-md divide-y">
                    {KIDS_SIZES.map((size, idx) => {
                      const fulfil = kidsCanFulfil(kidsSubType, idx);
                      return (
                        <div
                          key={size}
                          className="flex items-center gap-2 p-2 text-xs"
                        >
                          <span className="font-mono w-16">{size}</span>
                          <span className="text-muted-foreground">→</span>
                          <span className="text-foreground">{fulfil.join(", ")}</span>
                        </div>
                      );
                    })}
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSemiRules(
                        KIDS_SIZES.map((size, idx) => ({
                          semi_stitch_size: size,
                          can_fulfil_sizes: kidsCanFulfil(kidsSubType, idx),
                          sub_type: kidsSubType,
                        }))
                      );
                      toast.success("Kids size rules generated");
                    }}
                  >
                    Generate rules from preview
                  </Button>
                </>
              )}
            </TabsContent>

            {/* BOM */}
            <TabsContent value="bom" className="space-y-2 mt-4">
              <p className="text-sm text-muted-foreground">
                Fabric requirements per size — used for cutting & stock.
              </p>
              {bom.map((r, i) => (
                <div key={i} className="grid grid-cols-12 gap-2 items-center">
                  <Input
                    className="col-span-5"
                    placeholder="Fabric name"
                    value={r.fabric_name}
                    onChange={(e) => {
                      const next = [...bom];
                      next[i].fabric_name = e.target.value;
                      setBom(next);
                    }}
                  />
                  <Input
                    className="col-span-3"
                    placeholder="Size"
                    value={r.size}
                    onChange={(e) => {
                      const next = [...bom];
                      next[i].size = e.target.value;
                      setBom(next);
                    }}
                  />
                  <Input
                    className="col-span-3"
                    type="number"
                    step="0.01"
                    placeholder="m / pc"
                    value={r.qty_per_piece}
                    onChange={(e) => {
                      const next = [...bom];
                      next[i].qty_per_piece = parseFloat(e.target.value || "0");
                      setBom(next);
                    }}
                  />
                  <Button
                    variant="ghost"
                    size="icon"
                    className="col-span-1"
                    onClick={() => setBom(bom.filter((_, j) => j !== i))}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setBom([...bom, { fabric_name: "", size: "", qty_per_piece: 0 }])}
                >
                  <Plus className="h-4 w-4" /> Add row
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const sizes = isKidsCategory(form.category) ? KIDS_SIZES : ADULT_SIZES;
                    const fabric = prompt("Fabric name to add across all sizes?");
                    if (!fabric) return;
                    setBom([
                      ...bom,
                      ...sizes.map((s) => ({ fabric_name: fabric, size: s, qty_per_piece: 0 })),
                    ]);
                  }}
                >
                  Bulk add (one fabric × all sizes)
                </Button>
              </div>
            </TabsContent>

            <TabsContent value="measurements" className="space-y-2 mt-4">
              <p className="text-xs text-muted-foreground">
                Measurement chart used as reference during QC inspections.
                Add one row per body part × size with target value (cm) and tolerance.
              </p>
              <div className="rounded-lg border max-h-[420px] overflow-y-auto">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50 text-xs">
                    <tr>
                      <th className="text-left p-2">Body Part</th>
                      <th className="text-left p-2 w-28">Size</th>
                      <th className="text-left p-2 w-24">Value (cm)</th>
                      <th className="text-left p-2 w-24">± Tol (cm)</th>
                      <th className="w-10"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {measurements.map((m, i) => (
                      <tr key={i} className="border-t">
                        <td className="p-1.5">
                          <Input
                            value={m.body_part}
                            placeholder="Chest, Waist, Length…"
                            onChange={(e) => {
                              const next = [...measurements];
                              next[i] = { ...next[i], body_part: e.target.value };
                              setMeasurements(next);
                            }}
                          />
                        </td>
                        <td className="p-1.5">
                          <Select
                            value={m.size}
                            onValueChange={(v) => {
                              const next = [...measurements];
                              next[i] = { ...next[i], size: v };
                              setMeasurements(next);
                            }}
                          >
                            <SelectTrigger className="h-9">
                              <SelectValue placeholder="Size" />
                            </SelectTrigger>
                            <SelectContent>
                              {(isKidsCategory(form.category) ? KIDS_SIZES : ADULT_SIZES).map((s) => (
                                <SelectItem key={s} value={s}>
                                  {s}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </td>
                        <td className="p-1.5">
                          <Input
                            type="number"
                            step="0.1"
                            value={m.value_cm ?? ""}
                            onChange={(e) => {
                              const next = [...measurements];
                              next[i] = {
                                ...next[i],
                                value_cm: e.target.value === "" ? null : Number(e.target.value),
                              };
                              setMeasurements(next);
                            }}
                          />
                        </td>
                        <td className="p-1.5">
                          <Input
                            type="number"
                            step="0.1"
                            value={m.tolerance_cm ?? ""}
                            placeholder="1.0"
                            onChange={(e) => {
                              const next = [...measurements];
                              next[i] = {
                                ...next[i],
                                tolerance_cm:
                                  e.target.value === "" ? null : Number(e.target.value),
                              };
                              setMeasurements(next);
                            }}
                          />
                        </td>
                        <td className="p-1.5 text-right">
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() =>
                              setMeasurements(measurements.filter((_, j) => j !== i))
                            }
                          >
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                    {measurements.length === 0 && (
                      <tr>
                        <td colSpan={5} className="p-6 text-center text-xs text-muted-foreground">
                          No measurements yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setMeasurements([
                      ...measurements,
                      { body_part: "", size: "", value_cm: null, tolerance_cm: 1.0 },
                    ])
                  }
                >
                  <Plus className="h-4 w-4" /> Add row
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const part = prompt("Body part to add across all sizes?");
                    if (!part) return;
                    const sizes = isKidsCategory(form.category) ? KIDS_SIZES : ADULT_SIZES;
                    setMeasurements([
                      ...measurements,
                      ...sizes.map((s) => ({
                        body_part: part,
                        size: s,
                        value_cm: null,
                        tolerance_cm: 1.0,
                      })),
                    ]);
                  }}
                >
                  Bulk add (one body part × all sizes)
                </Button>
              </div>
            </TabsContent>
          </Tabs>

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={save} disabled={saving}>
              {saving && <Loader2 className="animate-spin h-4 w-4" />}
              {editing ? "Save" : "Create Style"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <BulkUploadDialog
        open={bulkOpen}
        onOpenChange={setBulkOpen}
        onComplete={load}
      />
      <ImportHistoryDialog open={historyOpen} onOpenChange={setHistoryOpen} />

      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete style?</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this style? This cannot be undone.
              {deleteTarget && (
                <span className="block mt-2 font-medium text-foreground">
                  {deleteTarget.style_code} — {deleteTarget.name}
                </span>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); confirmDelete(); }}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Field({
  label,
  error,
  required,
  children,
}: {
  label: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-sm">
        {label} {required && <span className="text-destructive">*</span>}
      </Label>
      {children}
      {error && <p className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
