
-- 1. Extend app_role enum with new values (additive)
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'super_admin';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'finishing';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'dispatch';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'warehouse';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'view_only';
