-- 001_initial_schema.sql
-- Complete CampusConnect PostgreSQL Schema & Row Level Security

-- 1. Profiles Table
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Trigger for profile updated_at
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER tr_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- Auto-create profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email, 'Campus Member')
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 2. Organizations Table
CREATE TABLE IF NOT EXISTS public.organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  description TEXT,
  organization_type TEXT,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Organization Members Table
CREATE TABLE IF NOT EXISTS public.organization_members (
  organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner', 'admin', 'organizer')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (organization_id, user_id)
);

-- 4. Events Table
CREATE TABLE IF NOT EXISTS public.events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  slug TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  venue TEXT NOT NULL,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  registration_deadline TIMESTAMPTZ,
  capacity INTEGER NOT NULL CHECK (capacity >= 1),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'cancelled', 'completed')),
  poster_path TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT check_ends_after_starts CHECK (ends_at > starts_at),
  CONSTRAINT unique_org_event_slug UNIQUE (organization_id, slug)
);

CREATE TRIGGER tr_events_updated_at
  BEFORE UPDATE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 5. Registrations Table
CREATE TABLE IF NOT EXISTS public.registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  ticket_token_hash TEXT UNIQUE NOT NULL,
  status TEXT NOT NULL DEFAULT 'registered' CHECK (status IN ('registered', 'cancelled')),
  registered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT unique_user_event_registration UNIQUE (event_id, user_id)
);

-- 6. Event Check-ins Table
CREATE TABLE IF NOT EXISTS public.event_checkins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id UUID NOT NULL UNIQUE REFERENCES public.registrations(id) ON DELETE CASCADE,
  checked_in_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  checked_in_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  gate_name TEXT
);

-- 7. Indexes for Query Performance
CREATE INDEX IF NOT EXISTS idx_events_status_starts ON public.events(status, starts_at ASC);
CREATE INDEX IF NOT EXISTS idx_events_org_status ON public.events(organization_id, status);
CREATE INDEX IF NOT EXISTS idx_registrations_event_status ON public.registrations(event_id, status);
CREATE INDEX IF NOT EXISTS idx_registrations_user ON public.registrations(user_id);
CREATE INDEX IF NOT EXISTS idx_registrations_token_hash ON public.registrations(ticket_token_hash);
CREATE INDEX IF NOT EXISTS idx_checkins_registration ON public.event_checkins(registration_id);

-- 8. Enable Row Level Security (RLS) on All Tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_checkins ENABLE ROW LEVEL SECURITY;

-- Helper function: Is member of organization
CREATE OR REPLACE FUNCTION public.is_org_member(p_org_id UUID, p_user_id UUID)
RETURNS BOOLEAN AS $$
BEGIN
  RETURN EXISTS (
    SELECT 1 FROM public.organization_members
    WHERE organization_id = p_org_id AND user_id = p_user_id
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Profiles policies
CREATE POLICY "Public profiles are readable by authenticated users"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Users can update their own profile"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id);

-- Organizations policies
CREATE POLICY "Organizations are viewable by anyone"
  ON public.organizations FOR SELECT
  USING (true);

CREATE POLICY "Authenticated users can create organizations"
  ON public.organizations FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = created_by);

CREATE POLICY "Org admins or owners can update organizations"
  ON public.organizations FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.organization_members
      WHERE organization_id = id AND user_id = auth.uid() AND role IN ('owner', 'admin')
    )
  );

-- Organization Members policies
CREATE POLICY "Members are viewable by members of that organization"
  ON public.organization_members FOR SELECT
  TO authenticated
  USING (
    public.is_org_member(organization_id, auth.uid())
  );

CREATE POLICY "Org owners and admins can manage members"
  ON public.organization_members FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.organization_members
      WHERE organization_id = organization_members.organization_id 
        AND user_id = auth.uid() 
        AND role IN ('owner', 'admin')
    )
  );

-- Events policies
CREATE POLICY "Anyone can view published events"
  ON public.events FOR SELECT
  USING (status = 'published');

CREATE POLICY "Org members can view all events of their organization"
  ON public.events FOR SELECT
  TO authenticated
  USING (public.is_org_member(organization_id, auth.uid()));

CREATE POLICY "Org members can create events"
  ON public.events FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_org_member(organization_id, auth.uid()) AND created_by = auth.uid()
  );

CREATE POLICY "Org members can update events"
  ON public.events FOR UPDATE
  TO authenticated
  USING (public.is_org_member(organization_id, auth.uid()));

-- Registrations policies
CREATE POLICY "Users can view their own registrations"
  ON public.registrations FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "Organizers can view registrations for their events"
  ON public.registrations FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.events e
      WHERE e.id = registrations.event_id 
        AND public.is_org_member(e.organization_id, auth.uid())
    )
  );

-- Checkins policies
CREATE POLICY "Organizers can view checkins for their events"
  ON public.event_checkins FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.registrations r
      JOIN public.events e ON e.id = r.event_id
      WHERE r.id = event_checkins.registration_id
        AND public.is_org_member(e.organization_id, auth.uid())
    )
  );

-- 9. Atomic Event Registration Function (prevents overbooking with FOR UPDATE)
CREATE OR REPLACE FUNCTION public.register_for_event(
  p_event_id UUID,
  p_user_id UUID,
  p_ticket_token_hash TEXT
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
  -- 1. Lock the event row for update to serialize capacity checks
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

  -- 5. Check if user already registered
  SELECT * INTO v_reg
  FROM public.registrations
  WHERE event_id = p_event_id AND user_id = p_user_id;

  IF FOUND THEN
    IF v_reg.status = 'registered' THEN
      RETURN QUERY SELECT v_reg.id, 'already_registered'::TEXT, 'You are already registered for this event.'::TEXT;
      RETURN;
    ELSE
      -- Reactivate cancelled registration if capacity permits
      SELECT COUNT(*) INTO v_active_count
      FROM public.registrations
      WHERE event_id = p_event_id AND status = 'registered';

      IF v_active_count >= v_event.capacity THEN
        RETURN QUERY SELECT NULL::UUID, 'capacity_reached'::TEXT, 'Event capacity has been reached.'::TEXT;
        RETURN;
      END IF;

      UPDATE public.registrations r
      SET status = 'registered',
          ticket_token_hash = p_ticket_token_hash,
          registered_at = now(),
          cancelled_at = NULL
      WHERE r.id = v_reg.id;

      RETURN QUERY SELECT v_reg.id, 'reactivated'::TEXT, 'Registration successfully reactivated.'::TEXT;
      RETURN;
    END IF;
  END IF;

  -- 6. Check active registration count against capacity
  SELECT COUNT(*) INTO v_active_count
  FROM public.registrations r
  WHERE r.event_id = p_event_id AND r.status = 'registered';

  IF v_active_count >= v_event.capacity THEN
    RETURN QUERY SELECT NULL::UUID, 'capacity_reached'::TEXT, 'Event capacity has been reached.'::TEXT;
    RETURN;
  END IF;

  -- 7. Insert new registration
  INSERT INTO public.registrations (
    event_id,
    user_id,
    ticket_token_hash,
    status,
    registered_at
  ) VALUES (
    p_event_id,
    p_user_id,
    p_ticket_token_hash,
    'registered',
    now()
  ) RETURNING id INTO v_new_id;

  RETURN QUERY SELECT v_new_id, 'registered'::TEXT, 'Registration successful.'::TEXT;
  RETURN;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 10. Atomic QR Check-in Function
CREATE OR REPLACE FUNCTION public.validate_and_checkin_ticket(
  p_event_id UUID,
  p_ticket_token_hash TEXT,
  p_checked_in_by UUID,
  p_gate_name TEXT DEFAULT NULL
)
RETURNS TABLE (
  success BOOLEAN,
  code TEXT,
  message TEXT,
  registration_id UUID,
  participant_name TEXT,
  checked_in_at TIMESTAMPTZ
) AS $$
DECLARE
  v_reg RECORD;
  v_profile RECORD;
  v_checkin RECORD;
  v_now TIMESTAMPTZ := now();
BEGIN
  -- 1. Find the registration matching the token hash
  SELECT r.* INTO v_reg
  FROM public.registrations r
  WHERE r.ticket_token_hash = p_ticket_token_hash;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, 'invalid_token'::TEXT, 'Ticket token is invalid or unrecognized.'::TEXT, NULL::UUID, NULL::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  -- 2. Confirm the registration belongs to the scanned event
  IF v_reg.event_id != p_event_id THEN
    RETURN QUERY SELECT false, 'wrong_event'::TEXT, 'This ticket is for a different event.'::TEXT, NULL::UUID, NULL::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  -- 3. Confirm active registration status
  IF v_reg.status = 'cancelled' THEN
    RETURN QUERY SELECT false, 'ticket_cancelled'::TEXT, 'This registration was cancelled.'::TEXT, NULL::UUID, NULL::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  -- 4. Check if already checked in
  SELECT c.* INTO v_checkin
  FROM public.event_checkins c
  WHERE c.registration_id = v_reg.id;

  IF FOUND THEN
    SELECT p.full_name INTO v_profile FROM public.profiles p WHERE p.id = v_reg.user_id;
    RETURN QUERY SELECT false, 'already_checked_in'::TEXT, 'Ticket was already checked in.'::TEXT, v_reg.id, v_profile.full_name, v_checkin.checked_in_at;
    RETURN;
  END IF;

  -- 5. Insert atomic check-in
  INSERT INTO public.event_checkins (
    registration_id,
    checked_in_by,
    checked_in_at,
    gate_name
  ) VALUES (
    v_reg.id,
    p_checked_in_by,
    v_now,
    p_gate_name
  );

  SELECT p.full_name INTO v_profile FROM public.profiles p WHERE p.id = v_reg.user_id;

  RETURN QUERY SELECT true, 'checked_in'::TEXT, 'Check-in confirmed.'::TEXT, v_reg.id, v_profile.full_name, v_now;
  RETURN;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
