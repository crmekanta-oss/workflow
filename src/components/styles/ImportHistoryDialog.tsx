import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Loader2, Download } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toCSV, downloadCSV } from "@/lib/csv";

interface Row {
  id: string;
  created_at: string;
  uploaded_by_name: string | null;
  styles_imported: number;
  bom_rows_imported: number;
  errors_count: number;
  report: any;
}

export default function ImportHistoryDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    supabase
      .from("style_imports")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(5)
      .then(({ data }) => {
        setRows((data ?? []) as Row[]);
        setLoading(false);
      });
  }, [open]);

  function downloadReport(r: Row) {
    const list = Array.isArray(r.report) ? r.report : [];
    const out: (string | number)[][] = [["File", "Row", "Name", "Reasons"]];
    list.forEach((e: any) =>
      out.push([
        e.file ?? "",
        e.row ?? "",
        e.name ?? "",
        Array.isArray(e.reasons) ? e.reasons.join("; ") : String(e.reasons ?? ""),
      ])
    );
    downloadCSV(`Style_Import_${r.id.slice(0, 8)}.csv`, toCSV(out));
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Import History (last 5)</DialogTitle>
        </DialogHeader>
        {loading ? (
          <div className="flex justify-center py-6">
            <Loader2 className="animate-spin text-muted-foreground" />
          </div>
        ) : rows.length === 0 ? (
          <div className="text-sm text-muted-foreground py-6 text-center">
            No imports yet.
          </div>
        ) : (
          <div className="border rounded-md overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-muted">
                <tr>
                  <th className="text-left px-3 py-2">Date</th>
                  <th className="text-left px-3 py-2">Uploaded By</th>
                  <th className="text-right px-3 py-2">Styles</th>
                  <th className="text-right px-3 py-2">BOM</th>
                  <th className="text-right px-3 py-2">Errors</th>
                  <th className="px-3 py-2"></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t">
                    <td className="px-3 py-2">
                      {new Date(r.created_at).toLocaleString()}
                    </td>
                    <td className="px-3 py-2">{r.uploaded_by_name ?? "—"}</td>
                    <td className="px-3 py-2 text-right">{r.styles_imported}</td>
                    <td className="px-3 py-2 text-right">{r.bom_rows_imported}</td>
                    <td
                      className={`px-3 py-2 text-right ${
                        r.errors_count > 0 ? "text-destructive" : ""
                      }`}
                    >
                      {r.errors_count}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {r.errors_count > 0 && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => downloadReport(r)}
                        >
                          <Download className="h-4 w-4" />
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
