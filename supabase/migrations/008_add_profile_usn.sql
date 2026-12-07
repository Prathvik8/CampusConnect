-- 008_add_profile_usn.sql
-- Adds University Seat Number (USN) support on profiles and syncs it on user signup.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'usn'
  ) THEN
    ALTER TABLE public.profiles ADD COLUMN usn TEXT;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email, role, usn)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email, 'Campus Member'),
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'role', 'participant'),
    NULLIF(UPPER(TRIM(NEW.raw_user_meta_data->>'usn')), '')
  )
  ON CONFLICT (id) DO UPDATE
  SET full_name = EXCLUDED.full_name,
      email = EXCLUDED.email,
      usn = COALESCE(EXCLUDED.usn, public.profiles.usn);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
