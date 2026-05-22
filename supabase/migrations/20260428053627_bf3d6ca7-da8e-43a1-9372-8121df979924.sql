-- 1. Sub-categories master
CREATE TABLE public.sub_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  description text,
  qc_checklist jsonb NOT NULL DEFAULT '[]'::jsonb,
  tailor_price numeric NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.sub_categories ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated read sub_categories"
ON public.sub_categories FOR SELECT TO authenticated USING (true);

CREATE POLICY "Admins manage sub_categories"
ON public.sub_categories FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE TRIGGER sub_categories_set_updated_at
BEFORE UPDATE ON public.sub_categories
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. Style ↔ Sub-category link (each style can support multiple variants)
CREATE TABLE public.style_sub_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  style_id uuid NOT NULL,
  sub_category_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (style_id, sub_category_id)
);

CREATE INDEX idx_style_sub_categories_style ON public.style_sub_categories(style_id);
CREATE INDEX idx_style_sub_categories_subcat ON public.style_sub_categories(sub_category_id);

ALTER TABLE public.style_sub_categories ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated read style_sub_categories"
ON public.style_sub_categories FOR SELECT TO authenticated USING (true);

CREATE POLICY "Admins manage style_sub_categories"
ON public.style_sub_categories FOR ALL TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- 3. Orders: chosen sub-category + snapshot tailor price
ALTER TABLE public.orders
  ADD COLUMN sub_category_id uuid,
  ADD COLUMN tailor_price numeric;

CREATE INDEX idx_orders_sub_category ON public.orders(sub_category_id);