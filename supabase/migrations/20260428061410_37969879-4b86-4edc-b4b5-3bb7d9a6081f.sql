-- Replace style_category enum: adult/kids -> women/men/kids-girls/kids-boys
-- Strategy: rename old enum, create new, alter column with mapping, drop old.

ALTER TYPE public.style_category RENAME TO style_category_old;

CREATE TYPE public.style_category AS ENUM ('women', 'men', 'kids-girls', 'kids-boys');

ALTER TABLE public.styles
  ALTER COLUMN category DROP DEFAULT,
  ALTER COLUMN category TYPE public.style_category
  USING (
    CASE category::text
      WHEN 'adult' THEN 'women'::public.style_category
      WHEN 'kids'  THEN 'kids-girls'::public.style_category
      ELSE 'women'::public.style_category
    END
  ),
  ALTER COLUMN category SET DEFAULT 'women'::public.style_category;

DROP TYPE public.style_category_old;