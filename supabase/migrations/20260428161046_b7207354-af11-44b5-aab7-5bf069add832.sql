-- 1. Add SKU column to styles
ALTER TABLE public.styles ADD COLUMN IF NOT EXISTS sku text;
CREATE UNIQUE INDEX IF NOT EXISTS styles_sku_unique
  ON public.styles (lower(sku))
  WHERE sku IS NOT NULL AND sku <> '';

-- 2. product_name_mappings table
CREATE TABLE IF NOT EXISTS public.product_name_mappings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  raw_product_name text NOT NULL,
  style_id uuid NOT NULL REFERENCES public.styles(id) ON DELETE CASCADE,
  mapped_by text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS product_name_mappings_raw_unique
  ON public.product_name_mappings (lower(raw_product_name));

ALTER TABLE public.product_name_mappings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated read product mappings"
  ON public.product_name_mappings FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Admins manage product mappings"
  ON public.product_name_mappings FOR ALL
  TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role) OR is_super_admin(auth.uid()))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role) OR is_super_admin(auth.uid()));

CREATE TRIGGER product_name_mappings_set_updated_at
  BEFORE UPDATE ON public.product_name_mappings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();