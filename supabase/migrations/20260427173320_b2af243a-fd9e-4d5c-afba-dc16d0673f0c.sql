-- Remove the safe view and definer-view warning
DROP VIEW IF EXISTS public.orders_safe;

-- Revert to allowing all authenticated users to SELECT order rows
DROP POLICY IF EXISTS "Admin and order noting read orders" ON public.orders;

CREATE POLICY "Authenticated read orders"
ON public.orders
FOR SELECT
TO authenticated
USING (true);

-- Column-level protection: revoke PII columns from the broad authenticated role
REVOKE SELECT (customer_name, customer_address, tracking_number)
  ON public.orders FROM authenticated;

-- Allow admin/order_noting via a dedicated function + policy?
-- PostgREST honours column grants, but role-based column grants in PG require DB roles.
-- Use a SECURITY DEFINER function to fetch PII for privileged users instead.

CREATE OR REPLACE FUNCTION public.get_order_pii(_order_id uuid)
RETURNS TABLE (customer_name text, customer_address text, tracking_number text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT o.customer_name, o.customer_address, o.tracking_number
  FROM public.orders o
  WHERE o.id = _order_id
    AND (
      public.has_role(auth.uid(), 'admin')
      OR public.has_role(auth.uid(), 'order_noting')
    );
$$;

REVOKE EXECUTE ON FUNCTION public.get_order_pii(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_order_pii(uuid) TO authenticated;