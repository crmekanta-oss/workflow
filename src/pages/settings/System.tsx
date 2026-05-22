import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ComingSoon";
import { toast } from "sonner";
import { Loader2, Plus, X } from "lucide-react";

export default function System() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [countries, setCountries] = useState<string[]>([]);
  const [newCountry, setNewCountry] = useState("");
  const [slaDays, setSlaDays] = useState(1);
  const [stallHours, setStallHours] = useState(24);

  useEffect(() => {
    load();
  }, []);

  async function load() {
    setLoading(true);
    const { data } = await supabase.from("system_settings").select("*");
    const map = new Map<string, any>((data ?? []).map((r) => [r.key, r.value]));
    const ups = map.get("ups_countries");
    setCountries(Array.isArray(ups) ? ups : []);
    setSlaDays((map.get("sla_alert_days") as any)?.days ?? 1);
    setStallHours((map.get("step_stall_hours") as any)?.hours ?? 24);
    setLoading(false);
  }

  async function upsert(key: string, value: any) {
    const { data: existing } = await supabase
      .from("system_settings")
      .select("id")
      .eq("key", key)
      .maybeSingle();
    if (existing) {
      return supabase.from("system_settings").update({ value }).eq("id", existing.id);
    }
    return supabase.from("system_settings").insert([{ key, value }]);
  }

  async function saveAll() {
    setSaving(true);
    const r1 = await upsert("ups_countries", countries);
    const r2 = await upsert("sla_alert_days", { days: slaDays });
    const r3 = await upsert("step_stall_hours", { hours: stallHours });
    setSaving(false);
    if (r1.error || r2.error || r3.error) {
      toast.error("Could not save settings");
      return;
    }
    toast.success("Settings saved");
  }

  function addCountry() {
    const v = newCountry.trim();
    if (!v) return;
    if (countries.includes(v)) {
      toast.error("Already in list");
      return;
    }
    setCountries([...countries, v]);
    setNewCountry("");
  }

  if (loading) {
    return (
      <div className="flex justify-center py-10">
        <Loader2 className="animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6 max-w-3xl mx-auto space-y-6">
      <PageHeader
        title="System Settings"
        description="Shipping rules and SLA alerts"
        action={
          <Button onClick={saveAll} disabled={saving}>
            {saving && <Loader2 className="animate-spin h-4 w-4" />}
            Save changes
          </Button>
        }
      />

      {/* UPS Countries */}
      <Card className="p-5">
        <h3 className="font-semibold mb-1">UPS Countries</h3>
        <p className="text-sm text-muted-foreground mb-4">
          International orders to these countries ship via INTL - UPS. All other
          international destinations default to INTL - Aramex.
        </p>
        <div className="flex gap-2 mb-3">
          <Input
            value={newCountry}
            onChange={(e) => setNewCountry(e.target.value)}
            placeholder="Add country name"
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addCountry())}
          />
          <Button onClick={addCountry} variant="outline">
            <Plus className="h-4 w-4" /> Add
          </Button>
        </div>
        <div className="flex flex-wrap gap-2">
          {countries.map((c) => (
            <span
              key={c}
              className="status-pill bg-muted text-foreground gap-1.5 pr-1"
            >
              {c}
              <button
                onClick={() => setCountries(countries.filter((x) => x !== c))}
                className="rounded-full hover:bg-background/60 p-0.5"
                aria-label={`Remove ${c}`}
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          {countries.length === 0 && (
            <p className="text-sm text-muted-foreground">No UPS countries.</p>
          )}
        </div>
      </Card>

      {/* POD Rules — read only */}
      <Card className="p-5">
        <h3 className="font-semibold mb-1">POD Rules</h3>
        <p className="text-sm text-muted-foreground mb-4">
          Carrier auto-routing — read-only.
        </p>
        <div className="divide-y border rounded-md text-sm">
          <Row label="TN" value="Tamil Nadu, Pondicherry" />
          <Row label="IND" value="All other Indian states" />
          <Row label="INTL - Aramex" value="International (non-UPS countries)" />
          <Row label="INTL - UPS" value="Countries in UPS list above" />
        </div>
      </Card>

      {/* SLA Thresholds */}
      <Card className="p-5">
        <h3 className="font-semibold mb-1">SLA Alert Thresholds</h3>
        <p className="text-sm text-muted-foreground mb-4">
          When the system raises warnings.
        </p>
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label>Alert when X days from SLA breach</Label>
            <Input
              type="number"
              min={0}
              max={30}
              value={slaDays}
              onChange={(e) => setSlaDays(parseInt(e.target.value || "0"))}
            />
          </div>
          <div className="space-y-2">
            <Label>Alert when step stalled for Y hours</Label>
            <Input
              type="number"
              min={1}
              max={240}
              value={stallHours}
              onChange={(e) => setStallHours(parseInt(e.target.value || "0"))}
            />
          </div>
        </div>
      </Card>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between p-3">
      <span className="font-mono text-xs px-2 py-0.5 rounded bg-muted">{label}</span>
      <span className="text-foreground">{value}</span>
    </div>
  );
}
