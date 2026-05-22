
-- Extend order_status enum
ALTER TYPE order_status ADD VALUE IF NOT EXISTS 'alteration';
ALTER TYPE order_status ADD VALUE IF NOT EXISTS 'finishing_done_awaiting_siblings';
ALTER TYPE order_status ADD VALUE IF NOT EXISTS 'pending_vendor_shipment';

-- qc_results extra columns
ALTER TABLE public.qc_results
  ADD COLUMN IF NOT EXISTS inspected_by uuid,
  ADD COLUMN IF NOT EXISTS inspected_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS attempt_number integer NOT NULL DEFAULT 1;

-- orders extra columns
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS sla_status text,
  ADD COLUMN IF NOT EXISTS shipped_by uuid,
  ADD COLUMN IF NOT EXISTS qc_attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS alteration_attempts integer NOT NULL DEFAULT 0;

-- RLS — qc_results
DROP POLICY IF EXISTS "Authenticated read qc results" ON public.qc_results;
CREATE POLICY "Authenticated read qc results" ON public.qc_results
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "QC inserts qc results" ON public.qc_results;
CREATE POLICY "QC inserts qc results" ON public.qc_results
  FOR INSERT TO authenticated
  WITH CHECK (
    has_role(auth.uid(), 'qc'::app_role)
    OR has_role(auth.uid(), 'admin'::app_role)
    OR has_role(auth.uid(), 'production_manager'::app_role)
  );

-- RLS — orders: allow QC and finishing_packing roles to update orders (status changes)
DROP POLICY IF EXISTS "QC updates orders" ON public.orders;
CREATE POLICY "QC updates orders" ON public.orders
  FOR UPDATE TO authenticated
  USING (
    has_role(auth.uid(), 'qc'::app_role)
    OR has_role(auth.uid(), 'finishing_packing'::app_role)
    OR has_role(auth.uid(), 'tailor'::app_role)
    OR has_role(auth.uid(), 'production_manager'::app_role)
  )
  WITH CHECK (
    has_role(auth.uid(), 'qc'::app_role)
    OR has_role(auth.uid(), 'finishing_packing'::app_role)
    OR has_role(auth.uid(), 'tailor'::app_role)
    OR has_role(auth.uid(), 'production_manager'::app_role)
  );
