
-- Status enum
DO $$ BEGIN
  CREATE TYPE public.order_status AS ENUM (
    'order_pasted',         -- 1
    'fabric_issued',        -- 2
    'cutting',              -- 3
    'pattern',              -- 4
    'stitching',            -- 5
    'product_received',     -- 6 (outsource)
    'qc',                   -- 7
    'finishing_packing',    -- 8
    'dispatched',           -- 9
    'delivered',            -- 10
    'on_hold',
    'cancelled'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Execution enum
DO $$ BEGIN
  CREATE TYPE public.execution_mode AS ENUM (
    'chennai_mto',
    'semi_stitch_ready_stock',
    'fully_stitched_ready_stock',
    'outsource_unit',
    'buy_sell_partner'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- POD enum
DO $$ BEGIN
  CREATE TYPE public.pod_type AS ENUM ('TN', 'IND', 'INTL_UPS', 'INTL_ARAMEX', 'UNRESOLVED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Drop old loose columns we are replacing
ALTER TABLE public.orders
  DROP COLUMN IF EXISTS data,
  DROP COLUMN IF EXISTS status;

-- Add new structured columns
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS order_no TEXT,
  ADD COLUMN IF NOT EXISTS original_order_no TEXT,
  ADD COLUMN IF NOT EXISTS suffix TEXT,
  ADD COLUMN IF NOT EXISTS order_date DATE,
  ADD COLUMN IF NOT EXISTS imported_at TIMESTAMPTZ DEFAULT now(),
  ADD COLUMN IF NOT EXISTS imported_by UUID,
  ADD COLUMN IF NOT EXISTS product_name TEXT,
  ADD COLUMN IF NOT EXISTS size TEXT,
  ADD COLUMN IF NOT EXISTS customisation TEXT,
  ADD COLUMN IF NOT EXISTS execution execution_mode,
  ADD COLUMN IF NOT EXISTS customer_name TEXT,
  ADD COLUMN IF NOT EXISTS customer_address TEXT,
  ADD COLUMN IF NOT EXISTS pod pod_type,
  ADD COLUMN IF NOT EXISTS sla_deadline DATE,
  ADD COLUMN IF NOT EXISTS current_status order_status NOT NULL DEFAULT 'order_pasted',
  ADD COLUMN IF NOT EXISTS qr_code TEXT,
  ADD COLUMN IF NOT EXISTS style_id UUID,
  ADD COLUMN IF NOT EXISTS notes TEXT;

-- Re-drop order_code (now order_no replaces it) but keep for compat if data exists
ALTER TABLE public.orders DROP COLUMN IF EXISTS order_code;

-- Unique on order_no when present
CREATE UNIQUE INDEX IF NOT EXISTS orders_order_no_unique
  ON public.orders(order_no) WHERE order_no IS NOT NULL;

CREATE INDEX IF NOT EXISTS orders_status_idx ON public.orders(current_status);
CREATE INDEX IF NOT EXISTS orders_vendor_idx ON public.orders(vendor_id);
CREATE INDEX IF NOT EXISTS orders_pod_idx ON public.orders(pod);
CREATE INDEX IF NOT EXISTS orders_sla_idx ON public.orders(sla_deadline);

-- Updated-at trigger
DROP TRIGGER IF EXISTS orders_set_updated_at ON public.orders;
CREATE TRIGGER orders_set_updated_at
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- RLS: keep the existing admin policy, add order_noting + read for authenticated
DROP POLICY IF EXISTS "Authenticated read orders" ON public.orders;
CREATE POLICY "Authenticated read orders"
  ON public.orders FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Order noting manages orders" ON public.orders;
CREATE POLICY "Order noting manages orders"
  ON public.orders FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'order_noting') OR public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'order_noting') OR public.has_role(auth.uid(), 'admin'));

-- Communication log: enrich with user_id + actor display
ALTER TABLE public.communication_log
  ADD COLUMN IF NOT EXISTS actor_name TEXT;

DROP POLICY IF EXISTS "Authenticated read comm log" ON public.communication_log;
CREATE POLICY "Authenticated read comm log"
  ON public.communication_log FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Authenticated insert comm log" ON public.communication_log;
CREATE POLICY "Authenticated insert comm log"
  ON public.communication_log FOR INSERT TO authenticated WITH CHECK (auth.uid() = created_by);

CREATE INDEX IF NOT EXISTS comm_log_order_idx ON public.communication_log(order_id, created_at DESC);
