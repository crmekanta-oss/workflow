
DO $$
DECLARE
  new_user_id uuid := gen_random_uuid();
BEGIN
  -- Create auth user
  INSERT INTO auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, created_at, updated_at,
    raw_app_meta_data, raw_user_meta_data,
    confirmation_token, email_change, email_change_token_new, recovery_token
  ) VALUES (
    '00000000-0000-0000-0000-000000000000',
    new_user_id,
    'authenticated',
    'authenticated',
    'its.jai078@gmail.com',
    crypt('admin@123', gen_salt('bf')),
    now(), now(), now(),
    '{"provider":"email","providers":["email"]}',
    '{}',
    '', '', '', ''
  );

  -- Identity record (required for email login)
  INSERT INTO auth.identities (
    id, user_id, identity_data, provider, provider_id,
    last_sign_in_at, created_at, updated_at
  ) VALUES (
    gen_random_uuid(),
    new_user_id,
    jsonb_build_object('sub', new_user_id::text, 'email', 'its.jai078@gmail.com', 'email_verified', true),
    'email',
    'its.jai078@gmail.com',
    now(), now(), now()
  );

  -- Grant admin role
  INSERT INTO public.user_roles (user_id, role) VALUES (new_user_id, 'admin');

  -- Worker record
  INSERT INTO public.workers (worker_code, name, role, user_id, login_email, active)
  VALUES ('WK-001', 'Jai (Admin)', 'admin', new_user_id, 'its.jai078@gmail.com', true);
END $$;
