-- Clear all orders currently in Execution Review (status = pending_review)
-- Also remove dependent rows to avoid orphaned references
DELETE FROM public.communication_log
WHERE order_id IN (SELECT id FROM public.orders WHERE current_status = 'pending_review');

DELETE FROM public.production_log
WHERE order_id IN (SELECT id FROM public.orders WHERE current_status = 'pending_review');

DELETE FROM public.holds
WHERE order_id IN (SELECT id FROM public.orders WHERE current_status = 'pending_review');

DELETE FROM public.qc_results
WHERE order_id IN (SELECT id FROM public.orders WHERE current_status = 'pending_review');

DELETE FROM public.notifications
WHERE order_id IN (SELECT id FROM public.orders WHERE current_status = 'pending_review');

DELETE FROM public.orders
WHERE current_status = 'pending_review';