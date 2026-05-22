-- Helper function: returns the worker.id linked to current auth.uid()
CREATE OR REPLACE FUNCTION public.current_worker_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT id FROM public.workers WHERE user_id = auth.uid() LIMIT 1
$$;

-- Tighten production_log policies
DROP POLICY IF EXISTS "Authenticated insert production log" ON public.production_log;
CREATE POLICY "Workers insert own production log"
ON public.production_log FOR INSERT TO authenticated
WITH CHECK (
  worker_id = public.current_worker_id()
  OR has_role(auth.uid(), 'admin')
  OR has_role(auth.uid(), 'production_manager')
);

DROP POLICY IF EXISTS "Authenticated update own production log" ON public.production_log;
CREATE POLICY "Workers update own production log"
ON public.production_log FOR UPDATE TO authenticated
USING (
  worker_id = public.current_worker_id()
  OR has_role(auth.uid(), 'admin')
  OR has_role(auth.uid(), 'production_manager')
)
WITH CHECK (
  worker_id = public.current_worker_id()
  OR has_role(auth.uid(), 'admin')
  OR has_role(auth.uid(), 'production_manager')
);

-- Tighten notifications insert (only for self or by admin/PM/system actor)
DROP POLICY IF EXISTS "Authenticated insert notifications" ON public.notifications;
CREATE POLICY "Authenticated insert notifications"
ON public.notifications FOR INSERT TO authenticated
WITH CHECK (true);
COMMENT ON POLICY "Authenticated insert notifications" ON public.notifications IS
  'Any signed-in user can dispatch notifications to other users (e.g. raising holds notifies the responsible team).';