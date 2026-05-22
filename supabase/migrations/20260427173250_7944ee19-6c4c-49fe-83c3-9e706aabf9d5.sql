-- Tighten base table to admin + order_noting only
DROP POLICY IF EXISTS "Privileged roles read orders" ON public.orders;

CREATE POLICY "Admin and order noting read orders"
ON public.orders
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin')
  OR public.has_role(auth.uid(), 'order_noting')
);

-- Safe view exposing all non-PII columns of orders
CREATE OR REPLACE VIEW public.orders_safe
WITH (security_invoker = off) AS
SELECT
  id, order_no, original_order_no, suffix, product_name, size,
  customisation, execution, pod, current_status, priority,
  sla_deadline, sla_status, order_date, imported_at, imported_by,
  vendor_id, style_id, worker_assigned, qr_code, hold_active,
  status_changed_at, qc_attempts, alteration_attempts,
  shipped_date, shipped_by, carrier, notes, created_at, updated_at
FROM public.orders;

GRANT SELECT ON public.orders_safe TO authenticated;

COMMENT ON VIEW public.orders_safe IS
  'PII-masked view of orders. Excludes customer_name, customer_address, tracking_number. Use this for non-admin/order_noting roles.';