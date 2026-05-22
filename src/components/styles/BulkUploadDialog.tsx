import { useEffect, useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, Upload, FileText, Download, AlertCircle, CheckCircle2, Info } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { parseCSV, rowsToObjects, toCSV, downloadCSV } from "@/lib/csv";
import { ADULT_SIZES, KIDS_SIZES } from "./styleTemplate";
import { fetchSubCategories, type SubCategory } from "@/lib/subCategories";

type Severity = "ok" | "warn" | "error";
type Category = "women" | "men" | "kids-girls" | "kids-boys";

const VALID_CATEGORIES: Category[] = ["women", "men", "kids-girls", "kids-boys"];
const CATEGORY_ALIASES: Record<string, Category> = {
  women: "women",
  woman: "women",
  ladies: "women",
  female: "women",
  men: "men",
  man: "men",
  male: "men",
  "kids-girls": "kids-girls",
  "kids girls": "kids-girls",
  "kids-girl": "kids-girls",
  girls: "kids-girls",
  "kids-boys": "kids-boys",
  "kids boys": "kids-boys",
  "kids-boy": "kids-boys",
  boys: "kids-boys",
  // Legacy fallbacks
  adult: "women",
  kids: "kids-girls",
};

interface BasicRow {
  rowNum: number;
  style_code: string;
  name: string;
  category: Category | "";
  sub_category_name: string;
  sub_category_id: string | null;
  sub_category_status: "matched" | "missing" | "none";
  sub_products: string[];
  tailor_price: number;
  active: boolean;
  severity: Severity;
  messages: string[];
  raw: Record<string, string>;
}

interface BomValidatedRow {
  rowNum: number;
  style_name: string;
  fabric_name: string;
  size: string;
  qty_per_piece: number;
  severity: Severity;
  messages: string[];
  raw: Record<string, string>;
}

interface DupChoice {
  [styleName: string]: "skip" | "overwrite";
}

const VALID_SUB = ["Dupatta", "Pant", "Blouse", "Other"];

export default function BulkUploadDialog({
  open,
  onOpenChange,
  onComplete,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onComplete: () => void;
}) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [basicFile, setBasicFile] = useState<File | null>(null);
  const [bomFile, setBomFile] = useState<File | null>(null);
  const [basicRows, setBasicRows] = useState<BasicRow[]>([]);
  const [bomRows, setBomRows] = useState<BomValidatedRow[]>([]);
  const [existingNames, setExistingNames] = useState<Set<string>>(new Set());
  const [validating, setValidating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [dupChoice, setDupChoice] = useState<DupChoice>({});
  const [bulkDup, setBulkDup] = useState<"skip" | "overwrite">("skip");
  const [subCategories, setSubCategories] = useState<SubCategory[]>([]);

  useEffect(() => {
    if (!open) {
      setStep(1);
      setBasicFile(null);
      setBomFile(null);
      setBasicRows([]);
      setBomRows([]);
      setDupChoice({});
      setBulkDup("skip");
    } else {
      fetchSubCategories().then(setSubCategories).catch(() => setSubCategories([]));
    }
  }, [open]);

  const summary = useMemo(() => {
    const validBasic = basicRows.filter((r) => r.severity !== "error").length;
    const errBasic = basicRows.filter((r) => r.severity === "error").length;
    const validBom = bomRows.filter((r) => r.severity !== "error").length;
    const errBom = bomRows.filter((r) => r.severity === "error").length;
    const dups = basicRows.filter(
      (r) => r.severity !== "error" && existingNames.has(r.name.toLowerCase())
    );
    const withSub = basicRows.filter(
      (r) => r.severity !== "error" && r.sub_category_status === "matched"
    ).length;
    const withoutSub = basicRows.filter(
      (r) =>
        r.severity !== "error" &&
        (r.sub_category_status === "none" || r.sub_category_status === "missing")
    ).length;
    return { validBasic, errBasic, validBom, errBom, dups, withSub, withoutSub };
  }, [basicRows, bomRows, existingNames]);

  function readFile(f: File): Promise<string> {
    return new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result ?? ""));
      r.onerror = () => rej(r.error);
      r.readAsText(f);
    });
  }

  async function nextCodeBase(): Promise<number> {
    const { data } = await supabase
      .from("styles")
      .select("style_code")
      .like("style_code", "ES-%");
    const max = (data ?? [])
      .map((r: any) => parseInt(String(r.style_code).replace("ES-", ""), 10))
      .filter((n) => !isNaN(n))
      .reduce((a, b) => Math.max(a, b), 0);
    return max;
  }

  function normalizeCategory(raw: string): Category | "" {
    const key = raw.toLowerCase().trim().replace(/_/g, "-").replace(/\s+/g, " ");
    if (VALID_CATEGORIES.includes(key as Category)) return key as Category;
    return CATEGORY_ALIASES[key] ?? "";
  }

  async function validate() {
    if (!basicFile) {
      toast.error("Please upload the Style Basic Info CSV first");
      return;
    }
    setValidating(true);
    try {
      const [basicText, bomText] = await Promise.all([
        readFile(basicFile),
        bomFile ? readFile(bomFile) : Promise.resolve(""),
      ]);

      const basicObjs = rowsToObjects(parseCSV(basicText)).filter(
        (r) =>
          !Object.values(r).every((v) => v.trim().startsWith("#") || v.trim() === "")
      );

      const { data: existing } = await supabase.from("styles").select("name, style_code");
      const existingSet = new Set((existing ?? []).map((s: any) => String(s.name).toLowerCase()));
      const existingCodes = new Set((existing ?? []).map((s: any) => String(s.style_code)));
      setExistingNames(existingSet);

      // Sub-category lookup map (case-insensitive, whitespace-trimmed)
      const subByName = new Map<string, SubCategory>();
      subCategories.forEach((sc) => {
        subByName.set(sc.name.toLowerCase().trim(), sc);
      });

      // Helper to find sub-category column under several aliases
      const subColAliases = ["Sub-Category", "Sub Category", "sub_category", "SubCategory"];
      function getSubCategoryCell(r: Record<string, string>): string {
        for (const k of subColAliases) {
          if (r[k] != null && r[k].trim() !== "") return r[k];
        }
        return "";
      }

      const seenInFile = new Set<string>();
      const validatedBasic: BasicRow[] = basicObjs.map((r, idx) => {
        const messages: string[] = [];
        let severity: Severity = "ok";

        const name = (r["Style Name"] ?? "").trim();
        const codeRaw = (r["Style Code"] ?? "").trim();
        const catRaw = (r["Category"] ?? "").trim();
        const subCatRaw = getSubCategoryCell(r).trim();
        const subRaw = (r["Sub Products"] ?? "").trim();
        const priceRaw = (r["Tailor Price Per Piece"] ?? "").trim();
        const activeRaw = (r["Active"] ?? "TRUE").trim().toUpperCase();

        if (!name) {
          messages.push("Style Name is blank — required");
          severity = "error";
        } else if (seenInFile.has(name.toLowerCase())) {
          messages.push(`Duplicate Style Name in upload file: "${name}"`);
          severity = "error";
        }
        seenInFile.add(name.toLowerCase());

        const cat = normalizeCategory(catRaw);
        if (!cat) {
          messages.push(
            `Category must be Women, Men, Kids-Girls, or Kids-Boys — found "${catRaw}"`
          );
          severity = "error";
        }

        // Sub-category lookup
        let subCategoryId: string | null = null;
        let subCategoryStatus: BasicRow["sub_category_status"] = "none";
        let resolvedTailorPrice: number | null = null;
        if (subCatRaw) {
          const match = subByName.get(subCatRaw.toLowerCase().trim());
          if (match) {
            subCategoryId = match.id;
            subCategoryStatus = "matched";
            resolvedTailorPrice = match.tailor_price;
          } else {
            subCategoryStatus = "missing";
            messages.push(
              `Sub-category "${subCatRaw}" not found. Style will import without mapping.`
            );
            if (severity === "ok") severity = "warn";
          }
        }

        const subs = subRaw
          ? subRaw.split(",").map((s) => s.trim()).filter(Boolean)
          : [];
        subs.forEach((s) => {
          if (!VALID_SUB.includes(s) && severity !== "error") {
            messages.push(`Sub Product "${s}" not recognised — saved as-is`);
            if (severity === "ok") severity = "warn";
          }
        });

        let code = codeRaw;
        if (!code) {
          messages.push("Style Code blank — will be auto-generated");
          if (severity === "ok") severity = "warn";
        } else if (existingCodes.has(code)) {
          messages.push(`Style Code "${code}" already exists`);
          severity = "error";
        }

        // Tailor price: explicit cell wins, else inherit from sub-category, else 0
        let price = parseFloat(priceRaw || "0");
        if (priceRaw && isNaN(price)) {
          messages.push(`Tailor Price must be a number — found "${priceRaw}"`);
          severity = "error";
          price = 0;
        }
        if (!priceRaw && resolvedTailorPrice != null) {
          price = resolvedTailorPrice;
        }

        const active = activeRaw === "TRUE" || activeRaw === "1" || activeRaw === "YES";

        if (name && existingSet.has(name.toLowerCase()) && severity !== "error") {
          messages.push(`Style "${name}" already exists — choose Skip or Overwrite`);
          if (severity === "ok") severity = "warn";
        }

        return {
          rowNum: idx + 2,
          style_code: code,
          name,
          category: cat,
          sub_category_name: subCatRaw,
          sub_category_id: subCategoryId,
          sub_category_status: subCategoryStatus,
          sub_products: subs,
          tailor_price: isNaN(price) ? 0 : price,
          active,
          severity,
          messages,
          raw: r,
        };
      });

      const namesAvailable = new Set<string>([
        ...Array.from(existingSet),
        ...validatedBasic
          .filter((b) => b.severity !== "error")
          .map((b) => b.name.toLowerCase()),
      ]);

      let validatedBom: BomValidatedRow[] = [];
      if (bomText) {
        const bomObjs = rowsToObjects(parseCSV(bomText)).filter(
          (r) =>
            !Object.values(r).every((v) => v.trim().startsWith("#") || v.trim() === "")
        );
        validatedBom = bomObjs.map((r, idx) => {
          const messages: string[] = [];
          let severity: Severity = "ok";
          const styleName = (r["Style Name"] ?? "").trim();
          const fabric = (r["Fabric Name"] ?? "").trim();
          const size = (r["Size"] ?? "").trim();
          const qtyRaw = (r["Qty Per Piece (metres)"] ?? "").trim();

          if (!styleName) {
            messages.push("Style Name blank — required");
            severity = "error";
          } else if (!namesAvailable.has(styleName.toLowerCase())) {
            messages.push(
              `BOM row: Style Name "${styleName}" not found in uploaded basic info or existing styles`
            );
            severity = "error";
          }
          if (!fabric) {
            messages.push("Fabric Name blank — required");
            severity = "error";
          }
          if (!size) {
            messages.push("Size blank — required");
            severity = "error";
          } else if (!ADULT_SIZES.includes(size) && !KIDS_SIZES.includes(size)) {
            messages.push(`Size "${size}" not standard — saved as-is`);
            if (severity === "ok") severity = "warn";
          }
          const qty = parseFloat(qtyRaw || "0");
          if (!qtyRaw || isNaN(qty)) {
            messages.push(`Qty Per Piece must be a number — found "${qtyRaw}"`);
            severity = "error";
          }
          return {
            rowNum: idx + 2,
            style_name: styleName,
            fabric_name: fabric,
            size,
            qty_per_piece: isNaN(qty) ? 0 : qty,
            severity,
            messages,
            raw: r,
          };
        });
      }

      setBasicRows(validatedBasic);
      setBomRows(validatedBom);
      setStep(2);
    } catch (e: any) {
      toast.error(e.message || "Failed to read CSV");
    } finally {
      setValidating(false);
    }
  }

  function downloadErrorReport() {
    const out: (string | number)[][] = [
      ["File", "Row #", "Severity", "Style Name", "Details", "Reasons"],
    ];
    basicRows
      .filter((r) => r.severity === "error")
      .forEach((r) =>
        out.push([
          "BasicInfo",
          r.rowNum,
          r.severity,
          r.name,
          `Code=${r.style_code} | Cat=${r.category} | Sub=${r.sub_category_name}`,
          r.messages.join("; "),
        ])
      );
    bomRows
      .filter((r) => r.severity === "error")
      .forEach((r) =>
        out.push([
          "BOM",
          r.rowNum,
          r.severity,
          r.style_name,
          `${r.fabric_name} | ${r.size} | ${r.qty_per_piece}`,
          r.messages.join("; "),
        ])
      );
    downloadCSV("Workchart_StyleMaster_Errors.csv", toCSV(out));
  }

  async function runImport() {
    setImporting(true);
    let imported = 0;
    let bomImported = 0;
    let subLinked = 0;
    const failures: { row: number; reason: string }[] = [];

    try {
      let codeCounter = await nextCodeBase();
      const nameToId = new Map<string, string>();

      const { data: existing } = await supabase
        .from("styles")
        .select("id, name, style_code");
      const existingByName = new Map<string, { id: string; style_code: string }>();
      (existing ?? []).forEach((s: any) =>
        existingByName.set(String(s.name).toLowerCase(), { id: s.id, style_code: s.style_code })
      );

      // Track per-style sub-category linkage for after-insert work
      const subCatToLink: Array<{ styleId: string; sub: SubCategory }> = [];

      for (const r of basicRows) {
        if (r.severity === "error") continue;
        const isDup = existingByName.has(r.name.toLowerCase());
        const choice = isDup ? dupChoice[r.name] ?? bulkDup : "create";
        if (isDup && choice === "skip") {
          const ex = existingByName.get(r.name.toLowerCase())!;
          nameToId.set(r.name.toLowerCase(), ex.id);
          continue;
        }

        let code = r.style_code;
        if (!code) {
          codeCounter += 1;
          code = `ES-${String(codeCounter).padStart(3, "0")}`;
        }

        const payload = {
          style_code: code,
          name: r.name,
          category: (r.category || "women") as Category,
          sub_products: r.sub_products,
          tailor_price: r.tailor_price,
          active: r.active,
        };

        let styleId: string | null = null;
        if (isDup && choice === "overwrite") {
          const ex = existingByName.get(r.name.toLowerCase())!;
          const { error } = await supabase
            .from("styles")
            .update(payload)
            .eq("id", ex.id);
          if (error) {
            failures.push({ row: r.rowNum, reason: error.message });
            continue;
          }
          styleId = ex.id;
          nameToId.set(r.name.toLowerCase(), ex.id);
          imported++;
        } else {
          const { data, error } = await supabase
            .from("styles")
            .insert([payload])
            .select("id")
            .single();
          if (error) {
            failures.push({ row: r.rowNum, reason: error.message });
            continue;
          }
          styleId = data.id;
          nameToId.set(r.name.toLowerCase(), data.id);
          imported++;
        }

        // Queue sub-category linkage + QC checklist seed
        if (styleId && r.sub_category_id) {
          const sub = subCategories.find((s) => s.id === r.sub_category_id);
          if (sub) subCatToLink.push({ styleId, sub });
        }
      }

      // Apply sub-category links and seed QC checklists from sub-category defaults
      for (const { styleId, sub } of subCatToLink) {
        // Link via join table (idempotent: clear then insert)
        await supabase.from("style_sub_categories" as any).delete().eq("style_id", styleId).eq("sub_category_id", sub.id);
        const { error: linkErr } = await supabase
          .from("style_sub_categories" as any)
          .insert([{ style_id: styleId, sub_category_id: sub.id }]);
        if (linkErr) {
          failures.push({ row: 0, reason: `Sub-category link: ${linkErr.message}` });
          continue;
        }
        // Seed QC checklist from sub-category if style has none
        const { data: existingQc } = await supabase
          .from("style_qc_checklist")
          .select("id")
          .eq("style_id", styleId)
          .limit(1);
        if (!existingQc || existingQc.length === 0) {
          if (sub.qc_checklist.length > 0) {
            await supabase.from("style_qc_checklist").insert(
              sub.qc_checklist.map((text, i) => ({
                style_id: styleId,
                item_text: text,
                sort_order: i,
              }))
            );
          }
        }
        subLinked++;
      }

      const bomPayload = bomRows
        .filter((r) => r.severity !== "error")
        .map((r) => {
          const sid =
            nameToId.get(r.style_name.toLowerCase()) ??
            existingByName.get(r.style_name.toLowerCase())?.id;
          if (!sid) return null;
          return {
            style_id: sid,
            fabric_name: r.fabric_name,
            size: r.size,
            qty_per_piece: r.qty_per_piece,
          };
        })
        .filter(Boolean) as any[];

      if (bomPayload.length) {
        const { error } = await supabase.from("style_bom").insert(bomPayload);
        if (error) {
          failures.push({ row: 0, reason: `BOM insert: ${error.message}` });
        } else {
          bomImported = bomPayload.length;
        }
      }

      const { data: u } = await supabase.auth.getUser();
      const errorReport = [
        ...basicRows
          .filter((r) => r.severity === "error")
          .map((r) => ({ file: "BasicInfo", row: r.rowNum, name: r.name, reasons: r.messages })),
        ...bomRows
          .filter((r) => r.severity === "error")
          .map((r) => ({ file: "BOM", row: r.rowNum, name: r.style_name, reasons: r.messages })),
        ...failures.map((f) => ({ file: "Insert", row: f.row, reasons: [f.reason] })),
      ];

      await supabase.from("style_imports").insert([
        {
          uploaded_by: u.user?.id,
          uploaded_by_name: u.user?.email ?? "—",
          styles_imported: imported,
          bom_rows_imported: bomImported,
          errors_count: errorReport.length,
          report: errorReport,
        },
      ]);

      toast.success(
        `${imported} styles imported (${subLinked} sub-cat linked), ${bomImported} BOM rows`
      );
      if (failures.length) {
        toast.error(`${failures.length} row(s) failed — see import history`);
      }
      onComplete();
      onOpenChange(false);
    } catch (e: any) {
      toast.error(e.message || "Import failed");
    } finally {
      setImporting(false);
    }
  }

  function rowBg(s: Severity) {
    if (s === "error") return "bg-destructive/10";
    if (s === "warn") return "bg-yellow-500/10";
    return "bg-emerald-500/5";
  }

  function subBadge(r: BasicRow) {
    if (r.severity === "error") return <span className="text-destructive">✗</span>;
    if (r.sub_category_status === "matched") {
      return (
        <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-3 w-3" />
          {r.sub_category_name}
        </span>
      );
    }
    if (r.sub_category_status === "missing") {
      return (
        <span className="inline-flex items-center gap-1 text-yellow-700 dark:text-yellow-500">
          <AlertCircle className="h-3 w-3" />
          {r.sub_category_name}
        </span>
      );
    }
    return <span className="text-muted-foreground">—</span>;
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Bulk Upload Styles — Step {step} of 3</DialogTitle>
        </DialogHeader>

        {step === 1 && (
          <div className="space-y-4">
            <div className="rounded-md border bg-muted/40 p-3 text-xs space-y-1">
              <div className="font-medium flex items-center gap-1">
                <Info className="h-3 w-3" /> CSV columns
              </div>
              <div className="text-muted-foreground">
                <strong>Style Code</strong> (blank = auto), <strong>Style Name</strong> (required),{" "}
                <strong>Category</strong> (Women / Men / Kids-Girls / Kids-Boys),{" "}
                <strong>Sub-Category</strong> (optional, case-insensitive — matched against the
                Sub-Category Master; auto-inherits QC checklist & tailor price),{" "}
                <strong>Sub Products</strong> (comma-separated),{" "}
                <strong>Tailor Price Per Piece</strong> (overridden by Sub-Category if blank),{" "}
                <strong>Active</strong> (TRUE/FALSE).
              </div>
            </div>
            <FilePicker
              label="Style Basic Info CSV"
              file={basicFile}
              onChange={setBasicFile}
              required
            />
            <FilePicker
              label="Style BOM CSV (optional)"
              file={bomFile}
              onChange={setBomFile}
              hint="If not uploaded, BOM can be added manually per style later."
            />
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div className="rounded-md border bg-muted/40 p-3 text-sm flex flex-wrap gap-x-6 gap-y-1">
              <span>
                <CheckCircle2 className="inline h-4 w-4 text-emerald-600 mr-1" />
                {summary.validBasic} styles ready
              </span>
              <span>
                <CheckCircle2 className="inline h-4 w-4 text-emerald-600 mr-1" />
                {summary.validBom} BOM rows ready
              </span>
              <span>
                <AlertCircle className="inline h-4 w-4 text-destructive mr-1" />
                {summary.errBasic + summary.errBom} rows have errors
              </span>
              <span className="text-muted-foreground">
                {summary.withSub} with sub-category, {summary.withoutSub} without
              </span>
            </div>

            <div className="rounded-md border border-blue-500/40 bg-blue-500/10 p-3 text-xs flex gap-2 items-start">
              <Info className="h-4 w-4 mt-0.5 flex-shrink-0" />
              <div>
                Styles with valid sub-categories will automatically inherit the QC checklist and
                tailor price from the Sub-Category Master. Styles without sub-categories can be
                assigned later from the Style edit screen.
              </div>
            </div>

            {summary.dups.length > 0 && (
              <div className="rounded-md border border-yellow-500/40 bg-yellow-500/10 p-3 text-sm space-y-2">
                <div className="font-medium">
                  {summary.dups.length} style(s) already exist. Choose action:
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">Apply to all:</span>
                  <Select value={bulkDup} onValueChange={(v: any) => setBulkDup(v)}>
                    <SelectTrigger className="h-8 w-40">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="skip">Skip All</SelectItem>
                      <SelectItem value="overwrite">Overwrite All</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1 max-h-40 overflow-y-auto">
                  {summary.dups.map((d) => (
                    <div key={d.name} className="flex items-center gap-2">
                      <span className="text-xs flex-1 truncate">{d.name}</span>
                      <Select
                        value={dupChoice[d.name] ?? bulkDup}
                        onValueChange={(v: any) =>
                          setDupChoice({ ...dupChoice, [d.name]: v })
                        }
                      >
                        <SelectTrigger className="h-7 w-32 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="skip">Skip</SelectItem>
                          <SelectItem value="overwrite">Overwrite</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div>
              <h4 className="text-sm font-semibold mb-2">Style Basic Info ({basicRows.length})</h4>
              <div className="border rounded-md max-h-64 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="bg-muted sticky top-0">
                    <tr>
                      <th className="text-left px-2 py-1">Row</th>
                      <th className="text-left px-2 py-1">Code</th>
                      <th className="text-left px-2 py-1">Name</th>
                      <th className="text-left px-2 py-1">Category</th>
                      <th className="text-left px-2 py-1">Sub-Category</th>
                      <th className="text-left px-2 py-1">Price</th>
                      <th className="text-left px-2 py-1">Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {basicRows.map((r) => (
                      <tr key={r.rowNum} className={rowBg(r.severity)}>
                        <td className="px-2 py-1">{r.rowNum}</td>
                        <td className="px-2 py-1 font-mono">{r.style_code || "—"}</td>
                        <td className="px-2 py-1">{r.name}</td>
                        <td className="px-2 py-1 capitalize">{r.category || "—"}</td>
                        <td className="px-2 py-1">{subBadge(r)}</td>
                        <td className="px-2 py-1">₹{r.tailor_price}</td>
                        <td className="px-2 py-1 text-muted-foreground">
                          {r.messages.join("; ")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {bomRows.length > 0 && (
              <div>
                <h4 className="text-sm font-semibold mb-2">BOM ({bomRows.length})</h4>
                <div className="border rounded-md max-h-64 overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-muted sticky top-0">
                      <tr>
                        <th className="text-left px-2 py-1">Row</th>
                        <th className="text-left px-2 py-1">Style</th>
                        <th className="text-left px-2 py-1">Fabric</th>
                        <th className="text-left px-2 py-1">Size</th>
                        <th className="text-left px-2 py-1">Qty</th>
                        <th className="text-left px-2 py-1">Notes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {bomRows.map((r) => (
                        <tr key={r.rowNum} className={rowBg(r.severity)}>
                          <td className="px-2 py-1">{r.rowNum}</td>
                          <td className="px-2 py-1">{r.style_name}</td>
                          <td className="px-2 py-1">{r.fabric_name}</td>
                          <td className="px-2 py-1">{r.size}</td>
                          <td className="px-2 py-1">{r.qty_per_piece}</td>
                          <td className="px-2 py-1 text-muted-foreground">
                            {r.messages.join("; ")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {(summary.errBasic > 0 || summary.errBom > 0) && (
              <Button variant="outline" size="sm" onClick={downloadErrorReport}>
                <Download className="h-4 w-4" /> Download Error Report
              </Button>
            )}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3">
            <p className="text-sm">Ready to import:</p>
            <ul className="list-disc list-inside text-sm space-y-1">
              <li>{summary.validBasic} styles ({summary.withSub} with sub-category, {summary.withoutSub} without)</li>
              <li>{summary.validBom} BOM rows</li>
              {summary.dups.length > 0 && (
                <li className="text-yellow-600">
                  {summary.dups.length} duplicates handled per your selection
                </li>
              )}
              {summary.errBasic + summary.errBom > 0 && (
                <li className="text-destructive">
                  {summary.errBasic + summary.errBom} error rows will be skipped
                </li>
              )}
            </ul>
          </div>
        )}

        <DialogFooter className="gap-2">
          {step > 1 && (
            <Button
              variant="outline"
              onClick={() => setStep((s) => (s === 3 ? 2 : 1) as 1 | 2 | 3)}
              disabled={importing}
            >
              Back
            </Button>
          )}
          {step === 1 && (
            <Button onClick={validate} disabled={validating || !basicFile}>
              {validating && <Loader2 className="h-4 w-4 animate-spin" />}
              Next →
            </Button>
          )}
          {step === 2 && (
            <Button
              onClick={() => setStep(3)}
              disabled={summary.validBasic === 0 && summary.validBom === 0}
            >
              Continue →
            </Button>
          )}
          {step === 3 && (
            <Button onClick={runImport} disabled={importing}>
              {importing && <Loader2 className="h-4 w-4 animate-spin" />}
              Import {summary.validBasic} Valid Styles + {summary.validBom} BOM Rows
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FilePicker({
  label,
  file,
  onChange,
  required,
  hint,
}: {
  label: string;
  file: File | null;
  onChange: (f: File | null) => void;
  required?: boolean;
  hint?: string;
}) {
  return (
    <div className="border-2 border-dashed rounded-md p-4">
      <label className="flex items-center gap-3 cursor-pointer">
        <FileText className="h-6 w-6 text-muted-foreground" />
        <div className="flex-1">
          <div className="text-sm font-medium">
            {label} {required && <span className="text-destructive">*</span>}
          </div>
          <div className="text-xs text-muted-foreground">
            {file ? file.name : "Drop file here or click to browse"}
          </div>
          {hint && !file && (
            <div className="text-xs text-muted-foreground mt-1">{hint}</div>
          )}
        </div>
        <Upload className="h-4 w-4 text-muted-foreground" />
        <Input
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={(e) => onChange(e.target.files?.[0] ?? null)}
        />
      </label>
    </div>
  );
}
