
-- Add min_stock alert threshold to ready_stock
ALTER TABLE public.ready_stock
  ADD COLUMN IF NOT EXISTS min_stock integer NOT NULL DEFAULT 3;

ALTER TABLE public.ready_stock
  ADD COLUMN IF NOT EXISTS condition text;

-- Allow Ready Stock Manager to read/write ready_stock too
DROP POLICY IF EXISTS "Ready stock manager access" ON public.ready_stock;
CREATE POLICY "Ready stock manager access"
  ON public.ready_stock
  FOR ALL
  TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'ready_stock_manager'::app_role) OR has_role(auth.uid(), 'production_manager'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'ready_stock_manager'::app_role) OR has_role(auth.uid(), 'production_manager'::app_role));

DROP POLICY IF EXISTS "Authenticated read ready_stock" ON public.ready_stock;
CREATE POLICY "Authenticated read ready_stock"
  ON public.ready_stock
  FOR SELECT
  TO authenticated
  USING (true);

-- ============= stock_movements =============
CREATE TABLE IF NOT EXISTS public.stock_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ready_stock_id uuid REFERENCES public.ready_stock(id) ON DELETE SET NULL,
  style_id uuid REFERENCES public.styles(id) ON DELETE SET NULL,
  size text,
  type text NOT NULL,             -- 'add' | 'deduct' | 'adjust' | 'return' | 'write_off' | 'transfer'
  stock_type text,                -- 'semi_stitched' | 'fully_stitched'
  qty_change integer NOT NULL,    -- signed
  reason text,
  notes text,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  source text,                    -- 'New Production' | 'Return - Sellable' | 'Transfer' | 'Order' | etc
  created_by uuid,
  actor_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated read stock movements"
  ON public.stock_movements FOR SELECT TO authenticated USING (true);

CREATE POLICY "Authenticated insert stock movements"
  ON public.stock_movements FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = created_by);

CREATE POLICY "Admins manage stock movements"
  ON public.stock_movements FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'ready_stock_manager'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'ready_stock_manager'::app_role));

CREATE INDEX IF NOT EXISTS idx_stock_movements_style ON public.stock_movements(style_id);
CREATE INDEX IF NOT EXISTS idx_stock_movements_created ON public.stock_movements(created_at DESC);

-- ============= returns_log =============
CREATE TABLE IF NOT EXISTS public.returns_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_no text,
  order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  style_id uuid REFERENCES public.styles(id) ON DELETE SET NULL,
  size text,
  return_reason text NOT NULL,    -- 'customer_return' | 'order_cancelled' | 'defective' | 'excess_stock'
  status text NOT NULL DEFAULT 'pending', -- 'pending' | 'sellable' | 'write_off'
  disposition_type text,          -- 'semi_stitched' | 'fully_stitched' (when sellable)
  write_off_reason text,
  notes text,
  logged_by uuid,
  logged_by_name text,
  inspected_by uuid,
  inspected_by_name text,
  inspected_at timestamptz,
  resulting_movement_id uuid REFERENCES public.stock_movements(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.returns_log ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated read returns log"
  ON public.returns_log FOR SELECT TO authenticated USING (true);

CREATE POLICY "Authenticated insert returns log"
  ON public.returns_log FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = logged_by);

CREATE POLICY "Stock manager updates returns"
  ON public.returns_log FOR UPDATE TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'ready_stock_manager'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'ready_stock_manager'::app_role));

CREATE POLICY "Admins manage returns"
  ON public.returns_log FOR ALL TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE INDEX IF NOT EXISTS idx_returns_log_status ON public.returns_log(status);
CREATE INDEX IF NOT EXISTS idx_returns_log_created ON public.returns_log(created_at DESC);
