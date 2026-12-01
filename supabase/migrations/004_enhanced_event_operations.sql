-- 004_enhanced_event_operations.sql
-- Migration: Enhanced Event Operations (Waitlists, Custom Questions & Form Responses, Verified Certificates)

-- 1. Update Registrations Status Check Constraint to include 'waitlisted'
ALTER TABLE public.registrations DROP CONSTRAINT IF EXISTS registrations_status_check;
ALTER TABLE public.registrations ADD CONSTRAINT registrations_status_check 
  CHECK (status IN ('registered', 'cancelled', 'waitlisted'));

-- 2. Add custom_responses, reminder_sent_at, and waitlisted_at to registrations
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'registrations' AND column_name = 'custom_responses'
  ) THEN
    ALTER TABLE public.registrations ADD COLUMN custom_responses JSONB DEFAULT '{}'::jsonb;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'registrations' AND column_name = 'reminder_sent_at'
  ) THEN
    ALTER TABLE public.registrations ADD COLUMN reminder_sent_at TIMESTAMPTZ;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'registrations' AND column_name = 'waitlisted_at'
  ) THEN
    ALTER TABLE public.registrations ADD COLUMN waitlisted_at TIMESTAMPTZ;
  END IF;
END $$;

-- 3. Add custom_questions and waitlist_enabled to events
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'events' AND column_name = 'custom_questions'
  ) THEN
    ALTER TABLE public.events ADD COLUMN custom_questions JSONB DEFAULT '[]'::jsonb;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'events' AND column_name = 'waitlist_enabled'
  ) THEN
    ALTER TABLE public.events ADD COLUMN waitlist_enabled BOOLEAN NOT NULL DEFAULT true;
  END IF;
END $$;

-- 4. Create Verified Certificates Table
CREATE TABLE IF NOT EXISTS public.certificates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id UUID NOT NULL UNIQUE REFERENCES public.registrations(id) ON DELETE CASCADE,
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  certificate_code TEXT UNIQUE NOT NULL,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  metadata JSONB DEFAULT '{}'::jsonb
);

-- Index for certificate lookups
CREATE INDEX IF NOT EXISTS idx_certificates_code ON public.certificates(certificate_code);
CREATE INDEX IF NOT EXISTS idx_certificates_user ON public.certificates(user_id);
CREATE INDEX IF NOT EXISTS idx_certificates_event ON public.certificates(event_id);
CREATE INDEX IF NOT EXISTS idx_registrations_waitlist ON public.registrations(event_id, status, registered_at ASC);

-- 5. Row Level Security for Certificates
ALTER TABLE public.certificates ENABLE ROW LEVEL SECURITY;

-- Anyone can verify a certificate by code or ID (public credential verification)
DROP POLICY IF EXISTS "Certificates are publicly verifiable" ON public.certificates;
CREATE POLICY "Certificates are publicly verifiable"
  ON public.certificates FOR SELECT
  USING (true);

-- Authenticated users or server can insert certificates if checkin exists
DROP POLICY IF EXISTS "Insert certificates for checked-in attendees" ON public.certificates;
CREATE POLICY "Insert certificates for checked-in attendees"
  ON public.certificates FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.event_checkins
      WHERE registration_id = certificates.registration_id
    )
  );

-- 6. Atomic Registration Function Supporting Waitlists
CREATE OR REPLACE FUNCTION public.register_for_event(
  p_event_id UUID,
  p_user_id UUID,
  p_ticket_token_hash TEXT,
  p_custom_responses JSONB DEFAULT '{}'::jsonb
)
RETURNS TABLE (
  registration_id UUID,
  result_status TEXT,
  message TEXT
) AS $$
DECLARE
  v_event RECORD;
  v_reg RECORD;
  v_active_count INTEGER;
  v_new_id UUID;
  v_waitlist_enabled BOOLEAN := true;
BEGIN
  -- 1. Lock event row for update
  SELECT * INTO v_event
  FROM public.events
  WHERE id = p_event_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT NULL::UUID, 'error'::TEXT, 'Event does not exist.'::TEXT;
    RETURN;
  END IF;

  -- 2. Verify published state
  IF v_event.status != 'published' THEN
    RETURN QUERY SELECT NULL::UUID, 'error'::TEXT, 'Event is not open for registration.'::TEXT;
    RETURN;
  END IF;

  -- 3. Check registration deadline
  IF v_event.registration_deadline IS NOT NULL AND now() > v_event.registration_deadline THEN
    RETURN QUERY SELECT NULL::UUID, 'error'::TEXT, 'Registration deadline has passed.'::TEXT;
    RETURN;
  END IF;

  -- 4. Check event start time
  IF now() > v_event.starts_at THEN
    RETURN QUERY SELECT NULL::UUID, 'error'::TEXT, 'Event has already started.'::TEXT;
    RETURN;
  END IF;

  -- 5. Check if user already registered or waitlisted
  SELECT * INTO v_reg
  FROM public.registrations
  WHERE event_id = p_event_id AND user_id = p_user_id;

  IF FOUND THEN
    IF v_reg.status = 'registered' THEN
      RETURN QUERY SELECT v_reg.id, 'already_registered'::TEXT, 'You are already registered for this event.'::TEXT;
      RETURN;
    ELSIF v_reg.status = 'waitlisted' THEN
      RETURN QUERY SELECT v_reg.id, 'already_waitlisted'::TEXT, 'You are currently on the waitlist for this event.'::TEXT;
      RETURN;
    ELSE
      -- Reactivate cancelled registration if capacity permits or put on waitlist
      SELECT COUNT(*) INTO v_active_count
      FROM public.registrations
      WHERE event_id = p_event_id AND status = 'registered';

      IF v_active_count >= v_event.capacity THEN
        -- Place onto waitlist
        UPDATE public.registrations r
        SET status = 'waitlisted',
            ticket_token_hash = p_ticket_token_hash,
            registered_at = now(),
            waitlisted_at = now(),
            cancelled_at = NULL,
            custom_responses = COALESCE(p_custom_responses, '{}'::jsonb)
        WHERE r.id = v_reg.id;

        RETURN QUERY SELECT v_reg.id, 'waitlisted'::TEXT, 'Event capacity is full. You have been placed on the waitlist.'::TEXT;
        RETURN;
      ELSE
        UPDATE public.registrations r
        SET status = 'registered',
            ticket_token_hash = p_ticket_token_hash,
            registered_at = now(),
            cancelled_at = NULL,
            custom_responses = COALESCE(p_custom_responses, '{}'::jsonb)
        WHERE r.id = v_reg.id;

        RETURN QUERY SELECT v_reg.id, 'reactivated'::TEXT, 'Registration successfully reactivated.'::TEXT;
        RETURN;
      END IF;
    END IF;
  END IF;

  -- 6. Check active registration count against capacity
  SELECT COUNT(*) INTO v_active_count
  FROM public.registrations r
  WHERE r.event_id = p_event_id AND r.status = 'registered';

  IF v_active_count >= v_event.capacity THEN
    -- Capacity reached: add to waitlist
    INSERT INTO public.registrations (
      event_id,
      user_id,
      ticket_token_hash,
      status,
      registered_at,
      waitlisted_at,
      custom_responses
    ) VALUES (
      p_event_id,
      p_user_id,
      p_ticket_token_hash,
      'waitlisted',
      now(),
      now(),
      COALESCE(p_custom_responses, '{}'::jsonb)
    ) RETURNING id INTO v_new_id;

    RETURN QUERY SELECT v_new_id, 'waitlisted'::TEXT, 'Event capacity is full. You have been placed on the waitlist.'::TEXT;
    RETURN;
  END IF;

  -- 7. Insert new confirmed registration
  INSERT INTO public.registrations (
    event_id,
    user_id,
    ticket_token_hash,
    status,
    registered_at,
    custom_responses
  ) VALUES (
    p_event_id,
    p_user_id,
    p_ticket_token_hash,
    'registered',
    now(),
    COALESCE(p_custom_responses, '{}'::jsonb)
  ) RETURNING id INTO v_new_id;

  RETURN QUERY SELECT v_new_id, 'registered'::TEXT, 'Registration successful.'::TEXT;
  RETURN;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
