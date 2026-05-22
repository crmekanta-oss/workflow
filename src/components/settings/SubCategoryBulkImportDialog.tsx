import { useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Loader2, Upload, ClipboardPaste, CheckCircle2, AlertCircle } from "lucide-react";
import { toast } from "sonner";
import { parseCSV } from "@/lib/csv";

interface ParsedRow {
  name: string;
  description: string;
  qc_checklist: string[];
  tailor_price: number;
  notes: string;
  errors: string[];
}

interface Props {
  open: boolean;
  onClose: () => void;
  onImported: () => void;
}

const HEADER_ALIASES: Record<string, keyof Omit<ParsedRow, "errors">> = {
  name: "name",
  description: "description",
  desc: "description",
  qc_checklist: "qc_checklist",
  qc: "qc_checklist",
  checklist: "qc_checklist",
  tailor_price: "tailor_price",
  price: "tailor_price",
  notes: "notes",
};

function detectDelimiter(text: string): "," | "\t" {
  // crude: more tabs than commas in first non-empty line → tab
  const line = text.split(/\r?\n/).find((l) => l.trim().length > 0) ?? "";
  return (line.match(/\t/g)?.length ?? 0) >= (line.match(/,/g)?.length ?? 0) && line.includes("\t")
    ? "\t"
    : ",";
}

function tabsToCSV(text: string): string {
  // Convert tab-delimited lines to CSV-safe form (quote each cell).
  return text
    .split(/\r?\n/)
    .map((line) =>
      line
        .split("\t")
        .map((c) => {
          const v = c ?? "";
          if (/[",\n]/.test(v)) return `"${v.replace(/"/g, '""')}"`;
          return v;
        })
        .join(",")
    )
    .join("\n");
}

function validateRow(raw: Record<string, string>): ParsedRow {
  const errors: string[] = [];
  const name = (raw.name ?? "").trim();
  const description = (raw.description ?? "").trim();
  const qcRaw = (raw.qc_checklist ?? "").trim();
  const priceRaw = (raw.tailor_price ?? "").trim();
  const notes = (raw.notes ?? "").trim();

  if (!name) errors.push("name required");
  if (name.length > 80) errors.push("name too long");

  let price = 0;
  if (priceRaw === "") {
    errors.push("tailor_price required");
  } else {
    const cleaned = priceRaw.replace(/[₹,\s]/g, "");
    price = Number(cleaned);
    if (!isFinite(price) || price < 0) errors.push("tailor_price not a valid number");
  }

  const qc_checklist = qcRaw
    ? qcRaw.split(",").map((s) => s.trim()).filter(Boolean)
    : [];
  if (qc_checklist.length === 0) errors.push("qc_checklist required (comma separated)");

  return { name, description, qc_checklist, tailor_price: price, notes, errors };
}

export default function SubCategoryBulkImportDialog({ open, onClose, onImported }: Props) {
  const [tab, setTab] = useState<"upload" | "paste">("upload");
  const [pasted, setPasted] = useState("");
  const [rows, setRows] = useState<ParsedRow[] | null>(null);
  const [importing, setImporting] = useState(false);

  const summary = useMemo(() => {
    if (!rows) return null;
    const valid = rows.filter((r) => r.errors.length === 0).length;
    return { valid, errors: rows.length - valid };
  }, [rows]);

  function reset() {
    setRows(null);
    setPasted("");
  }

  function parseText(text: string) {
    if (!text.trim()) {
      toast.error("Nothing to parse");
      return;
    }
    const delim = detectDelimiter(text);
    const csv = delim === "\t" ? tabsToCSV(text) : text;
    const matrix = parseCSV(csv);
    if (matrix.length < 2) {
      toast.error("Need a header row + at least one data row");
      return;
    }
    const headers = matrix[0].map((h) => h.trim().toLowerCase());
    const fieldIndex: Partial<Record<keyof Omit<ParsedRow, "errors">, number>> = {};
    headers.forEach((h, i) => {
      const key = HEADER_ALIASES[h];
      if (key) fieldIndex[key] = i;
    });
    if (fieldIndex.name === undefined) {
      toast.error("Missing required column: name");
      return;
    }
    const parsed: ParsedRow[] = matrix.slice(1).map((cells) => {
      const obj: Record<string, string> = {};
      (Object.keys(fieldIndex) as Array<keyof Omit<ParsedRow, "errors">>).forEach((k) => {
        obj[k] = cells[fieldIndex[k]!] ?? "";
      });
      return validateRow(obj);
    });
    setRows(parsed);
  }

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    const text = await f.text();
    parseText(text);
    e.target.value = "";
  }

  async function importValid() {
    if (!rows) return;
    const valid = rows.filter((r) => r.errors.length === 0);
    if (!valid.length) {
      toast.error("No valid rows to import");
      return;
    }
    setImporting(true);
    const payload = valid.map((r) => ({
      name: r.name,
      description: r.description || null,
      qc_checklist: r.qc_checklist,
      tailor_price: r.tailor_price,
      active: true,
    }));
    const { error } = await supabase.from("sub_categories" as any).insert(payload);
    setImporting(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`Imported ${valid.length} sub-categor${valid.length === 1 ? "y" : "ies"}`);
    onImported();
    onClose();
    reset();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v && !importing) {
          onClose();
          reset();
        }
      }}
    >
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Import Sub-Categories</DialogTitle>
          <DialogDescription>
            Upload a CSV file or paste rows from a spreadsheet. Required columns:
            <code className="mx-1">name</code>, <code className="mx-1">qc_checklist</code>,
            <code className="mx-1">tailor_price</code>.
          </DialogDescription>
        </DialogHeader>

        {!rows ? (
          <Tabs value={tab} onValueChange={(v) => setTab(v as any)} className="mt-2">
            <TabsList>
              <TabsTrigger value="upload">
                <Upload className="h-4 w-4 mr-1" /> CSV Upload
              </TabsTrigger>
              <TabsTrigger value="paste">
                <ClipboardPaste className="h-4 w-4 mr-1" /> Paste from Spreadsheet
              </TabsTrigger>
            </TabsList>

            <TabsContent value="upload" className="space-y-3 mt-4">
              <Label>Choose a CSV file</Label>
              <Input type="file" accept=".csv,text/csv" onChange={handleFile} />
              <p className="text-xs text-muted-foreground">
                Tip: download the template from the Sub-Categories page to get the right columns.
              </p>
            </TabsContent>

            <TabsContent value="paste" className="space-y-3 mt-4">
              <Label>Paste rows (with header)</Label>
              <Textarea
                rows={10}
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
                placeholder={
                  "name\tdescription\tqc_checklist\ttailor_price\tnotes\nEmbroidery Style\tStyles with embroidery work\tCheck stitching,Check pattern,Check thread\t500\t"
                }
                className="font-mono text-xs"
              />
              <Button onClick={() => parseText(pasted)} disabled={!pasted.trim()}>
                Parse rows
              </Button>
            </TabsContent>
          </Tabs>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center gap-3 text-sm">
              <span className="inline-flex items-center gap-1 text-success">
                <CheckCircle2 className="h-4 w-4" /> {summary?.valid ?? 0} valid
              </span>
              <span className="inline-flex items-center gap-1 text-destructive">
                <AlertCircle className="h-4 w-4" /> {summary?.errors ?? 0} errors
              </span>
              <Button size="sm" variant="ghost" onClick={reset} className="ml-auto">
                Start over
              </Button>
            </div>

            <div className="border rounded-md overflow-hidden max-h-[50vh] overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted sticky top-0">
                  <tr>
                    <th className="text-left p-2">#</th>
                    <th className="text-left p-2">Name</th>
                    <th className="text-left p-2">Description</th>
                    <th className="text-left p-2">QC items</th>
                    <th className="text-left p-2">Price ₹</th>
                    <th className="text-left p-2">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => {
                    const ok = r.errors.length === 0;
                    return (
                      <tr
                        key={i}
                        className={
                          ok
                            ? "bg-success/5 border-t border-success/20"
                            : "bg-destructive/5 border-t border-destructive/20"
                        }
                      >
                        <td className="p-2 align-top">{i + 1}</td>
                        <td className="p-2 align-top font-medium">{r.name || "—"}</td>
                        <td className="p-2 align-top text-muted-foreground line-clamp-2">
                          {r.description || "—"}
                        </td>
                        <td className="p-2 align-top">
                          <span className="font-mono">{r.qc_checklist.length}</span>
                          {r.qc_checklist.length > 0 && (
                            <span className="block text-muted-foreground line-clamp-1">
                              {r.qc_checklist.slice(0, 3).join(" · ")}
                              {r.qc_checklist.length > 3 ? " …" : ""}
                            </span>
                          )}
                        </td>
                        <td className="p-2 align-top">
                          {isFinite(r.tailor_price) ? `₹${r.tailor_price.toFixed(2)}` : "—"}
                        </td>
                        <td className="p-2 align-top">
                          {ok ? (
                            <span className="text-success font-medium">Valid</span>
                          ) : (
                            <span className="text-destructive">{r.errors.join(", ")}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => { onClose(); reset(); }} disabled={importing}>
            Cancel
          </Button>
          {rows && (
            <Button onClick={importValid} disabled={importing || !summary?.valid}>
              {importing ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Import {summary?.valid ?? 0} Valid Row{summary?.valid === 1 ? "" : "s"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
