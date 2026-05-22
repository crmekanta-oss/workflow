-- Drop the overly permissive read policy
DROP POLICY IF EXISTS "Authenticated read orders" ON public.orders;

-- Restrict SELECT to roles that legitimately need customer data
CREATE POLICY "Privileged roles read orders"
ON public.orders
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin')
  OR public.has_role(auth.uid(), 'order_noting')
  OR public.has_role(auth.uid(), 'production_manager')
  OR public.has_role(auth.uid(), 'qc')
  OR public.has_role(auth.uid(), 'finishing_packing')
  OR public.has_role(auth.uid(), 'ready_stock_manager')
);