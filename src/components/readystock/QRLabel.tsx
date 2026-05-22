import { qrUrl, type ReadyStockUnit } from "@/lib/readyStockHelpers";

/** Single 5cm x 3cm sticker label. */
export function QRStickerLabel({ unit }: { unit: ReadyStockUnit }) {
  return (
    <div
      className="qr-sticker"
      style={{
        width: "5cm",
        height: "3cm",
        border: "1px solid #000",
        padding: "2mm",
        display: "flex",
        gap: "2mm",
        boxSizing: "border-box",
        fontFamily: "Arial, sans-serif",
        background: "#fff",
        color: "#000",
        pageBreakInside: "avoid",
        breakInside: "avoid",
      }}
    >
      <img
        src={qrUrl(unit.unique_code, 200)}
        alt={unit.unique_code}
        style={{ width: "26mm", height: "26mm", objectFit: "contain" }}
      />
      <div style={{ flex: 1, fontSize: "8pt", lineHeight: 1.2, overflow: "hidden" }}>
        <div style={{ fontWeight: 700, fontSize: "7pt", wordBreak: "break-all" }}>
          {unit.unique_code}
        </div>
        <div style={{ marginTop: "1mm" }}>
          <strong>{unit.style_name ?? unit.sku ?? ""}</strong>
        </div>
        <div>
          Size: <strong>{unit.size}</strong>
        </div>
        <div>
          Type: <strong>{unit.stock_type === "semi_stitch" ? "SS" : "FS"}</strong>
        </div>
        <div style={{ textTransform: "capitalize" }}>{unit.condition}</div>
      </div>
    </div>
  );
}

/** Print one or many labels via a popup. */
export function printStickers(units: ReadyStockUnit[]) {
  if (units.length === 0) return;
  const win = window.open("", "_blank", "width=800,height=600");
  if (!win) return;
  const labelsHtml = units
    .map(
      (u) => `
    <div style="width:5cm;height:3cm;border:1px solid #000;padding:2mm;display:flex;gap:2mm;box-sizing:border-box;font-family:Arial,sans-serif;background:#fff;color:#000;page-break-inside:avoid;break-inside:avoid;margin:2mm;">
      <img src="${qrUrl(u.unique_code, 200)}" style="width:26mm;height:26mm;object-fit:contain;" />
      <div style="flex:1;font-size:8pt;line-height:1.2;overflow:hidden;">
        <div style="font-weight:700;font-size:7pt;word-break:break-all;">${u.unique_code}</div>
        <div style="margin-top:1mm;"><strong>${escapeHtml(u.style_name ?? u.sku ?? "")}</strong></div>
        <div>Size: <strong>${escapeHtml(u.size)}</strong></div>
        <div>Type: <strong>${u.stock_type === "semi_stitch" ? "SS" : "FS"}</strong></div>
        <div style="text-transform:capitalize;">${escapeHtml(u.condition)}</div>
      </div>
    </div>`,
    )
    .join("");
  win.document.write(`
    <html><head><title>QR Labels</title>
    <style>@page{margin:5mm;} body{margin:0;display:flex;flex-wrap:wrap;}</style>
    </head><body>${labelsHtml}
    <script>window.onload=()=>{setTimeout(()=>{window.print();},300);};</script>
    </body></html>
  `);
  win.document.close();
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}
