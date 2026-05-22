import { useMemo, useState } from "react";
import Papa from "papaparse";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/use-toast";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import type { OrderStatus } from "@/lib/orderStatus";

/* ---------- mappings ---------- */

const VENDOR_MAP: { match: RegExp; prefix: string }[] = [
  { match: /ekanta/i, prefix: "EK" },
  { match: /shobitam|shb/i, prefix: "SHB" },
  { match: /tamara|tam/i, prefix: "TM" },
  { match: /internal/i, prefix: "MO" }, // "Internal Orders" vendor uses MO prefix in DB
  { match: /nykaa|nyk/i, prefix: "NYK" },
];

function vendorPrefix(raw: string): string {
  const v = (raw ?? "").trim();
  if (!v) return "EK";
  for (const m of VENDOR_MAP) if (m.match.test(v)) return m.prefix;
  return "EK";
}

/* normalise POD value to enum or null */
const POD_VALUES = ["TN", "IND", "INTL_UPS", "INTL_ARAMEX", "UNRESOLVED"] as const;
function normalisePod(raw: string): string | null {
  const s = (raw ?? "").trim().toUpperCase().replace(/[\s.\-]+/g, "_");
  if (!s) return null;
  if ((POD_VALUES as readonly string[]).includes(s)) return s;
  if (s === "TAMILNADU" || s === "TAMIL_NADU" || s === "CHENNAI") return "TN";
  if (s === "INDIA" || s === "DOMESTIC") return "IND";
  if (s.includes("UPS")) return "INTL_UPS";
  if (s.includes("ARAMEX")) return "INTL_ARAMEX";
  if (s.startsWith("INTL") || s === "INTERNATIONAL") return "INTL_UPS";
  return "UNRESOLVED";
}

/* status from free text */
function statusFromText(raw: string): { status: OrderStatus | null; note?: string } {
  const t = (raw ?? "").trim();
  if (!t) return { status: null };
  const s = t.toLowerCase();
  if (/refund|cancel/i.test(t)) return { status: "cancelled" };
  if (/no fab/i.test(t)) return { status: "fabric_issued", note: "No fabric" };
  if (/no lining/i.test(t)) return { status: "fabric_issued", note: "No lining" };
  if (s.includes("fab cut")) return { status: "fabric_issued" };
  if (s.includes("prod given")) return { status: "cutting" };
  if (s.includes("pc received") || s.includes("product received")) return { status: "product_received" };
  if (s.includes("qc done")) return { status: "qc" };
  if (s.includes("iron")) return { status: "finishing_packing" };
  if (s.includes("packed") || s.includes("paking")) return { status: "packed_ready" };
  if (s.includes("shipped")) return { status: "dispatched" };
  if (s.includes("delivered")) return { status: "delivered" };
  return { status: null };
}

/* status from date columns (priority order) */
function statusFromDates(d: Record<string, string | null>): OrderStatus {
  if (d.delivered_date) return "delivered";
  if (d.shipped_date) return "dispatched";
  if (d.packed_date) return "packed_ready";
  if (d.finishing_date) return "finishing_packing";
  if (d.qc_date) return "qc";
  if (d.product_received_date) return "product_received";
  if (d.production_given_date) return "cutting";
  return "order_pasted";
}

/* date parsing */
function parseDate(raw: string): string | null {
  const s = (raw ?? "").trim();
  if (!s) return null;
  // YYYY-MM-DD
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  // DD/MM/YY(YY) or DD-MM-YY(YY) or DD.MM.YY(YY)
  m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  if (m) {
    const dd = m[1].padStart(2, "0");
    const mm = m[2].padStart(2, "0");
    let yy = m[3];
    if (yy.length === 2) yy = "20" + yy;
    return `${yy}-${mm}-${dd}`;
  }
  const t = Date.parse(s);
  if (!isNaN(t)) return new Date(t).toISOString().slice(0, 10);
  return null;
}

/* extract embedded date from status text e.g. "Packed on 20-04-2026" */
function extractEmbeddedDate(text: string): string | null {
  if (!text) return null;
  const m = text.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/);
  return m ? parseDate(m[0]) : null;
}

/* ---------- types ---------- */

type RawRow = Record<string, string>;
type Resolved = {
  idx: number;
  raw: RawRow;
  order_no: string;
  product_name: string;
  size: string;
  customisation: string;
  vendor_label: string;
  vendor_prefix: string;
  pod: string;
  mapped_status: OrderStatus;
  status_source: "text" | "dates" | "default";
  dates: {
    order_date: string | null;
    production_given_date: string | null;
    product_received_date: string | null;
    qc_date: string | null;
    finishing_date: string | null;
    packed_date: string | null;
    shipped_date: string | null;
    delivered_date: string | null;
  };
  notes: string[];
  warnings: string[];
  errors: string[];
};

/* date column → key */
const DATE_COLS: Record<string, keyof Resolved["dates"]> = {
  "Order Date": "order_date",
  "Production Given Date": "production_given_date",
  "pcs received date": "product_received_date",
  "QC done on": "qc_date",
  "Iron Date": "finishing_date",
  "Paking Date": "packed_date",
  "Shipping Date": "shipped_date",
  "Delivered Date": "delivered_date",
};

/* normalise headers (case/space-insensitive) */
function pick(row: RawRow, key: string): string {
  if (row[key] != null) return String(row[key] ?? "").trim();
  const target = key.toLowerCase().replace(/\s+/g, "");
  for (const k of Object.keys(row)) {
    if (k.toLowerCase().replace(/\s+/g, "") === target) return String(row[k] ?? "").trim();
  }
  return "";
}

function resolveRow(row: RawRow, idx: number): Resolved {
  const order_no = pick(row, "Order Number");
  const product_name = pick(row, "Product Name");
  const size = pick(row, "Size");
  const customisation = pick(row, "Customisation");
  const vendor_label = pick(row, "Vendor");
  const pod = pick(row, "POD");
  const status_text = pick(row, "Current Status");

  const dates = {} as Resolved["dates"];
  for (const [col, key] of Object.entries(DATE_COLS)) {
    dates[key] = parseDate(pick(row, col));
  }

  const notes: string[] = [];
  const warnings: string[] = [];
  const errors: string[] = [];

  // status resolution
  const fromText = statusFromText(status_text);
  let mapped_status: OrderStatus;
  let status_source: Resolved["status_source"];
  if (fromText.status) {
    mapped_status = fromText.status;
    status_source = "text";
    if (fromText.note) notes.push(fromText.note);
  } else if (
    dates.delivered_date || dates.shipped_date || dates.packed_date ||
    dates.finishing_date || dates.qc_date || dates.product_received_date ||
    dates.production_given_date
  ) {
    mapped_status = statusFromDates(dates);
    status_source = "dates";
    if (status_text) warnings.push(`Status "${status_text}" unrecognised — guessed from dates`);
  } else {
    mapped_status = "order_pasted";
    status_source = "default";
    if (status_text) warnings.push(`Status "${status_text}" unrecognised — defaulted to Order Pasted`);
  }

  // embedded date fallbacks: if the stage matches a status & its date is blank
  const stageDateKey: Partial<Record<OrderStatus, keyof Resolved["dates"]>> = {
    cutting: "production_given_date",
    product_received: "product_received_date",
    qc: "qc_date",
    finishing_packing: "finishing_date",
    packed_ready: "packed_date",
    dispatched: "shipped_date",
    delivered: "delivered_date",
  };
  const k = stageDateKey[mapped_status];
  if (k && !dates[k]) {
    const embedded = extractEmbeddedDate(status_text);
    if (embedded) dates[k] = embedded;
  }

  if (!order_no) errors.push("Missing Order Number");
  if (!product_name) errors.push("Missing Product Name");
  if (!vendor_label) warnings.push("Vendor blank — defaulted to Ekanta (EK)");
  if (!size) warnings.push("Missing size");

  return {
    idx,
    raw: row,
    order_no,
    product_name,
    size,
    customisation,
    vendor_label,
    vendor_prefix: vendorPrefix(vendor_label),
    pod,
    mapped_status,
    status_source,
    dates,
    notes,
    warnings,
    errors,
  };
}

/* ---------- component ---------- */

const STAGE_LOG: { stage: string; key: keyof Resolved["dates"] }[] = [
  { stage: "cutting", key: "production_given_date" },
  { stage: "product_received", key: "product_received_date" },
  { stage: "qc", key: "qc_date" },
  { stage: "finishing_packing", key: "finishing_date" },
  { stage: "packed_ready", key: "packed_date" },
  { stage: "dispatched", key: "shipped_date" },
  { stage: "delivered", key: "delivered_date" },
];

export default function Migrate() {
  const [rows, setRows] = useState<Resolved[]>([]);
  const [importing, setImporting] = useState(false);
  const [duplicates, setDuplicates] = useState<Set<string>>(new Set());
  const [duplicateMode, setDuplicateMode] = useState<"skip" | "overwrite">("skip");
  const [vendorMap, setVendorMap] = useState<Map<string, string>>(new Map());

  const summary = useMemo(() => {
    let valid = 0, warn = 0, err = 0;
    for (const r of rows) {
      if (r.errors.length) err++;
      else if (r.warnings.length) warn++;
      else valid++;
    }
    return { valid, warn, err, total: rows.length };
  }, [rows]);

  async function handleFile(file: File) {
    Papa.parse<RawRow>(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (res) => {
        const resolved = res.data
          .filter((r) => Object.values(r).some((v) => String(v ?? "").trim()))
          .map((r, i) => resolveRow(r, i));
        setRows(resolved);

        // dedupe check
        const orderNos = resolved.map((r) => r.order_no).filter(Boolean);
        if (orderNos.length) {
          const { data } = await supabase
            .from("orders")
            .select("order_no")
            .in("order_no", orderNos);
          setDuplicates(new Set((data ?? []).map((d) => d.order_no!).filter(Boolean)));
        }

        // vendor lookup
        const { data: vendors } = await supabase.from("vendors").select("id, prefix");
        setVendorMap(new Map((vendors ?? []).map((v) => [v.prefix, v.id])));

        toast({ title: "CSV loaded", description: `${resolved.length} rows` });
      },
      error: (e) => toast({ title: "Parse error", description: e.message, variant: "destructive" }),
    });
  }

  const [importErrors, setImportErrors] = useState<{ order_no: string; message: string }[]>([]);

  async function runImport() {
    setImporting(true);
    setImportErrors([]);
    const errs: { order_no: string; message: string }[] = [];
    let inserted = 0, skipped = 0, failed = 0;
    const valid = rows.filter((r) => !r.errors.length);

    for (const r of valid) {
      const isDup = duplicates.has(r.order_no);
      if (isDup && duplicateMode === "skip") { skipped++; continue; }

      const vendor_id = vendorMap.get(r.vendor_prefix) ?? null;
      const isCancelled = r.mapped_status === "cancelled";

      const payload: any = {
        order_no: r.order_no,
        original_order_no: r.order_no,
        product_name: r.product_name,
        size: r.size || null,
        customisation: r.customisation || null,
        vendor_id,
        pod: normalisePod(r.pod),
        order_date: r.dates.order_date,
        shipped_date: r.dates.shipped_date,
        current_status: r.mapped_status,
        notes: r.notes.length ? r.notes.join("; ") : null,
        qr_code: `WC-${r.order_no}`,
        hold_active: false,
      };

      let orderId: string | null = null;
      if (isDup && duplicateMode === "overwrite") {
        const { data: existing } = await supabase
          .from("orders").select("id").eq("order_no", r.order_no).maybeSingle();
        if (existing) {
          const { error } = await supabase.from("orders").update(payload).eq("id", existing.id);
          if (error) { failed++; errs.push({ order_no: r.order_no, message: error.message }); continue; }
          orderId = existing.id;
          await supabase.from("production_log").delete().eq("order_id", orderId);
        }
      } else {
        const { data: ins, error } = await supabase
          .from("orders").insert(payload).select("id").single();
        if (error || !ins) {
          failed++;
          errs.push({ order_no: r.order_no, message: error?.message ?? "Unknown insert error" });
          continue;
        }
        orderId = ins.id;
      }

      if (orderId && !isCancelled) {
        const logs = STAGE_LOG
          .filter(({ key }) => r.dates[key])
          .map(({ stage, key }) => ({
            order_id: orderId,
            stage,
            status: stage,
            started_at: `${r.dates[key]}T00:00:00Z`,
            completed_at: `${r.dates[key]}T00:00:00Z`,
            notes: "Imported via /migrate",
          }));
        if (logs.length) await supabase.from("production_log").insert(logs);
      }

      inserted++;
    }

    setImporting(false);
    setImportErrors(errs);
    toast({
      title: "Import complete",
      description: `${inserted} imported · ${skipped} skipped · ${failed} failed`,
      variant: failed > 0 && inserted === 0 ? "destructive" : "default",
    });
  }

  return (
    <div className="container max-w-7xl mx-auto p-6 space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Workchart Migration</h1>
        <p className="text-sm text-muted-foreground">
          Temporary one-time CSV import. Delete this page after migration is confirmed.
        </p>
      </div>

      <Card>
        <CardHeader><CardTitle>1. Upload CSV</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <Input
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
          />
          <p className="text-xs text-muted-foreground">
            Expected columns: Order Date, Order Number, Product Name, Size, Customisation,
            Vendor, POD, Current Status, Production Given Date, pcs received date, QC done on,
            Iron Date, Paking Date, Shipping Date, Delivered Date
          </p>
        </CardContent>
      </Card>

      {rows.length > 0 && (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-3">
                2. Preview
                <Badge variant="default" className="bg-green-600">{summary.valid} valid</Badge>
                <Badge className="bg-amber-500">{summary.warn} warnings</Badge>
                <Badge variant="destructive">{summary.err} errors</Badge>
                {duplicates.size > 0 && (
                  <Badge className="bg-amber-500">{duplicates.size} duplicates</Badge>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {duplicates.size > 0 && (
                <div className="mb-3 flex items-center gap-2 text-sm">
                  <span>Duplicate order numbers found:</span>
                  <Button
                    size="sm"
                    variant={duplicateMode === "skip" ? "default" : "outline"}
                    onClick={() => setDuplicateMode("skip")}
                  >Skip</Button>
                  <Button
                    size="sm"
                    variant={duplicateMode === "overwrite" ? "default" : "outline"}
                    onClick={() => setDuplicateMode("overwrite")}
                  >Overwrite</Button>
                </div>
              )}
              <div className="max-h-[500px] overflow-auto border rounded">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Order No</TableHead>
                      <TableHead>Product</TableHead>
                      <TableHead>Size</TableHead>
                      <TableHead>Vendor</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Key Dates</TableHead>
                      <TableHead>POD</TableHead>
                      <TableHead>Notes</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((r) => {
                      const rowClass = r.errors.length
                        ? "bg-destructive/10"
                        : r.warnings.length
                        ? "bg-amber-500/10"
                        : "bg-green-500/5";
                      const keyDates = Object.entries(r.dates)
                        .filter(([, v]) => v)
                        .map(([k, v]) => `${k.replace(/_date|_given/g, "")}:${v}`)
                        .join(" · ");
                      return (
                        <TableRow key={r.idx} className={rowClass}>
                          <TableCell className="font-mono text-xs">
                            {r.order_no || "—"}
                            {duplicates.has(r.order_no) && (
                              <Badge className="ml-1 bg-amber-500 text-xs">dup</Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-xs max-w-[200px] truncate">{r.product_name}</TableCell>
                          <TableCell className="text-xs">{r.size}</TableCell>
                          <TableCell className="text-xs">{r.vendor_prefix}</TableCell>
                          <TableCell className="text-xs">
                            {r.mapped_status}
                            <div className="text-[10px] text-muted-foreground">{r.status_source}</div>
                          </TableCell>
                          <TableCell className="text-[10px] max-w-[260px]">{keyDates}</TableCell>
                          <TableCell className="text-xs">{r.pod}</TableCell>
                          <TableCell className="text-[10px] text-muted-foreground">
                            {[...r.errors, ...r.warnings, ...r.notes].join(" · ")}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>

          <div className="flex gap-3">
            <Button
              size="lg"
              disabled={importing || summary.valid + summary.warn === 0}
              onClick={runImport}
            >
              {importing ? "Importing…" : `Import ${summary.valid + summary.warn} Valid Rows`}
            </Button>
            <Button variant="outline" size="lg" onClick={() => setRows([])}>Clear</Button>
          </div>

          {importErrors.length > 0 && (
            <Card className="border-destructive">
              <CardHeader><CardTitle className="text-destructive">Import errors ({importErrors.length})</CardTitle></CardHeader>
              <CardContent>
                <div className="max-h-[300px] overflow-auto text-xs space-y-1 font-mono">
                  {importErrors.map((e, i) => (
                    <div key={i}><span className="font-semibold">{e.order_no}:</span> {e.message}</div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
