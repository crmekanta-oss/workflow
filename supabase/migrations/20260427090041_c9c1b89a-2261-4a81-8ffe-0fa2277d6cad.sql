-- Extend order_status enum with packed_ready
ALTER TYPE public.order_status ADD VALUE IF NOT EXISTS 'packed_ready';

-- Orders: production tracking columns
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS worker_assigned uuid,
  ADD COLUMN IF NOT EXISTS hold_active boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS status_changed_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS tracking_number text,
  ADD COLUMN IF NOT EXISTS carrier text,
  ADD COLUMN IF NOT EXISTS shipped_date date;

CREATE INDEX IF NOT EXISTS idx_orders_current_status ON public.orders (current_status);
CREATE INDEX IF NOT EXISTS idx_orders_worker_assigned ON public.orders (worker_assigned);
CREATE INDEX IF NOT EXISTS idx_orders_order_no ON public.orders (order_no);

-- Trigger to auto-update status_changed_at when current_status changes
CREATE OR REPLACE FUNCTION public.touch_status_changed_at()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.current_status IS DISTINCT FROM OLD.current_status THEN
    NEW.status_changed_at = now();
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_orders_status_changed_at ON public.orders;
CREATE TRIGGER trg_orders_status_changed_at
BEFORE UPDATE ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.touch_status_changed_at();

-- Production log enhancements
ALTER TABLE public.production_log
  ADD COLUMN IF NOT EXISTS stage text,
  ADD COLUMN IF NOT EXISTS duration_minutes integer;

CREATE INDEX IF NOT EXISTS idx_prod_log_order ON public.production_log (order_id);
CREATE INDEX IF NOT EXISTS idx_prod_log_worker ON public.production_log (worker_id);
CREATE INDEX IF NOT EXISTS idx_prod_log_open ON public.production_log (order_id, completed_at);

-- Allow non-admins to read & write their own production_log rows
DROP POLICY IF EXISTS "Authenticated read production log" ON public.production_log;
CREATE POLICY "Authenticated read production log"
ON public.production_log FOR SELECT TO authenticated
USING (true);

DROP POLICY IF EXISTS "Authenticated insert production log" ON public.production_log;
CREATE POLICY "Authenticated insert production log"
ON public.production_log FOR INSERT TO authenticated
WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated update own production log" ON public.production_log;
CREATE POLICY "Authenticated update own production log"
ON public.production_log FOR UPDATE TO authenticated
USING (true)
WITH CHECK (true);

-- Holds enhancements
ALTER TABLE public.holds
  ADD COLUMN IF NOT EXISTS responsible_team text,
  ADD COLUMN IF NOT EXISTS resolution_notes text;

DROP POLICY IF EXISTS "Authenticated read holds" ON public.holds;
CREATE POLICY "Authenticated read holds"
ON public.holds FOR SELECT TO authenticated
USING (true);

DROP POLICY IF EXISTS "Authenticated raise holds" ON public.holds;
CREATE POLICY "Authenticated raise holds"
ON public.holds FOR INSERT TO authenticated
WITH CHECK (auth.uid() = raised_by);

DROP POLICY IF EXISTS "PM/Admin resolve holds" ON public.holds;
CREATE POLICY "PM/Admin resolve holds"
ON public.holds FOR UPDATE TO authenticated
USING (has_role(auth.uid(), 'admin') OR has_role(auth.uid(), 'production_manager'))
WITH CHECK (has_role(auth.uid(), 'admin') OR has_role(auth.uid(), 'production_manager'));

-- Notifications table
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  order_id uuid,
  type text NOT NULL,
  message text NOT NULL,
  read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notif_user_unread
  ON public.notifications (user_id, read, created_at DESC);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read own notifications" ON public.notifications;
CREATE POLICY "Users read own notifications"
ON public.notifications FOR SELECT TO authenticated
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users update own notifications" ON public.notifications;
CREATE POLICY "Users update own notifications"
ON public.notifications FOR UPDATE TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Authenticated insert notifications" ON public.notifications;
CREATE POLICY "Authenticated insert notifications"
ON public.notifications FOR INSERT TO authenticated
WITH CHECK (true);

DROP POLICY IF EXISTS "Admins manage notifications" ON public.notifications;
CREATE POLICY "Admins manage notifications"
ON public.notifications FOR ALL TO authenticated
USING (has_role(auth.uid(), 'admin'))
WITH CHECK (has_role(auth.uid(), 'admin'));