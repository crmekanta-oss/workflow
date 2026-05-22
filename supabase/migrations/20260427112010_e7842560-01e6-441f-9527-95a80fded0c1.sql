-- Add priority field to orders for Phase A
DO $$ BEGIN
  CREATE TYPE public.order_priority AS ENUM ('urgent', 'high', 'normal');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS priority public.order_priority NOT NULL DEFAULT 'normal';

CREATE INDEX IF NOT EXISTS idx_orders_priority ON public.orders(priority);
