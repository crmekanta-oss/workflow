import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/ComingSoon";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Plus, Printer, Search, ScanLine, AlertTriangle, Ban, History, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { AddReadyStockUnitsDialog } from "@/components/readystock/AddReadyStockUnitsDialog";
import { WriteOffDialog, InspectDialog } from "@/components/readystock/UnitActionsDialogs";
import { printStickers } from "@/components/readystock/QRLabel";
import {
  STATUS_LABEL,
  STATUS_TONE,
  TYPE_SHORT,
  type ReadyStockUnit,
  type StockUnitStatus,
} from "@/lib/readyStockHelpers";

type LogRow = {
  id: string;
  unique_code: string;
  action: string;
  order_number: string | null;
  performed_by: string | null;
  performed_at: string;
  notes: string | null;
};

export default function ReadyStock() {
  const navigate = useNavigate();
  const [units, setUnits] = useState<ReadyStockUnit[]>([]);
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [addOpen, setAddOpen] = useState(false);
  const [writeOff, setWriteOff] = useState<ReadyStockUnit | null>(null);
  const [inspect, setInspect] = useState<ReadyStockUnit | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [scanInput, setScanInput] = useState("");

  // Filters
  const [search, setSearch] = useState("");
  const [fStyle, setFStyle] = useState<string>("all");
  const [fSize, setFSize] = useState<string>("all");
  const [fType, setFType] = useState<string>("all");
  const [fStatus, setFStatus] = useState<string>("all");
  const [fCondition, setFCondition] = useState<string>("all");

  async function load() {
    setLoading(true);
    const [u, l] = await Promise.all([
      supabase.from("ready_stock_inventory").select("*").order("added_at", { ascending: false }),
      supabase.from("ready_stock_log").select("*").order("performed_at", { ascending: false }).limit(500),
    ]);
    setUnits((u.data as ReadyStockUnit[]) ?? []);
    setLogs((l.data as LogRow[]) ?? []);
    setLoading(false);
  }
  useEffect(() => {
    load();
  }, []);

  const styleOptions = useMemo(
    () => Array.from(new Set(units.map((u) => u.style_name).filter(Boolean))).sort() as string[],
    [units],
  );
  const sizeOptions = useMemo(
    () => Array.from(new Set(units.map((u) => u.size))).sort(),
    [units],
  );

  const filtered = useMemo(() => {
    return units.filter((u) => {
      if (fStyle !== "all" && u.style_name !== fStyle) return false;
      if (fSize !== "all" && u.size !== fSize) return false;
      if (fType !== "all" && u.stock_type !== fType) return false;
      if (fStatus !== "all" && u.status !== fStatus) return false;
      if (fCondition !== "all" && u.condition !== fCondition) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (
          !u.unique_code.toLowerCase().includes(q) &&
          !(u.style_name ?? "").toLowerCase().includes(q) &&
          !(u.order_number ?? "").toLowerCase().includes(q)
        )
          return false;
      }
      return true;
    });
  }, [units, fStyle, fSize, fType, fStatus, fCondition, search]);

  const writeOffs = useMemo(() => units.filter((u) => u.status === "written_off"), [units]);
  const pendingInspect = useMemo(() => units.filter((u) => u.status === "pending_inspection"), [units]);

  // KPIs
  const kpi = useMemo(() => {
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);
    const ms = monthStart.toISOString();
    return {
      totalAvailable: units.filter((u) => u.status === "available").length,
      ssAvailable: units.filter((u) => u.status === "available" && u.stock_type === "semi_stitch").length,
      fsAvailable: units.filter((u) => u.status === "available" && u.stock_type === "full_stitch").length,
      pendingInspection: pendingInspect.length,
      usedThisMonth: units.filter((u) => u.status === "used" && u.used_at && u.used_at >= ms).length,
      writtenOffThisMonth: writeOffs.filter((u) => u.added_at >= ms).length,
    };
  }, [units, pendingInspect, writeOffs]);

  function toggle(id: string) {
    setSelected((s) => {
      const n = new Set(s);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  }

  function handleScan(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    const code = scanInput.trim();
    if (!code) return;
    const found = units.find((u) => u.unique_code === code);
    setScanInput("");
    if (!found) {
      toast.error(`No unit with code ${code}`);
      return;
    }
    navigate(`/ready-stock/unit/${encodeURIComponent(found.unique_code)}`);
  }

  function printSelected() {
    const list = units.filter((u) => selected.has(u.id));
    if (!list.length) {
      toast.info("Select at least one unit");
      return;
    }
    printStickers(list);
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Ready Stock" description="QR-coded per-unit inventory" />

      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <Kpi label="Total Available" value={kpi.totalAvailable} tone="emerald" />
        <Kpi label="Semi-Stitch" value={kpi.ssAvailable} />
        <Kpi label="Full-Stitch" value={kpi.fsAvailable} />
        <Kpi label="Pending Inspection" value={kpi.pendingInspection} tone="blue" />
        <Kpi label="Used This Month" value={kpi.usedThisMonth} />
        <Kpi label="Written Off (Mo.)" value={kpi.writtenOffThisMonth} tone="red" />
      </div>

      {/* Scan bar */}
      <Card className="p-3 flex flex-wrap gap-2 items-center">
        <ScanLine className="h-4 w-4 text-muted-foreground" />
        <Input
          className="max-w-xs"
          placeholder="Scan or type unique code (Enter)"
          value={scanInput}
          onChange={(e) => setScanInput(e.target.value)}
          onKeyDown={handleScan}
        />
        <div className="ml-auto flex gap-2">
          <Button variant="outline" onClick={printSelected} disabled={!selected.size}>
            <Printer className="h-4 w-4 mr-1" /> Print Selected ({selected.size})
          </Button>
          <Button onClick={() => setAddOpen(true)}>
            <Plus className="h-4 w-4 mr-1" /> Add Stock
          </Button>
        </div>
      </Card>

      <Tabs defaultValue="inventory">
        <TabsList>
          <TabsTrigger value="inventory">Inventory</TabsTrigger>
          <TabsTrigger value="inspect">
            Pending Inspection {pendingInspect.length > 0 && <Badge className="ml-2">{pendingInspect.length}</Badge>}
          </TabsTrigger>
          <TabsTrigger value="writeoff">Write-Off Log</TabsTrigger>
          <TabsTrigger value="log">Stock Log</TabsTrigger>
        </TabsList>

        <TabsContent value="inventory" className="space-y-3">
          {/* Filters */}
          <Card className="p-3 flex flex-wrap gap-2">
            <div className="relative">
              <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                className="pl-8 w-56"
                placeholder="Search code / style / order"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <Filter value={fStyle} onChange={setFStyle} options={["all", ...styleOptions]} label="Style" />
            <Filter value={fSize} onChange={setFSize} options={["all", ...sizeOptions]} label="Size" />
            <Filter
              value={fType}
              onChange={setFType}
              options={["all", "semi_stitch", "full_stitch"]}
              label="Type"
              labelMap={{ all: "All", semi_stitch: "Semi-Stitch", full_stitch: "Full-Stitch" }}
            />
            <Filter
              value={fStatus}
              onChange={setFStatus}
              options={["all", "available", "reserved", "used", "pending_inspection", "written_off"]}
              label="Status"
              labelMap={{ all: "All", ...STATUS_LABEL }}
            />
            <Filter
              value={fCondition}
              onChange={setFCondition}
              options={["all", "new", "return", "exchange"]}
              label="Condition"
              labelMap={{ all: "All", new: "New", return: "Return", exchange: "Exchange" }}
            />
          </Card>

          <Card className="p-0">
            {loading ? (
              <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-8"></TableHead>
                    <TableHead>Unique Code</TableHead>
                    <TableHead>Style</TableHead>
                    <TableHead>Size</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Condition</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Source</TableHead>
                    <TableHead>Added</TableHead>
                    <TableHead>Order</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={11} className="text-center py-10 text-muted-foreground">No units</TableCell>
                    </TableRow>
                  )}
                  {filtered.map((u) => (
                    <TableRow key={u.id}>
                      <TableCell>
                        <input type="checkbox" checked={selected.has(u.id)} onChange={() => toggle(u.id)} />
                      </TableCell>
                      <TableCell>
                        <button
                          className="font-mono text-xs underline-offset-2 hover:underline"
                          onClick={() => navigate(`/ready-stock/unit/${encodeURIComponent(u.unique_code)}`)}
                        >
                          {u.unique_code}
                        </button>
                      </TableCell>
                      <TableCell>{u.style_name ?? "—"}</TableCell>
                      <TableCell>{u.size}</TableCell>
                      <TableCell>{TYPE_SHORT[u.stock_type]}</TableCell>
                      <TableCell className="capitalize">{u.condition.replace("_", " ")}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className={STATUS_TONE[u.status]}>{STATUS_LABEL[u.status]}</Badge>
                      </TableCell>
                      <TableCell>{u.source ?? "—"}</TableCell>
                      <TableCell>{new Date(u.added_at).toLocaleDateString()}</TableCell>
                      <TableCell>{u.order_number ?? "—"}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button size="sm" variant="ghost" onClick={() => printStickers([u])}>
                            <Printer className="h-3.5 w-3.5" />
                          </Button>
                          {u.status === "pending_inspection" && (
                            <Button size="sm" variant="outline" onClick={() => setInspect(u)}>
                              Inspect
                            </Button>
                          )}
                          {(u.status === "available" || u.status === "reserved") && (
                            <Button size="sm" variant="ghost" onClick={() => setWriteOff(u)}>
                              <Ban className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>
        </TabsContent>

        <TabsContent value="inspect">
          <Card className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Code</TableHead><TableHead>Style</TableHead>
                  <TableHead>Size/Type</TableHead><TableHead>Source</TableHead>
                  <TableHead>Added</TableHead><TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pendingInspect.length === 0 && (
                  <TableRow><TableCell colSpan={6} className="text-center py-10 text-muted-foreground">Nothing pending</TableCell></TableRow>
                )}
                {pendingInspect.map((u) => (
                  <TableRow key={u.id}>
                    <TableCell className="font-mono text-xs">{u.unique_code}</TableCell>
                    <TableCell>{u.style_name}</TableCell>
                    <TableCell>{u.size} / {TYPE_SHORT[u.stock_type]}</TableCell>
                    <TableCell>{u.source}</TableCell>
                    <TableCell>{new Date(u.added_at).toLocaleDateString()}</TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" onClick={() => setInspect(u)}>Inspect</Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>

        <TabsContent value="writeoff">
          <Card className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Code</TableHead><TableHead>Style</TableHead>
                  <TableHead>Size/Type</TableHead><TableHead>Reason</TableHead>
                  <TableHead>Date</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {writeOffs.length === 0 && (
                  <TableRow><TableCell colSpan={5} className="text-center py-10 text-muted-foreground">No write-offs</TableCell></TableRow>
                )}
                {writeOffs.map((u) => (
                  <TableRow key={u.id}>
                    <TableCell className="font-mono text-xs">{u.unique_code}</TableCell>
                    <TableCell>{u.style_name}</TableCell>
                    <TableCell>{u.size} / {TYPE_SHORT[u.stock_type]}</TableCell>
                    <TableCell className="max-w-xs truncate">{u.written_off_reason ?? "—"}</TableCell>
                    <TableCell>{new Date(u.added_at).toLocaleDateString()}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>

        <TabsContent value="log">
          <Card className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead><TableHead>Code</TableHead>
                  <TableHead>Action</TableHead><TableHead>Order</TableHead>
                  <TableHead>By</TableHead><TableHead>Notes</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {logs.length === 0 && (
                  <TableRow><TableCell colSpan={6} className="text-center py-10 text-muted-foreground">No activity</TableCell></TableRow>
                )}
                {logs.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell className="text-xs whitespace-nowrap">{new Date(l.performed_at).toLocaleString()}</TableCell>
                    <TableCell className="font-mono text-xs">{l.unique_code}</TableCell>
                    <TableCell className="capitalize">{l.action.replace(/_/g, " ")}</TableCell>
                    <TableCell>{l.order_number ?? "—"}</TableCell>
                    <TableCell className="text-xs">{l.performed_by ?? "—"}</TableCell>
                    <TableCell className="text-xs">{l.notes ?? "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </TabsContent>
      </Tabs>

      <AddReadyStockUnitsDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        onCreated={(created) => {
          load();
          setSelected(new Set(created.map((c) => c.id)));
          // auto-print prompt
          if (created.length > 0 && confirm(`Print ${created.length} QR label${created.length > 1 ? "s" : ""} now?`)) {
            printStickers(created);
          }
        }}
      />
      <WriteOffDialog open={!!writeOff} onOpenChange={(v) => !v && setWriteOff(null)} unit={writeOff} onDone={load} />
      <InspectDialog open={!!inspect} onOpenChange={(v) => !v && setInspect(null)} unit={inspect} onDone={load} />
    </div>
  );
}

function Kpi({ label, value, tone }: { label: string; value: number; tone?: "emerald" | "blue" | "red" }) {
  const cls =
    tone === "emerald"
      ? "text-emerald-700"
      : tone === "blue"
      ? "text-blue-700"
      : tone === "red"
      ? "text-red-700"
      : "text-foreground";
  return (
    <Card className="p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-2xl font-bold ${cls}`}>{value}</div>
    </Card>
  );
}

function Filter({
  value,
  onChange,
  options,
  label,
  labelMap,
}: {
  value: string;
  onChange: (v: string) => void;
  options: string[];
  label: string;
  labelMap?: Record<string, string>;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="w-40"><SelectValue placeholder={label} /></SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o} value={o}>{labelMap?.[o] ?? (o === "all" ? `All ${label}` : o)}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
