CREATE TABLE public.style_imports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  uploaded_by uuid,
  uploaded_by_name text,
  styles_imported integer NOT NULL DEFAULT 0,
  bom_rows_imported integer NOT NULL DEFAULT 0,
  errors_count integer NOT NULL DEFAULT 0,
  report jsonb NOT NULL DEFAULT '[]'::jsonb
);

ALTER TABLE public.style_imports ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated read style imports"
  ON public.style_imports FOR SELECT TO authenticated USING (true);

CREATE POLICY "Authenticated insert style imports"
  ON public.style_imports FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = uploaded_by);

CREATE POLICY "Admins manage style imports"
  ON public.style_imports FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));