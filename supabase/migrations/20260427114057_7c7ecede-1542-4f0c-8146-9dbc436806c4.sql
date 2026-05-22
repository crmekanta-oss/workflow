-- 1. Drop wrong FKs on holds (caused "violates foreign key constraint holds_raised_by_fkey")
ALTER TABLE public.holds DROP CONSTRAINT IF EXISTS holds_raised_by_fkey;
ALTER TABLE public.holds DROP CONSTRAINT IF EXISTS holds_resolved_by_fkey;

-- 2. Extend order_status enum with pending_review (for Execution Review gate)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumlabel = 'pending_review'
      AND enumtypid = 'public.order_status'::regtype
  ) THEN
    ALTER TYPE public.order_status ADD VALUE 'pending_review' BEFORE 'order_pasted';
  END IF;
END $$;

-- 3. Reserved qty on ready_stock (reserve-now-deduct-on-ship)
ALTER TABLE public.ready_stock
  ADD COLUMN IF NOT EXISTS reserved_qty integer NOT NULL DEFAULT 0;

-- 4. Shipping carriers master
CREATE TABLE IF NOT EXISTS public.shipping_carriers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  default_pod text,
  tracking_url_template text,
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.shipping_carriers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated read carriers"
  ON public.shipping_carriers FOR SELECT
  TO authenticated USING (true);

CREATE POLICY "Admins manage carriers"
  ON public.shipping_carriers FOR ALL
  TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));

CREATE TRIGGER trg_shipping_carriers_updated
  BEFORE UPDATE ON public.shipping_carriers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.shipping_carriers (name, default_pod, tracking_url_template, sort_order) VALUES
  ('Delhivery', 'TN',          'https://www.delhivery.com/track/p/{tracking_no}', 1),
  ('Aramex',    'INTL_ARAMEX', 'https://www.aramex.com/track/results?ShipmentNumber={tracking_no}', 2),
  ('UPS',       'INTL_UPS',    'https://www.ups.com/track?tracknum={tracking_no}', 3)
ON CONFLICT (name) DO NOTHING;

-- 5. Style measurements chart
CREATE TABLE IF NOT EXISTS public.style_measurements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  style_id uuid NOT NULL REFERENCES public.styles(id) ON DELETE CASCADE,
  size text NOT NULL,
  body_part text NOT NULL,
  value_cm numeric(6,2),
  tolerance_cm numeric(5,2) DEFAULT 1.0,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_style_measurements_style ON public.style_measurements(style_id);

ALTER TABLE public.style_measurements ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated read measurements"
  ON public.style_measurements FOR SELECT
  TO authenticated USING (true);

CREATE POLICY "Admins manage measurements"
  ON public.style_measurements FOR ALL
  TO authenticated
  USING (has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'admin'::app_role));