import { supabase } from "@/integrations/supabase/client";

export interface Carrier {
  id: string;
  name: string;
  default_pod: string | null;
  tracking_url_template: string | null;
  active: boolean;
  sort_order: number;
}

export async function loadActiveCarriers(): Promise<Carrier[]> {
  const { data, error } = await supabase
    .from("shipping_carriers")
    .select("*")
    .eq("active", true)
    .order("sort_order")
    .order("name");
  if (error) {
    console.error("loadActiveCarriers", error);
    return [];
  }
  return (data ?? []) as Carrier[];
}

/** Return the tracking URL filled with the tracking number, or null if no template. */
export function buildTrackingUrl(
  template: string | null | undefined,
  trackingNo: string | null | undefined
): string | null {
  if (!template || !trackingNo) return null;
  return template.replace(/\{tracking_no\}/g, encodeURIComponent(trackingNo));
}

/** Look up a carrier object by name from a list. */
export function findCarrierByName(carriers: Carrier[], name: string | null): Carrier | null {
  if (!name) return null;
  return carriers.find((c) => c.name.toLowerCase() === name.toLowerCase()) ?? null;
}

/** Default carrier for a POD value (first match by sort order). */
export function defaultCarrierForPod(carriers: Carrier[], pod: string | null): Carrier | null {
  if (!pod) return null;
  return carriers.find((c) => c.default_pod === pod) ?? null;
}
