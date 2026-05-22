import { supabase } from "@/integrations/supabase/client";

export interface SubCategory {
  id: string;
  name: string;
  description: string | null;
  qc_checklist: string[];
  tailor_price: number;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export function normalizeSubCategory(row: any): SubCategory {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? null,
    qc_checklist: Array.isArray(row.qc_checklist)
      ? row.qc_checklist.filter((x: unknown): x is string => typeof x === "string")
      : [],
    tailor_price: Number(row.tailor_price ?? 0),
    active: Boolean(row.active),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export async function fetchSubCategories(): Promise<SubCategory[]> {
  const { data, error } = await supabase
    .from("sub_categories" as any)
    .select("*")
    .order("name");
  if (error) throw error;
  return ((data ?? []) as any[]).map(normalizeSubCategory);
}

export async function fetchStyleSubCategoryIds(styleId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from("style_sub_categories" as any)
    .select("sub_category_id")
    .eq("style_id", styleId);
  if (error) throw error;
  return ((data ?? []) as any[]).map((r) => r.sub_category_id as string);
}

export async function replaceStyleSubCategories(
  styleId: string,
  subCategoryIds: string[]
): Promise<void> {
  await supabase.from("style_sub_categories" as any).delete().eq("style_id", styleId);
  if (subCategoryIds.length === 0) return;
  const rows = subCategoryIds.map((id) => ({ style_id: styleId, sub_category_id: id }));
  const { error } = await supabase.from("style_sub_categories" as any).insert(rows);
  if (error) throw error;
}
