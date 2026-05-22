import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Loader2, Upload, AlertCircle, CheckCircle2, Download } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { addStock } from "@/lib/stockHelpers";
import { ADULT_SIZES, KIDS_SIZES, canonicalizeSize, isKidsCategory, type Category } from "@/lib/sizes";
import { toCSV, downloadCSV } from "@/lib/csv";
import { parseReadyStockCsv } from "./readyStockTemplate";
import { toast } from "sonner";

type StockType = "semi_stitched" | "fully_stitched";

interface RawRow {
  rowIdx: number;
  styleName: string;
  category: string;
  size: string;
  qty: string;
  type: string;
  condition: string;
  notes: string;
}

interface Validated extends RawRow {
  status: "ok" | "error";
  errors: string[];
  styleId?: string;
  qtyNum?: number;
  normalizedType?: StockType;
  normalizedSize?: string;
}

export function ReadyStockBulkUploadDialog({
  open,
  onClose,
  onImported,
  defaultType,
}: {
  open: boolean;
  onClose: () => void;
  onImported: () => void;
  defaultType: StockType;
}) {
  const { user, workerName } = useAuth();
  const [step, setStep] = useState<"upload" | "preview" | "done">("upload");
  const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<Validated[]>([]);
  const [importedCount, setImportedCount] = useState(0);

  useEffect(() => {
    if (open) {
      setStep("upload");
      setRows([]);
      setImportedCount(0);
    }
  }, [open]);

  async function handleFile(f: File) {
    setBusy(true);
    try {
      const text = await f.text();
      const raw = parseReadyStockCsv(text);
      if (raw.length === 0) {
        toast.error("CSV has no data rows");
        setBusy(false);
        return;
      }
      // Load styles map
      const { data: styleData } = await supabase
        .from("styles")
        .select("id, name, category")
        .eq("active", true);
      const styleMap = new Map(
        (styleData ?? []).map((s) => [s.name.toLowerCase().trim(), s])
      );

      const validated: Validated[] = raw.map((r, i) => {
        const styleName = (r["Style Name"] ?? "").trim();
        const category = (r["Category"] ?? "").trim();
        const size = (r["Size"] ?? "").trim();
        const qty = (r["Qty"] ?? "").trim();
        const type = (r["Type"] ?? "").trim().toLowerCase();
        const condition = (r["Condition"] ?? "").trim();
        const notes = (r["Notes"] ?? "").trim();

        const errors: string[] = [];
        const style = styleMap.get(styleName.toLowerCase());
        if (!styleName) errors.push("Style Name is required");
        else if (!style) errors.push("Style Name not found in Style Master");

        const catRaw = category.toLowerCase().trim();
        const VALID_CATS = ["women", "men", "kids-girls", "kids-boys"];
        if (!VALID_CATS.includes(catRaw)) {
          errors.push("Category must be Women, Men, Kids-Girls, or Kids-Boys");
        } else if (style && style.category !== catRaw) {
          errors.push(`Category mismatch — Style Master says ${style.category}`);
        }
        const cat = catRaw as Category;
        const isKids = isKidsCategory(cat);

        let normalizedSize: string | null = null;
        if (!size) {
          errors.push("Size is required");
        } else if (VALID_CATS.includes(catRaw)) {
          normalizedSize = canonicalizeSize(cat, size);
          if (!normalizedSize) {
            const valid = isKids ? KIDS_SIZES : ADULT_SIZES;
            errors.push(`Invalid size for ${cat} category (allowed: ${valid.join(", ")})`);
          }
        }

        const qtyNum = Number.parseInt(qty, 10);
        if (!qty) errors.push("Qty is required");
        else if (Number.isNaN(qtyNum) || qtyNum <= 0)
          errors.push("Qty must be a number greater than 0");

        let normalizedType: StockType | undefined;
        if (!type) errors.push("Type is required");
        else if (type === "semi_stitched" || type === "fully_stitched")
          normalizedType = type;
        else
          errors.push("Type must be semi_stitched or fully_stitched");

        if (normalizedType === "fully_stitched" && condition) {
          if (!["new", "returned-sellable", "returned sellable"].includes(condition.toLowerCase())) {
            errors.push("Condition must be 'New' or 'Returned-Sellable'");
          }
        }

        return {
          rowIdx: i + 2, // +2 accounting for header + 1-index
          styleName,
          category,
          size,
          qty,
          type,
          condition,
          notes,
          status: errors.length === 0 ? "ok" : "error",
          errors,
          styleId: style?.id,
          qtyNum: Number.isFinite(qtyNum) ? qtyNum : undefined,
          normalizedType,
          normalizedSize: normalizedSize ?? undefined,
        };
      });

      setRows(validated);
      setStep("preview");
    } catch (e: any) {
      toast.error(`Could not parse CSV: ${e.message ?? e}`);
    } finally {
      setBusy(false);
    }
  }

  function downloadErrorReport() {
    const out = [
      ["Row", "Style Name", "Category", "Size", "Qty", "Type", "Condition", "Errors"],
      ...rows
        .filter((r) => r.status === "error")
        .map((r) => [
          r.rowIdx,
          r.styleName,
          r.category,
          r.size,
          r.qty,
          r.type,
          r.condition,
          r.errors.join("; "),
        ]),
    ];
    downloadCSV("ready_stock_import_errors.csv", toCSV(out));
  }

  async function confirmImport() {
    if (!user) {
      toast.error("Not signed in");
      return;
    }
    const valid = rows.filter((r) => r.status === "ok");
    if (valid.length === 0) {
      toast.error("No valid rows to import");
      return;
    }
    setBusy(true);
    let success = 0;
    for (const r of valid) {
      try {
        await addStock({
          styleId: r.styleId!,
          size: r.normalizedSize!,
          type: r.normalizedType!,
          qty: r.qtyNum!,
          source: "Bulk Upload",
          notes: r.notes || undefined,
          userId: user.id,
          actorName: workerName ?? undefined,
          condition:
            r.normalizedType === "fully_stitched"
              ? r.condition
                ? r.condition
                : "New"
              : undefined,
        });
        success += 1;
      } catch (e: any) {
        // Mark this row as failed during import
        r.status = "error";
        r.errors.push(`Import failed: ${e.message ?? e}`);
      }
    }
    setRows([...rows]);
    setImportedCount(success);
    setStep("done");
    setBusy(false);
    if (success > 0) {
      toast.success(`${success} stock entries added`);
      onImported();
    }
  }

  const okCount = rows.filter((r) => r.status === "ok").length;
  const errCount = rows.length - okCount;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>Bulk Upload Ready Stock</DialogTitle>
          <DialogDescription>
            Upload a CSV to add multiple stock entries at once. Use the template
            for the correct column structure.
          </DialogDescription>
        </DialogHeader>

        {step === "upload" && (
          <div className="space-y-4">
            <div className="rounded-md border-2 border-dashed border-border p-8 text-center">
              <Upload className="h-8 w-8 text-muted-foreground mx-auto mb-3" />
              <p className="text-sm font-medium mb-1">Choose a CSV file</p>
              <p className="text-xs text-muted-foreground mb-4">
                Columns: Style Name · Category · Size · Qty · Type · Condition · Notes
              </p>
              <label className="inline-block">
                <input
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleFile(f);
                  }}
                />
                <Button asChild disabled={busy}>
                  <span>
                    {busy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Upload className="h-4 w-4" />
                    )}
                    {busy ? "Parsing…" : "Pick CSV"}
                  </span>
                </Button>
              </label>
            </div>
          </div>
        )}

        {step === "preview" && (
          <div className="space-y-3">
            <div className="flex items-center gap-3 text-sm">
              <span className="inline-flex items-center gap-1 text-success">
                <CheckCircle2 className="h-4 w-4" /> {okCount} valid
              </span>
              <span className="inline-flex items-center gap-1 text-destructive">
                <AlertCircle className="h-4 w-4" /> {errCount} errors
              </span>
              {errCount > 0 && (
                <Button size="sm" variant="outline" className="ml-auto" onClick={downloadErrorReport}>
                  <Download className="h-4 w-4" /> Download Error Report
                </Button>
              )}
            </div>
            <div className="max-h-[55vh] overflow-y-auto rounded border">
              <Table>
                <TableHeader className="sticky top-0 bg-card z-10">
                  <TableRow>
                    <TableHead>Row</TableHead>
                    <TableHead>Style</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Size</TableHead>
                    <TableHead>Qty</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((r) => (
                    <TableRow
                      key={r.rowIdx}
                      className={
                        r.status === "ok"
                          ? "bg-success/5"
                          : "bg-destructive/5"
                      }
                    >
                      <TableCell className="text-xs">{r.rowIdx}</TableCell>
                      <TableCell className="font-medium">{r.styleName}</TableCell>
                      <TableCell className="text-xs">{r.category}</TableCell>
                      <TableCell className="text-xs">{r.size}</TableCell>
                      <TableCell className="text-xs">{r.qty}</TableCell>
                      <TableCell className="text-xs">{r.type}</TableCell>
                      <TableCell>
                        {r.status === "ok" ? (
                          <span className="text-success text-xs">✅ OK</span>
                        ) : (
                          <span className="text-destructive text-xs">
                            ❌ {r.errors.join("; ")}
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        )}

        {step === "done" && (
          <div className="py-6 text-center space-y-2">
            <CheckCircle2 className="h-10 w-10 text-success mx-auto" />
            <p className="text-lg font-medium">{importedCount} stock entries added</p>
            {rows.some((r) => r.status === "error") && (
              <Button size="sm" variant="outline" onClick={downloadErrorReport}>
                <Download className="h-4 w-4" /> Download Error Report
              </Button>
            )}
          </div>
        )}

        <DialogFooter>
          {step === "upload" && (
            <Button variant="outline" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
          )}
          {step === "preview" && (
            <>
              <Button variant="outline" onClick={() => setStep("upload")} disabled={busy}>
                Back
              </Button>
              <Button onClick={confirmImport} disabled={busy || okCount === 0}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Confirm & Import {okCount} {okCount === 1 ? "row" : "rows"}
              </Button>
            </>
          )}
          {step === "done" && <Button onClick={onClose}>Close</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
