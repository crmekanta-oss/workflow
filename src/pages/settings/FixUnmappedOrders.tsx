import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/ComingSoon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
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
import { toast } from "sonner";
import { Loader2, Save, ChevronsUpDown, Check } from "lucide-react";
import { cn } from "@/lib/utils";

type Order = {
  id: string;
  order_no: string | null;
  product_name: string | null;
  size: string | null;
  customer_name: string | null;
  vendor_id: string | null;
};

type Style = { id: string; name: string; sku: string | null };

const PAGE_SIZE = 50;

function StylePicker({
  styles,
  value,
  onChange,
}: {
  styles: Style[];
  value: string;
  onChange: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = styles.find((s) => s.id === value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          className="md:w-72 justify-between font-normal"
        >
          <span className="truncate">
            {selected ? `${selected.name}${selected.sku ? ` (${selected.sku})` : ""}` : "Select style"}
          </span>
          <ChevronsUpDown className="h-4 w-4 opacity-50 ml-2 shrink-0" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[320px] p-0" align="end">
        <Command>
          <CommandInput placeholder="Search style or SKU…" />
          <CommandList>
            <CommandEmpty>No styles found.</CommandEmpty>
            <CommandGroup>
              {styles.map((s) => (
                <CommandItem
                  key={s.id}
                  value={`${s.name} ${s.sku ?? ""}`}
                  onSelect={() => {
                    onChange(s.id);
                    setOpen(false);
                  }}
                >
                  <Check
                    className={cn(
                      "h-4 w-4 mr-2",
                      value === s.id ? "opacity-100" : "opacity-0",
                    )}
                  />
                  <span className="truncate">
                    {s.name}
                    {s.sku ? <span className="text-muted-foreground"> · {s.sku}</span> : null}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

export default function FixUnmappedOrders() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [styles, setStyles] = useState<Style[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [confirmRemember, setConfirmRemember] = useState<{
    order: Order;
    style: Style;
  } | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const [ordersRes, stylesRes] = await Promise.all([
        supabase
          .from("orders")
          .select("id, order_no, product_name, size, customer_name, vendor_id")
          .is("style_id", null)
          .order("created_at", { ascending: false })
          .limit(1000),
        supabase.from("styles").select("id, name, sku").eq("active", true).order("name"),
      ]);
      if (ordersRes.error) throw ordersRes.error;
      if (stylesRes.error) throw stylesRes.error;
      setOrders((ordersRes.data as Order[]) || []);
      setStyles((stylesRes.data as Style[]) || []);
    } catch (e: any) {
      toast.error(e.message ?? "Failed to load");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return orders;
    return orders.filter(
      (o) =>
        o.product_name?.toLowerCase().includes(q) ||
        o.order_no?.toLowerCase().includes(q) ||
        o.customer_name?.toLowerCase().includes(q),
    );
  }, [orders, search]);

  const paged = useMemo(
    () => filtered.slice(0, page * PAGE_SIZE),
    [filtered, page],
  );

  useEffect(() => {
    setPage(1);
  }, [search]);

  const assign = async (order: Order, rememberMapping: boolean) => {
    const styleId = picks[order.id];
    if (!styleId) return;
    setSavingId(order.id);
    const { error } = await supabase
      .from("orders")
      .update({ style_id: styleId })
      .eq("id", order.id);
    if (error) {
      toast.error(error.message);
      setSavingId(null);
      return;
    }
    if (rememberMapping && order.product_name) {
      const { data: u } = await supabase.auth.getUser();
      await supabase.from("product_name_mappings").upsert(
        {
          raw_product_name: order.product_name,
          style_id: styleId,
          mapped_by: u.user?.email ?? "admin",
          created_by: u.user?.id ?? null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "raw_product_name" },
      );
    }
    toast.success(`Order ${order.order_no ?? ""} mapped`);
    setOrders((prev) => prev.filter((o) => o.id !== order.id));
    setSavingId(null);
    setConfirmRemember(null);
  };

  const handleSave = (order: Order) => {
    const styleId = picks[order.id];
    if (!styleId) {
      toast.error("Select a style first");
      return;
    }
    const style = styles.find((s) => s.id === styleId);
    if (!style || !order.product_name) {
      assign(order, false);
      return;
    }
    setConfirmRemember({ order, style });
  };

  return (
    <div className="p-4 md:p-6 max-w-6xl mx-auto">
      <PageHeader
        title="Fix Unmapped Orders"
        description="Orders imported without a matched style. Assign each to its correct style."
      />

      <div className="flex gap-2 mb-4">
        <Input
          placeholder="Search by product, order no, or customer…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-md"
        />
        <div className="ml-auto text-sm text-muted-foreground self-center">
          {filtered.length} unmapped
        </div>
      </div>

      {loading ? (
        <div className="text-sm text-muted-foreground py-8 text-center">Loading…</div>
      ) : filtered.length === 0 ? (
        <Card className="p-8 text-center text-muted-foreground">
          🎉 All orders are mapped.
        </Card>
      ) : (
        <>
          <div className="space-y-2">
            {paged.map((o) => (
              <Card key={o.id} className="p-3 flex flex-col md:flex-row md:items-center gap-3">
                <div className="flex-1 min-w-0">
                  <div className="text-xs text-muted-foreground">
                    {o.order_no ?? "—"} · {o.customer_name ?? "—"} · Size {o.size ?? "—"}
                  </div>
                  <div className="font-mono text-sm truncate">{o.product_name ?? "—"}</div>
                </div>
                <StylePicker
                  styles={styles}
                  value={picks[o.id] ?? ""}
                  onChange={(id) => setPicks((p) => ({ ...p, [o.id]: id }))}
                />
                <Button
                  onClick={() => handleSave(o)}
                  disabled={!picks[o.id] || savingId === o.id}
                  size="sm"
                >
                  {savingId === o.id ? (
                    <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4 mr-1" />
                  )}
                  Save
                </Button>
              </Card>
            ))}
          </div>
          {paged.length < filtered.length && (
            <div className="text-center mt-4">
              <Button variant="outline" onClick={() => setPage((p) => p + 1)}>
                Load more ({filtered.length - paged.length} remaining)
              </Button>
            </div>
          )}
        </>
      )}

      <AlertDialog
        open={!!confirmRemember}
        onOpenChange={(o) => !o && setConfirmRemember(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remember this mapping?</AlertDialogTitle>
            <AlertDialogDescription>
              Should future imports of <b>"{confirmRemember?.order.product_name}"</b> auto-map to{" "}
              <b>{confirmRemember?.style.name}</b>?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              onClick={() => confirmRemember && assign(confirmRemember.order, false)}
            >
              Just this order
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={() => confirmRemember && assign(confirmRemember.order, true)}
            >
              Yes, remember it
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
