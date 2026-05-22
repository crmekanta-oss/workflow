import * as XLSX from "xlsx";
import Papa from "papaparse";

export const REQUIRED_FIELDS = [
  "order_date",
  "order_number",
  "product_name",
  "size",
  "vendor",
] as const;

export const OPTIONAL_FIELDS = [
  "customisation",
  "customer_name",
  "customer_address",
  "sku",
] as const;

export type CanonicalField = (typeof REQUIRED_FIELDS)[number] | (typeof OPTIONAL_FIELDS)[number];

export const FIELD_LABELS: Record<CanonicalField, string> = {
  order_date: "Order Date",
  order_number: "Order Number",
  product_name: "Product Name",
  size: "Size",
  customisation: "Customisation",
  vendor: "Vendor",
  customer_name: "Customer Name",
  customer_address: "Customer Address",
  sku: "SKU",
};

const ALIAS_MAP: Record<string, CanonicalField> = {
  "order date": "order_date",
  date: "order_date",
  "order number": "order_number",
  "order no": "order_number",
  "order #": "order_number",
  "order id": "order_number",
  product: "product_name",
  "product name": "product_name",
  "item name": "product_name",
  size: "size",
  customisation: "customisation",
  customization: "customisation",
  notes: "customisation",
  vendor: "vendor",
  "vendor name": "vendor",
  source: "vendor",
  "customer name": "customer_name",
  customer: "customer_name",
  buyer: "customer_name",
  "customer address": "customer_address",
  address: "customer_address",
  "shipping address": "customer_address",
  sku: "sku",
  "ekanta sku": "sku",
  "internal sku": "sku",
};

/** Parses CSV / XLSX into array-of-objects with a normalized header for each row. */
export async function parseFile(file: File): Promise<{
  headers: string[];
  rows: Record<string, any>[];
}> {
  const ext = file.name.split(".").pop()?.toLowerCase();
  if (ext === "csv" || file.type === "text/csv") {
    return new Promise((resolve, reject) => {
      Papa.parse<Record<string, any>>(file, {
        header: true,
        skipEmptyLines: true,
        complete: (res) =>
          resolve({
            headers: (res.meta.fields ?? []).map((h) => h.trim()),
            rows: res.data.map((r) =>
              Object.fromEntries(
                Object.entries(r).map(([k, v]) => [k.trim(), typeof v === "string" ? v.trim() : v])
              )
            ),
          }),
        error: (e) => reject(e),
      });
    });
  }
  // xlsx / xls
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, any>>(sheet, { defval: "", raw: false });
  const headers = rows[0] ? Object.keys(rows[0]).map((h) => h.trim()) : [];
  return {
    headers,
    rows: rows.map((r) =>
      Object.fromEntries(
        Object.entries(r).map(([k, v]) => [k.trim(), typeof v === "string" ? v.trim() : v])
      )
    ),
  };
}

/** Auto-suggest mapping from raw header → canonical field. */
export function suggestMapping(headers: string[]): Record<string, CanonicalField | "__ignore__"> {
  const out: Record<string, CanonicalField | "__ignore__"> = {};
  const used = new Set<CanonicalField>();
  for (const h of headers) {
    const key = h.toLowerCase().trim();
    const alias = ALIAS_MAP[key];
    if (alias && !used.has(alias)) {
      out[h] = alias;
      used.add(alias);
    } else {
      out[h] = "__ignore__";
    }
  }
  return out;
}

/** Apply the user's mapping → canonical row objects. */
export function applyMapping(
  rows: Record<string, any>[],
  mapping: Record<string, CanonicalField | "__ignore__">
): Record<CanonicalField, string>[] {
  return rows.map((r) => {
    const out: Partial<Record<CanonicalField, string>> = {};
    for (const [src, target] of Object.entries(mapping)) {
      if (target === "__ignore__") continue;
      out[target] = (r[src] ?? "").toString().trim();
    }
    return out as Record<CanonicalField, string>;
  });
}

/** Normalise an Indian/text date to ISO. Returns null if unparseable. */
export function normaliseDate(input: string): string | null {
  if (!input) return null;
  const s = input.trim();
  // dd/mm/yyyy or dd-mm-yyyy
  const m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  if (m) {
    const dd = m[1].padStart(2, "0");
    const mm = m[2].padStart(2, "0");
    let yy = m[3];
    if (yy.length === 2) yy = "20" + yy;
    return `${yy}-${mm}-${dd}`;
  }
  // try Date parse
  const t = Date.parse(s);
  if (!isNaN(t)) {
    const d = new Date(t);
    return d.toISOString().slice(0, 10);
  }
  return null;
}
