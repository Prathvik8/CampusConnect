-- Enforce registration closing strictly by registration_deadline when set
-- (falling back to starts_at only when registration_deadline is NULL).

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

  -- 3. Strictly enforce registration_deadline when provided; otherwise fallback to starts_at
  IF v_event.registration_deadline IS NOT NULL THEN
    IF now() > v_event.registration_deadline THEN
      RETURN QUERY SELECT NULL::UUID, 'error'::TEXT, 'Registration deadline has passed.'::TEXT;
      RETURN;
    END IF;
  ELSIF now() > v_event.starts_at THEN
    RETURN QUERY SELECT NULL::UUID, 'error'::TEXT, 'Event has already started.'::TEXT;
    RETURN;
  END IF;

  -- 4. Check if user already registered or waitlisted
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
      FROM public.registrations r
      WHERE r.event_id = p_event_id AND r.status = 'registered';

      IF v_active_count >= v_event.capacity THEN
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

  -- 5. Check active registration count against capacity
  SELECT COUNT(*) INTO v_active_count
  FROM public.registrations r
  WHERE r.event_id = p_event_id AND r.status = 'registered';

  IF v_active_count >= v_event.capacity THEN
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

  -- 6. Insert new confirmed registration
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
