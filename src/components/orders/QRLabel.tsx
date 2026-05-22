import { QRCodeSVG } from "qrcode.react";
import { AlertTriangle } from "lucide-react";
import QRCode from "qrcode";

export interface LabelOrder {
  order_no: string;
  product_name: string;
  size: string | null;
  customisation: string | null;
}

export function qrUrlFor(orderNo: string): string {
  return `${window.location.origin}/scan/${encodeURIComponent(orderNo)}`;
}

export function QRLabel({ order, size = 140 }: { order: LabelOrder; size?: number }) {
  return (
    <div
      className="border border-foreground/40 rounded-md p-3 flex flex-col items-center text-center bg-white"
      style={{ pageBreakInside: "avoid" }}
    >
      <div className="text-[10px] tracking-[0.2em] font-semibold text-foreground/80 mb-1">
        EKANTA STUDIO
      </div>
      <QRCodeSVG value={qrUrlFor(order.order_no)} size={size} level="M" includeMargin={false} />
      <div className="font-mono font-bold mt-2 text-base">{order.order_no}</div>
      <div className="text-xs text-foreground/80 mt-0.5 leading-tight line-clamp-2">
        {order.product_name}
      </div>
      <div className="text-xs text-foreground/70 mt-0.5">Size: {order.size ?? "—"}</div>
      {order.customisation && (
        <div className="mt-1 text-warning-foreground inline-flex items-center">
          <AlertTriangle className="h-4 w-4" />
        </div>
      )}
    </div>
  );
}

/** Open a print window with N labels in 2-column A4 layout. */
export async function printLabels(orders: LabelOrder[]) {
  if (orders.length === 0) return;

  // Pre-generate QR SVG strings for each order
  const svgs = await Promise.all(
    orders.map((o) =>
      QRCode.toString(qrUrlFor(o.order_no), {
        type: "svg",
        margin: 0,
        width: 140,
        errorCorrectionLevel: "M",
      }),
    ),
  );

  const w = window.open("", "_blank", "width=800,height=900");
  if (!w) return;

  const html = `<!doctype html><html><head><meta charset="utf-8" />
<title>QR Labels — Workchart</title>
<style>
  @page { size: A4; margin: 10mm; }
  body { font-family: ui-sans-serif, system-ui, sans-serif; margin: 0; color: #111; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6mm; }
  .label {
    border: 1px solid #444; border-radius: 6px; padding: 8px;
    text-align: center; page-break-inside: avoid;
    height: 95mm; display: flex; flex-direction: column; align-items: center; justify-content: center;
  }
  .brand { font-size: 9px; letter-spacing: 0.2em; font-weight: 700; margin-bottom: 6px; }
  .ord { font-family: ui-monospace, SFMono-Regular, monospace; font-weight: 700; font-size: 14px; margin-top: 8px; }
  .prod { font-size: 11px; margin-top: 2px; max-width: 70mm; }
  .size { font-size: 11px; color: #444; margin-top: 2px; }
  .warn { color: #b45309; margin-top: 4px; font-size: 14px; }
  svg { display: block; width: 140px; height: 140px; }
</style></head><body><div class="grid">
${orders
  .map(
    (o, i) => `
  <div class="label">
    <div class="brand">EKANTA STUDIO</div>
    ${svgs[i]}
    <div class="ord">${escapeHtml(o.order_no)}</div>
    <div class="prod">${escapeHtml(o.product_name ?? "")}</div>
    <div class="size">Size: ${escapeHtml(o.size ?? "—")}</div>
    ${o.customisation ? `<div class="warn">⚠</div>` : ""}
  </div>`,
  )
  .join("")}
</div>
<script>window.onload=()=>{setTimeout(()=>{window.print();},250);};<\/script>
</body></html>`;
  w.document.open();
  w.document.write(html);
  w.document.close();
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );
}
