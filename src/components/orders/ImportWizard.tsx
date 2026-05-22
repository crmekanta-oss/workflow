import { useState, useEffect, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogDescription,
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
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Loader2, Upload, AlertTriangle, CheckCircle2, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import {
  parseFile,
  suggestMapping,
  applyMapping,
  normaliseDate,
  FIELD_LABELS,
  REQUIRED_FIELDS,
  OPTIONAL_FIELDS,
  type CanonicalField,
} from "@/lib/importParser";
import { resolvePod } from "@/lib/podRules";
import {
  EXECUTION_LABELS,
  POD_LABELS,
  type ExecutionMode,
  type PodType,
  type OrderStatus,
} from "@/lib/orderStatus";

type Step = "upload" | "mapping" | "preview" | "duplicates" | "review" | "done";

interface ParsedRow extends Record<CanonicalField, string> {}

interface ResolvedRow {
  src: ParsedRow;
  rowIndex: number;
  // Resolved values
  vendor_id: string | null;
  vendor_name: string;
  vendor_prefix: string | null;
  sla_days: number | null;
  execution: ExecutionMode;
  pod: PodType;
  order_no: string | null; // built after dup pass
  suffix: string | null;
  customer_name: string;
  customer_address: string;
  order_date_iso: string | null;
  sla_deadline_iso: string | null;
  initial_status: OrderStatus;
  flags: string[]; // human-readable warnings
  duplicate_action: "pending" | "skip" | "overwrite" | "create_new" | "none";
  existing_order_id: string | null;
  existing_count_for_no: number;
  // Ready stock suggestion
  style_id: string | null;
  style_match: "exact" | "partial" | "sku" | "saved" | "manual" | "none";
  ready_match: null | {
    type: "fully_stitched" | "semi_stitched";
    ready_stock_id: string;
    matched_size: string; // for semi: the semi-stitch size used
  };
  ready_action: "pending" | "approve" | "mto"; // user decision
}

const ALL_FIELDS = [...REQUIRED_FIELDS, ...OPTIONAL_FIELDS] as const;

export function ImportWizard({
  open,
  onClose,
  onComplete,
}: {
  open: boolean;
  onClose: () => void;
  onComplete: () => void;
}) {
  const { user } = useAuth();
  const [step, setStep] = useState<Step>("upload");
  const [busy, setBusy] = useState(false);

  const [file, setFile] = useState<File | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, any>[]>([]);
  const [mapping, setMapping] = useState<Record<string, CanonicalField | "__ignore__">>({});

  const [parsed, setParsed] = useState<ParsedRow[]>([]);
  const [removed, setRemoved] = useState<Set<number>>(new Set());

  const [resolved, setResolved] = useState<ResolvedRow[]>([]);
  const [importedCount, setImportedCount] = useState(0);

  // master data caches
  const [vendors, setVendors] = useState<{ id: string; name: string; prefix: string; sla_days: number }[]>([]);
  const [upsCountries, setUpsCountries] = useState<string[]>([]);
  const [styles, setStyles] = useState<{ id: string; name: string; sku: string | null }[]>([]);
  const [savedMappings, setSavedMappings] = useState<Map<string, string>>(new Map()); // raw_lower -> style_id

  function reset() {
    setStep("upload");
    setFile(null);
    setHeaders([]);
    setRawRows([]);
    setMapping({});
    setParsed([]);
    setRemoved(new Set());
    setResolved([]);
    setImportedCount(0);
  }

  useEffect(() => {
    if (open) {
      reset();
      void loadMasters();
    }
  }, [open]);

  async function loadMasters() {
    const [vRes, sRes, sysRes, mRes] = await Promise.all([
      supabase.from("vendors").select("id, name, prefix, sla_days").eq("active", true),
      supabase.from("styles").select("id, name, sku").eq("active", true),
      supabase.from("system_settings").select("value").eq("key", "ups_countries").maybeSingle(),
      supabase.from("product_name_mappings").select("raw_product_name, style_id"),
    ]);
    setVendors(vRes.data ?? []);
    setStyles(sRes.data ?? []);
    setUpsCountries(Array.isArray(sysRes.data?.value) ? (sysRes.data!.value as string[]) : []);
    const m = new Map<string, string>();
    for (const row of mRes.data ?? []) {
      if (row.raw_product_name && row.style_id) {
        m.set(row.raw_product_name.toLowerCase().trim(), row.style_id);
      }
    }
    setSavedMappings(m);
  }

  // ==== Step 1: file → parse ====
  async function handleFile(f: File) {
    setBusy(true);
    try {
      const { headers, rows } = await parseFile(f);
      if (rows.length === 0) {
        toast.error("File is empty");
        setBusy(false);
        return;
      }
      setFile(f);
      setHeaders(headers);
      setRawRows(rows);
      setMapping(suggestMapping(headers));
      setStep("mapping");
    } catch (e: any) {
      toast.error(`Could not parse file: ${e.message ?? e}`);
    } finally {
      setBusy(false);
    }
  }

  // ==== Step 2: mapping → preview ====
  function confirmMapping() {
    const mapped = Object.values(mapping).filter((v) => v !== "__ignore__") as CanonicalField[];
    const missing = REQUIRED_FIELDS.filter((f) => !mapped.includes(f));
    if (missing.length > 0) {
      toast.error(`Missing required fields: ${missing.map((f) => FIELD_LABELS[f]).join(", ")}`);
      return;
    }
    setParsed(applyMapping(rawRows, mapping));
    setRemoved(new Set());
    setStep("preview");
  }

  // ==== Step 3-9: from preview → resolve & dup-check ====
  async function processRows() {
    setBusy(true);
    const kept = parsed.filter((_, i) => !removed.has(i));

    // Build initial resolved rows (without order_no yet)
    const draft: ResolvedRow[] = kept.map((r, idx) => {
      const flags: string[] = [];
      // missing required
      for (const f of REQUIRED_FIELDS) {
        if (!r[f]) flags.push(`Missing ${FIELD_LABELS[f]}`);
      }

      // Vendor match
      const vNorm = (r.vendor ?? "").toLowerCase().trim();
      const vendor = vendors.find((v) => v.name.toLowerCase().trim() === vNorm);
      if (!vendor) flags.push("Unknown vendor");

      // Execution always defaults to MTO; ready-stock detection may upgrade it later.
      const execution: ExecutionMode = "chennai_mto";

      // Match style — priority: saved mapping → exact → SKU → partial → none
      const productRaw = (r.product_name ?? "").trim();
      const productNorm = productRaw.toLowerCase();
      const skuNorm = (r.sku ?? "").toLowerCase().trim();
      let matchedStyleId: string | null = null;
      let matchType: ResolvedRow["style_match"] = "none";

      if (productNorm) {
        const savedId = savedMappings.get(productNorm);
        if (savedId && styles.find((s) => s.id === savedId)) {
          matchedStyleId = savedId;
          matchType = "saved";
        }
      }
      if (!matchedStyleId && productNorm) {
        const exact = styles.find((s) => s.name.toLowerCase().trim() === productNorm);
        if (exact) {
          matchedStyleId = exact.id;
          matchType = "exact";
        }
      }
      if (!matchedStyleId && skuNorm) {
        const bySku = styles.find((s) => (s.sku ?? "").toLowerCase().trim() === skuNorm);
        if (bySku) {
          matchedStyleId = bySku.id;
          matchType = "sku";
        }
      }
      if (!matchedStyleId && productNorm) {
        const partial = styles.find(
          (s) => s.name && productNorm.includes(s.name.toLowerCase().trim())
        );
        if (partial) {
          matchedStyleId = partial.id;
          matchType = "partial";
          flags.push("Style partial-match — verify");
        }
      }
      if (!matchedStyleId && productRaw) {
        flags.push("No style match — pick one");
      }

      // Customer fill
      let customer_name = r.customer_name ?? "";
      let customer_address = r.customer_address ?? "";
      if (vendor && vendor.prefix.toUpperCase() !== "EK") {
        // For non-website vendors, pull from vendor master via async fetch later if needed.
      }

      const pod = resolvePod(customer_address, upsCountries);
      if (pod === "UNRESOLVED" && customer_address) flags.push("POD unresolved");

      const orderDate = normaliseDate(r.order_date);
      if (!orderDate && r.order_date) flags.push("Bad order date");

      // SLA deadline
      let sla_deadline: string | null = null;
      if (orderDate && vendor) {
        const d = new Date(orderDate);
        d.setDate(d.getDate() + vendor.sla_days);
        sla_deadline = d.toISOString().slice(0, 10);
      }

      // Default initial status — MTO starts at order_pasted
      const initial_status: OrderStatus = "order_pasted";

      return {
        src: r,
        rowIndex: idx,
        vendor_id: vendor?.id ?? null,
        vendor_name: r.vendor ?? "",
        vendor_prefix: vendor?.prefix ?? null,
        sla_days: vendor?.sla_days ?? null,
        execution,
        pod,
        order_no: null,
        suffix: null,
        customer_name,
        customer_address,
        order_date_iso: orderDate,
        sla_deadline_iso: sla_deadline,
        initial_status,
        flags,
        duplicate_action: "none",
        existing_order_id: null,
        existing_count_for_no: 0,
        style_id: matchedStyleId,
        style_match: matchType,
        ready_match: null,
        ready_action: "pending",
      } as ResolvedRow;
    });

    // Pull vendor contact details for non-EK rows that need it
    const needyVendorIds = Array.from(
      new Set(
        draft
          .filter(
            (d) =>
              d.vendor_id &&
              d.vendor_prefix &&
              d.vendor_prefix.toUpperCase() !== "EK" &&
              (!d.customer_name || !d.customer_address)
          )
          .map((d) => d.vendor_id!)
      )
    );
    if (needyVendorIds.length > 0) {
      const { data: vd } = await supabase
        .from("vendors")
        .select("id, contact_person, address")
        .in("id", needyVendorIds);
      const map = new Map((vd ?? []).map((v) => [v.id, v]));
      for (const d of draft) {
        if (
          d.vendor_id &&
          d.vendor_prefix &&
          d.vendor_prefix.toUpperCase() !== "EK"
        ) {
          const v = map.get(d.vendor_id);
          if (v) {
            d.customer_name = v.contact_person ?? d.customer_name;
            d.customer_address = v.address ?? d.customer_address;
            // re-resolve POD
            d.pod = resolvePod(d.customer_address, upsCountries);
            if (d.pod === "UNRESOLVED" && d.customer_address) {
              if (!d.flags.includes("POD unresolved")) d.flags.push("POD unresolved");
            } else {
              d.flags = d.flags.filter((f) => f !== "POD unresolved");
            }
          }
        }
      }
    }

    // Build base order numbers: PREFIX + ORIGINAL_NO
    // Then group rows sharing the same base → assign suffix A, B, C…
    const groupMap = new Map<string, ResolvedRow[]>();
    for (const d of draft) {
      if (!d.vendor_prefix || !d.src.order_number) {
        // can't build order_no yet — leave null, flagged
        continue;
      }
      const base = `${d.vendor_prefix.toUpperCase()}${d.src.order_number.trim()}`;
      const arr = groupMap.get(base) ?? [];
      arr.push(d);
      groupMap.set(base, arr);
    }
    for (const [base, arr] of groupMap) {
      if (arr.length === 1) {
        arr[0].order_no = base;
        arr[0].suffix = null;
      } else {
        arr.forEach((d, i) => {
          const sfx = String.fromCharCode(65 + i); // A, B, C…
          d.order_no = base + sfx;
          d.suffix = sfx;
        });
      }
    }

    // Duplicate detection against DB
    const allOrderNos = draft.map((d) => d.order_no).filter(Boolean) as string[];
    if (allOrderNos.length > 0) {
      const { data: existing } = await supabase
        .from("orders")
        .select("id, order_no")
        .in("order_no", allOrderNos);
      const exMap = new Map((existing ?? []).map((e) => [e.order_no, e.id]));
      for (const d of draft) {
        if (d.order_no && exMap.has(d.order_no)) {
          d.duplicate_action = "pending";
          d.existing_order_id = exMap.get(d.order_no) ?? null;
          d.existing_count_for_no = 1;
        }
      }
    }

    // ====== Ready Stock Auto-Detection ======
    // Skip rows that are duplicates pending resolution OR set to skip; also skip rows with no style.
    const candidates = draft.filter(
      (d) => d.style_id && d.duplicate_action !== "pending" && d.duplicate_action !== "skip" && d.src.size
    );
    const styleIds = Array.from(new Set(candidates.map((d) => d.style_id!)));
    if (styleIds.length > 0) {
      const [stockRes, rulesRes] = await Promise.all([
        supabase
          .from("ready_stock")
          .select("id, style_id, size, qty, type")
          .in("style_id", styleIds)
          .gt("qty", 0),
        supabase
          .from("style_semi_stitch_rules")
          .select("id, style_id, semi_stitch_size, can_fulfil_sizes")
          .in("style_id", styleIds),
      ]);

      // In-memory available qty per ready_stock id (so multiple orders don't double-claim)
      const stockAvail = new Map<string, number>();
      for (const s of stockRes.data ?? []) stockAvail.set(s.id, s.qty);

      // Index: style_id -> fully_stitched rows by size
      const fullyByStyleSize = new Map<string, { id: string; size: string }[]>();
      // Index: style_id -> semi_stitched rows
      const semiByStyle = new Map<string, { id: string; size: string }[]>();
      for (const s of stockRes.data ?? []) {
        if (s.type === "fully_stitched") {
          const k = s.style_id!;
          const arr = fullyByStyleSize.get(k) ?? [];
          arr.push({ id: s.id, size: s.size ?? "" });
          fullyByStyleSize.set(k, arr);
        } else if (s.type === "semi_stitched") {
          const k = s.style_id!;
          const arr = semiByStyle.get(k) ?? [];
          arr.push({ id: s.id, size: s.size ?? "" });
          semiByStyle.set(k, arr);
        }
      }

      // Index semi-stitch rules: style_id -> Map<semiSize, fulfilSizes[]>
      const rulesByStyle = new Map<string, Map<string, string[]>>();
      for (const r of rulesRes.data ?? []) {
        const inner = rulesByStyle.get(r.style_id) ?? new Map<string, string[]>();
        const list = Array.isArray(r.can_fulfil_sizes)
          ? (r.can_fulfil_sizes as any[]).map((x) => String(x))
          : [];
        inner.set(String(r.semi_stitch_size), list);
        rulesByStyle.set(r.style_id, inner);
      }

      for (const d of candidates) {
        const orderedSize = (d.src.size ?? "").trim();
        if (!orderedSize) continue;

        // Step 1: fully stitched, exact size match
        const fullyList = fullyByStyleSize.get(d.style_id!) ?? [];
        const fullyHit = fullyList.find(
          (s) => s.size.toLowerCase() === orderedSize.toLowerCase() && (stockAvail.get(s.id) ?? 0) > 0
        );
        if (fullyHit) {
          d.ready_match = {
            type: "fully_stitched",
            ready_stock_id: fullyHit.id,
            matched_size: fullyHit.size,
          };
          stockAvail.set(fullyHit.id, (stockAvail.get(fullyHit.id) ?? 1) - 1);
          continue;
        }

        // Step 2: semi-stitched — find a semi size whose can_fulfil_sizes covers orderedSize
        const semiList = semiByStyle.get(d.style_id!) ?? [];
        const rules = rulesByStyle.get(d.style_id!);
        if (rules) {
          const semiHit = semiList.find((s) => {
            if ((stockAvail.get(s.id) ?? 0) <= 0) return false;
            const fulfils = rules.get(s.size) ?? [];
            return fulfils.some((x) => x.toLowerCase() === orderedSize.toLowerCase());
          });
          if (semiHit) {
            d.ready_match = {
              type: "semi_stitched",
              ready_stock_id: semiHit.id,
              matched_size: semiHit.size,
            };
            stockAvail.set(semiHit.id, (stockAvail.get(semiHit.id) ?? 1) - 1);
          }
        }
      }
    }

    setResolved(draft);
    setBusy(false);

    const dups = draft.filter((d) => d.duplicate_action === "pending");
    if (dups.length > 0) setStep("duplicates");
    else setStep("review");
  }

  function setDupAction(idx: number, action: ResolvedRow["duplicate_action"]) {
    setResolved((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], duplicate_action: action };
      return next;
    });
  }

  function bulkSkipDups() {
    setResolved((prev) =>
      prev.map((d) => (d.duplicate_action === "pending" ? { ...d, duplicate_action: "skip" } : d))
    );
  }

  // ==== Final: insert ====
  // Mappings the user manually picked or accepted via partial-match — candidates to remember
  const [mappingPrompt, setMappingPrompt] = useState<
    null | { items: { rawName: string; styleId: string; styleName: string }[] }
  >(null);

  async function confirmImport() {
    if (!user) return;

    // Block if any ready_match still pending decision
    const pendingDecisions = resolved.filter(
      (d) =>
        d.ready_match !== null &&
        d.ready_action === "pending" &&
        d.duplicate_action !== "skip" &&
        d.duplicate_action !== "pending"
    );
    if (pendingDecisions.length > 0) {
      toast.error(
        `${pendingDecisions.length} ready-stock suggestion(s) need a decision (Approve / Send to MTO).`
      );
      return;
    }

    // Block if any row still has no style match
    const stillUnmapped = resolved.filter(
      (d) =>
        d.style_match === "none" &&
        !d.style_id &&
        d.duplicate_action !== "skip" &&
        d.duplicate_action !== "pending" &&
        d.src.product_name
    );
    if (stillUnmapped.length > 0) {
      toast.error(`${stillUnmapped.length} row(s) need a style picked.`);
      return;
    }

    // Gather mapping candidates: manual picks + partial matches the user accepted
    const candidates = new Map<string, { styleId: string; styleName: string }>();
    for (const d of resolved) {
      if (
        (d.style_match === "manual" || d.style_match === "partial") &&
        d.style_id &&
        d.src.product_name
      ) {
        const raw = d.src.product_name.trim();
        const lower = raw.toLowerCase();
        if (!candidates.has(lower) && !savedMappings.has(lower)) {
          const sty = styles.find((s) => s.id === d.style_id);
          candidates.set(lower, {
            styleId: d.style_id,
            styleName: sty?.name ?? "—",
          });
        }
      }
    }
    if (candidates.size > 0) {
      setMappingPrompt({
        items: Array.from(candidates, ([raw, v]) => ({
          rawName: raw,
          styleId: v.styleId,
          styleName: v.styleName,
        })),
      });
      return; // wait for user choice; then runImport() is called
    }

    await runImport();
  }

  async function saveMappingsAndImport(remember: boolean) {
    if (remember && mappingPrompt) {
      // Use upsert keyed on raw_product_name (case-insensitive via unique index)
      const rows = mappingPrompt.items.map((it) => ({
        raw_product_name: it.rawName,
        style_id: it.styleId,
        mapped_by: user?.email ?? null,
        created_by: user?.id ?? null,
      }));
      const { error } = await supabase
        .from("product_name_mappings")
        .upsert(rows, { onConflict: "raw_product_name" });
      if (error) {
        // unique index is on lower() — fallback: insert one-by-one ignoring duplicates
        for (const r of rows) {
          await supabase.from("product_name_mappings").insert(r);
        }
      }
    }
    setMappingPrompt(null);
    await runImport();
  }

  async function runImport() {
    if (!user) return;
    setBusy(true);

    const toImport = resolved.filter(
      (d) =>
        d.duplicate_action !== "skip" &&
        d.duplicate_action !== "pending" &&
        d.flags.filter((f) => f.startsWith("Missing")).length === 0 &&
        d.vendor_id &&
        d.order_no
    );

    let success = 0;
    let failed = 0;
    for (const d of toImport) {
      // Resolve final execution + status from ready-stock decision
      let execution: ExecutionMode = "chennai_mto";
      // MTO orders enter Execution Review queue (pending_review) for admin approval before production starts
      let initial_status: OrderStatus = "pending_review";
      let stockToReserve: { id: string } | null = null;

      if (d.ready_match && d.ready_action === "approve") {
        if (d.ready_match.type === "fully_stitched") {
          execution = "fully_stitched_ready_stock";
          initial_status = "qc"; // Status 7 — skip to QC
        } else {
          execution = "semi_stitch_ready_stock";
          initial_status = "stitching"; // Status 5 — skip to Stitching
        }
        stockToReserve = { id: d.ready_match.ready_stock_id };
      }

      const qr = `WC-${d.order_no}-${Date.now().toString(36).slice(-4)}`;

      const payload = {
        order_no: d.order_no!,
        original_order_no: d.src.order_number,
        suffix: d.suffix,
        order_date: d.order_date_iso,
        imported_by: user.id,
        product_name: d.src.product_name,
        size: d.src.size || null,
        customisation: d.src.customisation || null,
        execution,
        vendor_id: d.vendor_id,
        customer_name: d.customer_name || null,
        customer_address: d.customer_address || null,
        pod: d.pod,
        sla_deadline: d.sla_deadline_iso,
        current_status: initial_status,
        qr_code: qr,
        style_id: d.style_id,
      };

      let res;
      if (d.duplicate_action === "overwrite" && d.existing_order_id) {
        res = await supabase.from("orders").update(payload).eq("id", d.existing_order_id);
      } else if (d.duplicate_action === "create_new") {
        const uniqueNo = `${payload.order_no}-${Date.now().toString(36).slice(-3)}`;
        res = await supabase.from("orders").insert([{ ...payload, order_no: uniqueNo }]);
      } else {
        res = await supabase.from("orders").insert([payload]);
      }
      if (res.error) {
        failed++;
        // eslint-disable-next-line no-console
        console.error("Import row failed", res.error, payload);
      } else {
        success++;
        // Reserve ready stock (reserved_qty +=1; deducted from qty on shipping, released on cancel)
        if (stockToReserve) {
          const { data: cur } = await supabase
            .from("ready_stock")
            .select("reserved_qty")
            .eq("id", stockToReserve.id)
            .maybeSingle();
          const newReserved = (cur?.reserved_qty ?? 0) + 1;
          await supabase
            .from("ready_stock")
            .update({ reserved_qty: newReserved, updated_at: new Date().toISOString() })
            .eq("id", stockToReserve.id);
        }
        // log import event
        await supabase.from("communication_log").insert([
          {
            order_id: d.existing_order_id,
            event_type: "import",
            message: `Order imported (${EXECUTION_LABELS[execution]})`,
            actor_name: user.email ?? "Importer",
            created_by: user.id,
          },
        ]);
      }
    }

    setImportedCount(success);
    setBusy(false);
    if (failed > 0) toast.error(`${failed} row(s) failed`);
    if (success > 0) toast.success(`Imported ${success} order(s)`);
    setStep("done");
  }

  function setReadyAction(idx: number, action: "approve" | "mto") {
    setResolved((prev) => {
      const next = [...prev];
      next[idx] = { ...next[idx], ready_action: action };
      return next;
    });
  }

  function bulkReadyAction(action: "approve" | "mto") {
    setResolved((prev) =>
      prev.map((d) => (d.ready_match ? { ...d, ready_action: action } : d))
    );
  }

  function setRowStyle(idx: number, styleId: string) {
    setResolved((prev) => {
      const next = [...prev];
      const cur = next[idx];
      next[idx] = {
        ...cur,
        style_id: styleId,
        style_match: "manual",
        flags: cur.flags.filter(
          (f) => f !== "No style match — pick one" && f !== "Style partial-match — verify"
        ),
      };
      return next;
    });
  }

  const flaggedCount = resolved.filter((r) => r.flags.length > 0).length;
  const skippedCount = resolved.filter((r) => r.duplicate_action === "skip").length;
  const importableCount = resolved.filter(
    (r) =>
      r.duplicate_action !== "skip" &&
      r.duplicate_action !== "pending" &&
      r.flags.filter((f) => f.startsWith("Missing")).length === 0 &&
      r.vendor_id &&
      r.order_no
  ).length;

  return (
    <>
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Import Orders</DialogTitle>
          <DialogDescription>
            Step{" "}
            <strong>
              {step === "upload"
                ? "1 — Upload"
                : step === "mapping"
                ? "2 — Field mapping"
                : step === "preview"
                ? "3 — Preview"
                : step === "duplicates"
                ? "4 — Duplicates"
                : step === "review"
                ? "5 — Review"
                : "Done"}
            </strong>
          </DialogDescription>
        </DialogHeader>

        {/* === Step: Upload === */}
        {step === "upload" && (
          <div className="py-6">
            <label
              htmlFor="import-file"
              className="block border-2 border-dashed rounded-xl p-10 text-center cursor-pointer hover:bg-muted/30 transition"
            >
              <Upload className="h-8 w-8 mx-auto text-muted-foreground" />
              <div className="mt-3 font-medium">Click to select CSV or Excel file</div>
              <div className="text-xs text-muted-foreground mt-1">
                Required columns: Order Date, Order Number, Product Name, Size, Vendor.
                Optional: Customisation, Customer Name, Customer Address. Execution
                routing is auto-determined from ready stock — do not include it.
              </div>
              <input
                id="import-file"
                type="file"
                accept=".csv,.xlsx,.xls"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleFile(f);
                }}
              />
            </label>
            {busy && (
              <div className="text-center mt-4">
                <Loader2 className="h-5 w-5 animate-spin inline text-muted-foreground" />
              </div>
            )}
          </div>
        )}

        {/* === Step: Mapping === */}
        {step === "mapping" && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              File detected: <strong>{file?.name}</strong> · {rawRows.length} rows
            </p>
            <div className="rounded-lg border max-h-[420px] overflow-y-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>File Column</TableHead>
                    <TableHead>Sample</TableHead>
                    <TableHead>Map to</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {headers.map((h) => (
                    <TableRow key={h}>
                      <TableCell className="font-medium">{h}</TableCell>
                      <TableCell className="text-xs text-muted-foreground max-w-[180px] truncate">
                        {String(rawRows[0]?.[h] ?? "")}
                      </TableCell>
                      <TableCell>
                        <Select
                          value={mapping[h] ?? "__ignore__"}
                          onValueChange={(v) =>
                            setMapping((m) => ({ ...m, [h]: v as CanonicalField | "__ignore__" }))
                          }
                        >
                          <SelectTrigger className="w-[220px]">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__ignore__">— Ignore —</SelectItem>
                            {ALL_FIELDS.map((f) => (
                              <SelectItem key={f} value={f}>
                                {FIELD_LABELS[f]}
                                {(REQUIRED_FIELDS as readonly string[]).includes(f) ? " *" : ""}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        )}

        {/* === Step: Preview === */}
        {step === "preview" && (
          <PreviewTable
            rows={parsed}
            removed={removed}
            onToggle={(i) =>
              setRemoved((s) => {
                const n = new Set(s);
                if (n.has(i)) n.delete(i);
                else n.add(i);
                return n;
              })
            }
          />
        )}

        {/* === Step: Duplicates === */}
        {step === "duplicates" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm">
                Found{" "}
                <strong>
                  {resolved.filter((r) => r.duplicate_action === "pending").length}
                </strong>{" "}
                duplicate order number(s) already in Workchart.
              </p>
              <Button variant="outline" size="sm" onClick={bulkSkipDups}>
                Skip All
              </Button>
            </div>
            <div className="rounded-lg border max-h-[420px] overflow-y-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Order No</TableHead>
                    <TableHead>Product</TableHead>
                    <TableHead>Resolution</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {resolved.map((r, i) =>
                    r.duplicate_action === "pending" || r.existing_order_id ? (
                      <TableRow key={i}>
                        <TableCell className="font-mono text-xs">{r.order_no}</TableCell>
                        <TableCell>{r.src.product_name}</TableCell>
                        <TableCell>
                          <Select
                            value={r.duplicate_action === "pending" ? "" : r.duplicate_action}
                            onValueChange={(v) =>
                              setDupAction(i, v as ResolvedRow["duplicate_action"])
                            }
                          >
                            <SelectTrigger className="w-[180px]">
                              <SelectValue placeholder="Choose…" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="skip">Skip</SelectItem>
                              <SelectItem value="overwrite">Overwrite existing</SelectItem>
                              <SelectItem value="create_new">Create new</SelectItem>
                            </SelectContent>
                          </Select>
                        </TableCell>
                      </TableRow>
                    ) : null
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
        )}

        {/* === Step: Review === */}
        {step === "review" && (
          <ReviewView
            rows={resolved}
            styles={styles}
            onSetReadyAction={setReadyAction}
            onBulkReady={bulkReadyAction}
            onSetStyle={setRowStyle}
          />
        )}

        {/* === Step: Done === */}
        {step === "done" && (
          <div className="py-12 text-center">
            <CheckCircle2 className="h-12 w-12 text-success mx-auto" />
            <div className="mt-3 text-lg font-semibold">{importedCount} order(s) imported</div>
            <p className="text-sm text-muted-foreground mt-1">
              They are now visible in the Orders dashboard.
            </p>
          </div>
        )}

        <DialogFooter className="gap-2 flex-wrap">
          {step === "upload" && (
            <Button variant="outline" onClick={onClose}>
              Cancel
            </Button>
          )}
          {step === "mapping" && (
            <>
              <Button variant="outline" onClick={() => setStep("upload")}>
                Back
              </Button>
              <Button onClick={confirmMapping}>Continue</Button>
            </>
          )}
          {step === "preview" && (
            <>
              <Button variant="outline" onClick={() => setStep("mapping")}>
                Back
              </Button>
              <Button onClick={processRows} disabled={busy}>
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                Process {parsed.length - removed.size} row(s)
              </Button>
            </>
          )}
          {step === "duplicates" && (
            <>
              <Button variant="outline" onClick={() => setStep("preview")}>
                Back
              </Button>
              <Button
                disabled={resolved.some((r) => r.duplicate_action === "pending")}
                onClick={() => setStep("review")}
              >
                Continue
              </Button>
            </>
          )}
          {step === "review" && (
            <>
              <Button variant="outline" onClick={() => setStep("preview")}>
                Back
              </Button>
              <div className="flex-1 text-xs text-muted-foreground self-center">
                {importableCount} ready · {flaggedCount} flagged · {skippedCount} skipped
              </div>
              <Button onClick={confirmImport} disabled={busy || importableCount === 0}>
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                Confirm Import ({importableCount})
              </Button>
            </>
          )}
          {step === "done" && (
            <Button onClick={onComplete}>Done</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <AlertDialog open={!!mappingPrompt} onOpenChange={(o) => !o && setMappingPrompt(null)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remember these mappings for next time?</AlertDialogTitle>
          <AlertDialogDescription>
            We'll auto-map these raw product names to the chosen styles on future imports.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="max-h-[260px] overflow-y-auto rounded-md border text-xs">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Raw Product Name</TableHead>
                <TableHead>Style</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {mappingPrompt?.items.map((it) => (
                <TableRow key={it.rawName}>
                  <TableCell className="max-w-[280px] truncate" title={it.rawName}>{it.rawName}</TableCell>
                  <TableCell>{it.styleName}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => saveMappingsAndImport(false)}>
            No, just import
          </AlertDialogCancel>
          <AlertDialogAction onClick={() => saveMappingsAndImport(true)}>
            Yes, remember
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
    </>
  );
}

function PreviewTable({
  rows,
  removed,
  onToggle,
}: {
  rows: ParsedRow[];
  removed: Set<number>;
  onToggle: (i: number) => void;
}) {
  const issues = useMemo(
    () =>
      rows.map((r) => REQUIRED_FIELDS.filter((f) => !r[f]).map((f) => FIELD_LABELS[f])),
    [rows]
  );

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {rows.length} row(s) parsed. Rows with missing required fields are highlighted.
      </p>
      <div className="rounded-lg border max-h-[420px] overflow-y-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10"></TableHead>
              <TableHead>Order #</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Product</TableHead>
              <TableHead>Size</TableHead>
              <TableHead>Vendor</TableHead>
              <TableHead>Customisation</TableHead>
              <TableHead>Issues</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r, i) => {
              const bad = issues[i].length > 0;
              const isRemoved = removed.has(i);
              return (
                <TableRow
                  key={i}
                  className={
                    isRemoved
                      ? "opacity-40 line-through"
                      : bad
                      ? "bg-destructive/5"
                      : ""
                  }
                >
                  <TableCell>
                    <Button size="icon" variant="ghost" onClick={() => onToggle(i)}>
                      {isRemoved ? <X className="h-4 w-4" /> : <Trash2 className="h-4 w-4" />}
                    </Button>
                  </TableCell>
                  <TableCell className="font-mono text-xs">{r.order_number}</TableCell>
                  <TableCell className="text-xs">{r.order_date}</TableCell>
                  <TableCell>{r.product_name}</TableCell>
                  <TableCell>{r.size}</TableCell>
                  <TableCell>{r.vendor}</TableCell>
                  <TableCell className="text-xs">{r.customisation}</TableCell>
                  <TableCell className="text-xs text-destructive">
                    {issues[i].join(", ")}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function ReviewView({
  rows,
  styles,
  onSetReadyAction,
  onBulkReady,
  onSetStyle,
}: {
  rows: ResolvedRow[];
  styles: { id: string; name: string; sku: string | null }[];
  onSetReadyAction: (idx: number, action: "approve" | "mto") => void;
  onBulkReady: (action: "approve" | "mto") => void;
  onSetStyle: (idx: number, styleId: string) => void;
}) {
  // Indexes preserved so we can pass the right idx to setReadyAction
  const indexed = rows.map((r, i) => ({ r, i }));
  const suggestions = indexed.filter(
    ({ r }) =>
      r.ready_match !== null &&
      r.duplicate_action !== "skip" &&
      r.duplicate_action !== "pending"
  );
  const mto = indexed.filter(
    ({ r }) =>
      r.ready_match === null &&
      r.duplicate_action !== "skip" &&
      r.duplicate_action !== "pending"
  );
  const unmapped = indexed.filter(
    ({ r }) =>
      r.style_match === "none" &&
      !r.style_id &&
      r.duplicate_action !== "skip" &&
      r.duplicate_action !== "pending" &&
      r.src.product_name
  );
  const partial = indexed.filter(
    ({ r }) =>
      r.style_match === "partial" &&
      r.duplicate_action !== "skip" &&
      r.duplicate_action !== "pending"
  );
  const skipped = indexed.filter(({ r }) => r.duplicate_action === "skip");

  const fullyCount = suggestions.filter(({ r }) => r.ready_match?.type === "fully_stitched").length;
  const semiCount = suggestions.filter(({ r }) => r.ready_match?.type === "semi_stitched").length;

  const StylePicker = ({ idx, value }: { idx: number; value: string | null }) => (
    <Select value={value ?? ""} onValueChange={(v) => onSetStyle(idx, v)}>
      <SelectTrigger className="w-[260px] h-8">
        <SelectValue placeholder="Select Style…" />
      </SelectTrigger>
      <SelectContent className="max-h-[280px]">
        {styles.map((s) => (
          <SelectItem key={s.id} value={s.id}>
            {s.name}
            {s.sku ? ` · ${s.sku}` : ""}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  return (
    <div className="space-y-5">
      {/* === Section 1: Ready Stock Suggestions === */}
      {suggestions.length > 0 && (
        <div className="rounded-xl border-2 border-warning/40 bg-warning/5 p-4 space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-2">
              <span className="text-lg">⚡</span>
              <h3 className="font-semibold text-sm">
                Ready Stock Available for {suggestions.length} order(s)
              </h3>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => onBulkReady("approve")}>
                Approve All Suggestions
              </Button>
              <Button size="sm" variant="outline" onClick={() => onBulkReady("mto")}>
                Send All to MTO
              </Button>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            {fullyCount > 0 &&
              `${fullyCount} from Fully Stitched stock — approve to skip to QC. `}
            {semiCount > 0 &&
              `${semiCount} from Semi-Stitched stock — approve to skip to Stitching.`}
          </p>
          <div className="rounded-lg border bg-background overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Order</TableHead>
                  <TableHead>Style</TableHead>
                  <TableHead>Size</TableHead>
                  <TableHead>Match</TableHead>
                  <TableHead>Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {suggestions.map(({ r, i }) => (
                  <TableRow key={i}>
                    <TableCell className="font-mono text-xs">{r.order_no ?? "—"}</TableCell>
                    <TableCell className="text-xs">{r.src.product_name}</TableCell>
                    <TableCell className="text-xs">{r.src.size}</TableCell>
                    <TableCell className="text-xs">
                      {r.ready_match?.type === "fully_stitched" ? (
                        <span className="inline-flex items-center rounded-full bg-success/15 text-success px-2 py-0.5 font-medium">
                          Fully Stitched
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-full bg-primary/10 text-primary px-2 py-0.5 font-medium">
                          Semi-Stitch · {r.ready_match?.matched_size}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Select
                        value={r.ready_action === "pending" ? "" : r.ready_action}
                        onValueChange={(v) => onSetReadyAction(i, v as "approve" | "mto")}
                      >
                        <SelectTrigger className="w-[160px] h-8">
                          <SelectValue placeholder="Choose…" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="approve">Approve</SelectItem>
                          <SelectItem value="mto">Send to MTO</SelectItem>
                        </SelectContent>
                      </Select>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {/* === Section 1.5: Style Mapping === */}
      {(unmapped.length > 0 || partial.length > 0) && (
        <div className="rounded-xl border-2 border-destructive/40 bg-destructive/5 p-4 space-y-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-destructive" />
            <h3 className="font-semibold text-sm">
              Style Mapping Needed
              {unmapped.length > 0 && ` · ${unmapped.length} unmapped`}
              {partial.length > 0 && ` · ${partial.length} partial-match`}
            </h3>
          </div>
          <p className="text-xs text-muted-foreground">
            Pick the correct style for each row. Unmapped rows must be assigned before import.
            Partial matches are best-guesses — verify or replace.
          </p>
          <div className="rounded-lg border bg-background overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Order</TableHead>
                  <TableHead>Raw Product Name</TableHead>
                  <TableHead>Match</TableHead>
                  <TableHead>Style</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {[...unmapped, ...partial].map(({ r, i }) => (
                  <TableRow
                    key={i}
                    className={r.style_match === "none" ? "bg-destructive/5" : "bg-warning/5"}
                  >
                    <TableCell className="font-mono text-xs">{r.order_no ?? "—"}</TableCell>
                    <TableCell className="text-xs max-w-[280px] truncate" title={r.src.product_name}>
                      {r.src.product_name}
                    </TableCell>
                    <TableCell className="text-xs">
                      {r.style_match === "none" ? (
                        <span className="inline-flex items-center rounded-full bg-destructive/15 text-destructive px-2 py-0.5 font-medium">
                          No match
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-full bg-warning/20 text-warning-foreground px-2 py-0.5 font-medium">
                          Partial
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <StylePicker idx={i} value={r.style_id} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      {/* === Section 2: MTO Orders === */}
      <div className="space-y-2">
        <h3 className="font-semibold text-sm">
          MTO Orders {mto.length > 0 && <span className="text-muted-foreground font-normal">· {mto.length} order(s) → Status 1 (Order Pasted)</span>}
        </h3>
        <div className="rounded-lg border max-h-[360px] overflow-y-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Final Order No</TableHead>
                <TableHead>Product</TableHead>
                <TableHead>Size</TableHead>
                <TableHead>Vendor</TableHead>
                <TableHead>POD</TableHead>
                <TableHead>SLA</TableHead>
                <TableHead>Flags</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {mto.map(({ r, i }) => (
                <TableRow key={i} className={r.flags.length ? "bg-warning/5" : ""}>
                  <TableCell className="font-mono text-xs">{r.order_no ?? "—"}</TableCell>
                  <TableCell className="text-xs">{r.src.product_name}</TableCell>
                  <TableCell className="text-xs">{r.src.size}</TableCell>
                  <TableCell className="text-xs">{r.vendor_name}</TableCell>
                  <TableCell className="text-xs">{POD_LABELS[r.pod]}</TableCell>
                  <TableCell className="text-xs">{r.sla_deadline_iso ?? "—"}</TableCell>
                  <TableCell className="text-xs">
                    {r.flags.length > 0 ? (
                      <span className="inline-flex items-center gap-1 text-warning-foreground">
                        <AlertTriangle className="h-3 w-3 text-warning" />
                        {r.flags.join(", ")}
                      </span>
                    ) : (
                      <CheckCircle2 className="h-4 w-4 text-success" />
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {mto.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="text-center text-xs text-muted-foreground py-6">
                    No MTO orders — all orders matched ready stock.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {skipped.length > 0 && (
        <p className="text-xs text-muted-foreground">
          {skipped.length} duplicate row(s) will be skipped.
        </p>
      )}
    </div>
  );
}
