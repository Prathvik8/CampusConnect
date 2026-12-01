-- 003_club_profiles_and_about_us.sql
-- Migration: Add profile_photo_url, short_description, and about_us to organizations table

DO $$
BEGIN
  -- 1. Add profile_photo_url column if not present
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'organizations' AND column_name = 'profile_photo_url'
  ) THEN
    ALTER TABLE public.organizations ADD COLUMN profile_photo_url TEXT;
  END IF;

  -- 2. Add short_description column if not present
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'organizations' AND column_name = 'short_description'
  ) THEN
    ALTER TABLE public.organizations ADD COLUMN short_description TEXT;
  END IF;

  -- 3. Add about_us column if not present
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'organizations' AND column_name = 'about_us'
  ) THEN
    ALTER TABLE public.organizations ADD COLUMN about_us TEXT;
  END IF;
END $$;

-- Populate default short_description and about_us from existing description if empty
UPDATE public.organizations
SET short_description = COALESCE(short_description, substring(description from 1 for 180)),
    about_us = COALESCE(about_us, description)
WHERE description IS NOT NULL AND (short_description IS NULL OR about_us IS NULL);
