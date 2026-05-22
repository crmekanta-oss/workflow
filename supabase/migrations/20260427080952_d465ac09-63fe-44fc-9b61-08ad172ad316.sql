
-- ============ ENUMS ============
CREATE TYPE public.app_role AS ENUM (
  'admin','order_noting','fabric_cutting','production_manager',
  'pattern_cutter','tailor','qc','finishing_packing','ready_stock_manager'
);

CREATE TYPE public.style_category AS ENUM ('adult','kids');
CREATE TYPE public.partner_type AS ENUM ('outsource_unit','buy_sell_partner');

-- ============ USER ROLES (separate table — security best practice) ============
CREATE TABLE public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role app_role NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(user_id, role)
);
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(_user_id UUID, _role app_role)
RETURNS BOOLEAN
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;

CREATE OR REPLACE FUNCTION public.get_user_roles(_user_id UUID)
RETURNS SETOF app_role
LANGUAGE SQL STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT role FROM public.user_roles WHERE user_id = _user_id
$$;

CREATE POLICY "Users view their own roles" ON public.user_roles
  FOR SELECT TO authenticated USING (auth.uid() = user_id);
CREATE POLICY "Admins view all roles" ON public.user_roles
  FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
CREATE POLICY "Admins manage roles" ON public.user_roles
  FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin'))
  WITH CHECK (public.has_role(auth.uid(),'admin'));

-- ============ VENDORS ============
CREATE TABLE public.vendors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  prefix TEXT NOT NULL UNIQUE,
  sla_days INTEGER NOT NULL DEFAULT 7,
  contact_person TEXT,
  phone TEXT,
  email TEXT,
  address TEXT,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.vendors ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage vendors" ON public.vendors FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "Authenticated read vendors" ON public.vendors FOR SELECT TO authenticated USING (true);

-- ============ STYLES ============
CREATE TABLE public.styles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  style_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category style_category NOT NULL DEFAULT 'adult',
  sub_products JSONB NOT NULL DEFAULT '[]'::jsonb,
  tailor_price NUMERIC(10,2) DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.styles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage styles" ON public.styles FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "Authenticated read styles" ON public.styles FOR SELECT TO authenticated USING (true);

CREATE TABLE public.style_qc_checklist (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  style_id UUID NOT NULL REFERENCES public.styles(id) ON DELETE CASCADE,
  item_text TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.style_qc_checklist ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage qc checklist" ON public.style_qc_checklist FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "Authenticated read qc checklist" ON public.style_qc_checklist FOR SELECT TO authenticated USING (true);

CREATE TABLE public.style_semi_stitch_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  style_id UUID NOT NULL REFERENCES public.styles(id) ON DELETE CASCADE,
  sub_type TEXT,
  semi_stitch_size TEXT NOT NULL,
  can_fulfil_sizes JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.style_semi_stitch_rules ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage semi stitch rules" ON public.style_semi_stitch_rules FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "Authenticated read semi stitch rules" ON public.style_semi_stitch_rules FOR SELECT TO authenticated USING (true);

CREATE TABLE public.style_bom (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  style_id UUID NOT NULL REFERENCES public.styles(id) ON DELETE CASCADE,
  fabric_name TEXT NOT NULL,
  size TEXT NOT NULL,
  qty_per_piece NUMERIC(10,3) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.style_bom ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage bom" ON public.style_bom FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "Authenticated read bom" ON public.style_bom FOR SELECT TO authenticated USING (true);

-- ============ WORKERS ============
CREATE TABLE public.workers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  worker_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  role app_role NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  login_email TEXT,
  active BOOLEAN NOT NULL DEFAULT true,
  joined_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.workers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage workers" ON public.workers FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "Authenticated read workers" ON public.workers FOR SELECT TO authenticated USING (true);

-- ============ OUTSOURCE PARTNERS ============
CREATE TABLE public.outsource_partners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  type partner_type NOT NULL DEFAULT 'outsource_unit',
  contact_person TEXT,
  phone TEXT,
  email TEXT,
  address TEXT,
  coordinator_id UUID REFERENCES public.workers(id) ON DELETE SET NULL,
  notes TEXT,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.outsource_partners ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage partners" ON public.outsource_partners FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "Authenticated read partners" ON public.outsource_partners FOR SELECT TO authenticated USING (true);

-- ============ SYSTEM SETTINGS ============
CREATE TABLE public.system_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  key TEXT NOT NULL UNIQUE,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.system_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins manage settings" ON public.system_settings FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "Authenticated read settings" ON public.system_settings FOR SELECT TO authenticated USING (true);

-- ============ PLACEHOLDER TABLES (future phases) ============
CREATE TABLE public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  vendor_id UUID REFERENCES public.vendors(id),
  order_code TEXT,
  data JSONB DEFAULT '{}'::jsonb,
  status TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins access orders" ON public.orders FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));

CREATE TABLE public.production_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID REFERENCES public.orders(id) ON DELETE CASCADE,
  status TEXT,
  worker_id UUID REFERENCES public.workers(id),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.production_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins access production log" ON public.production_log FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));

CREATE TABLE public.holds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID REFERENCES public.orders(id) ON DELETE CASCADE,
  reason TEXT,
  raised_by UUID REFERENCES public.workers(id),
  raised_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_by UUID REFERENCES public.workers(id),
  resolved_at TIMESTAMPTZ,
  notes TEXT
);
ALTER TABLE public.holds ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins access holds" ON public.holds FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));

CREATE TABLE public.communication_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID REFERENCES public.orders(id) ON DELETE CASCADE,
  event_type TEXT,
  message TEXT,
  created_by UUID REFERENCES public.workers(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.communication_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins access comm log" ON public.communication_log FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));

CREATE TABLE public.qc_results (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID REFERENCES public.orders(id) ON DELETE CASCADE,
  worker_id UUID REFERENCES public.workers(id),
  checklist_responses JSONB DEFAULT '{}'::jsonb,
  result TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.qc_results ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins access qc results" ON public.qc_results FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));

CREATE TABLE public.ready_stock (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  style_id UUID REFERENCES public.styles(id) ON DELETE CASCADE,
  size TEXT,
  qty INTEGER NOT NULL DEFAULT 0,
  type TEXT,
  location TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.ready_stock ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins access ready stock" ON public.ready_stock FOR ALL TO authenticated
  USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));

-- ============ updated_at trigger ============
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END $$;

CREATE TRIGGER trg_vendors_updated BEFORE UPDATE ON public.vendors FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_styles_updated BEFORE UPDATE ON public.styles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_workers_updated BEFORE UPDATE ON public.workers FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_partners_updated BEFORE UPDATE ON public.outsource_partners FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER trg_orders_updated BEFORE UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============ SEED VENDORS ============
INSERT INTO public.vendors (name, prefix, sla_days) VALUES
  ('Ekanta Website','EK',7),
  ('Tamara','TM',5),
  ('Shobitam','SHB',5),
  ('Nykaa','NYK',7);

-- ============ SEED SETTINGS ============
INSERT INTO public.system_settings (key, value) VALUES
  ('ups_countries','["United States","Canada","United Kingdom","Australia","Germany","France","Singapore","UAE"]'::jsonb),
  ('sla_alert_days','{"days":1}'::jsonb),
  ('step_stall_hours','{"hours":24}'::jsonb);
