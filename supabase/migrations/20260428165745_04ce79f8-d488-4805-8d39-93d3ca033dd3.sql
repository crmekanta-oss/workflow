-- Per-unit ready stock inventory
CREATE TABLE public.ready_stock_inventory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  unique_code text NOT NULL UNIQUE,
  style_id uuid,
  style_name text,
  sku text,
  size text NOT NULL,
  stock_type text NOT NULL CHECK (stock_type IN ('semi_stitch','full_stitch')),
  series int NOT NULL,
  condition text NOT NULL DEFAULT 'new',
  status text NOT NULL DEFAULT 'available' CHECK (status IN ('available','reserved','used','pending_inspection','written_off')),
  source text,
  order_id uuid,
  order_number text,
  notes text,
  added_by text,
  added_at timestamptz NOT NULL DEFAULT now(),
  reserved_at timestamptz,
  used_at timestamptz,
  used_by text,
  written_off_reason text,
  inspected_by text,
  inspected_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_rsi_style_size_type ON public.ready_stock_inventory(style_id, size, stock_type);
CREATE INDEX idx_rsi_status ON public.ready_stock_inventory(status);
CREATE INDEX idx_rsi_order ON public.ready_stock_inventory(order_id);

ALTER TABLE public.ready_stock_inventory ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated read rsi" ON public.ready_stock_inventory FOR SELECT TO authenticated USING (true);
CREATE POLICY "Managers manage rsi" ON public.ready_stock_inventory FOR ALL TO authenticated
  USING (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'production_manager') OR has_role(auth.uid(),'ready_stock_manager'))
  WITH CHECK (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'production_manager') OR has_role(auth.uid(),'ready_stock_manager'));

CREATE TRIGGER trg_rsi_updated_at BEFORE UPDATE ON public.ready_stock_inventory
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Log
CREATE TABLE public.ready_stock_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  unique_code text NOT NULL,
  inventory_id uuid,
  action text NOT NULL,
  order_number text,
  order_id uuid,
  performed_by text,
  performed_by_id uuid,
  performed_at timestamptz NOT NULL DEFAULT now(),
  notes text
);
CREATE INDEX idx_rslog_code ON public.ready_stock_log(unique_code);
CREATE INDEX idx_rslog_order ON public.ready_stock_log(order_number);

ALTER TABLE public.ready_stock_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated read rslog" ON public.ready_stock_log FOR SELECT TO authenticated USING (true);
CREATE POLICY "Authenticated insert rslog" ON public.ready_stock_log FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Managers manage rslog" ON public.ready_stock_log FOR ALL TO authenticated
  USING (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'production_manager') OR has_role(auth.uid(),'ready_stock_manager'))
  WITH CHECK (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'production_manager') OR has_role(auth.uid(),'ready_stock_manager'));

-- Series increment RPC (atomic via row lock on max)
CREATE OR REPLACE FUNCTION public.next_ready_stock_series(_style_id uuid, _size text, _stock_type text, _count int DEFAULT 1)
RETURNS int
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _start int;
BEGIN
  -- Lock all matching rows to prevent concurrent series collisions
  PERFORM 1 FROM public.ready_stock_inventory
   WHERE style_id = _style_id AND size = _size AND stock_type = _stock_type
   FOR UPDATE;

  SELECT COALESCE(MAX(series), 0) + 1 INTO _start
   FROM public.ready_stock_inventory
   WHERE style_id = _style_id AND size = _size AND stock_type = _stock_type;

  RETURN _start;
END;
$$;