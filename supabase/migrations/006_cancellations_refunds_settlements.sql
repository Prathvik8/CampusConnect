-- 006_cancellations_refunds_settlements.sql
-- Migration: Complete Cancellation, Refund, UPI Details, Club Settlements & Financial Analytics

-- 1. Add Refund Policy columns to public.events
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'events' AND column_name = 'refund_policy_type'
  ) THEN
    ALTER TABLE public.events ADD COLUMN refund_policy_type TEXT NOT NULL DEFAULT 'full';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'events' AND column_name = 'refund_percentage'
  ) THEN
    ALTER TABLE public.events ADD COLUMN refund_percentage NUMERIC(5, 2) NOT NULL DEFAULT 100.00;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'events' AND column_name = 'cancellation_deadline_hours'
  ) THEN
    ALTER TABLE public.events ADD COLUMN cancellation_deadline_hours INTEGER NOT NULL DEFAULT 24;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'events' AND column_name = 'refund_policy_rules'
  ) THEN
    ALTER TABLE public.events ADD COLUMN refund_policy_rules JSONB DEFAULT '[]'::jsonb;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'events' AND column_name = 'refund_policy_description'
  ) THEN
    ALTER TABLE public.events ADD COLUMN refund_policy_description TEXT;
  END IF;
END $$;

-- 2. Add Refund and Cancellation tracking columns to public.registrations
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'registrations' AND column_name = 'refund_policy_snapshot'
  ) THEN
    ALTER TABLE public.registrations ADD COLUMN refund_policy_snapshot JSONB;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'registrations' AND column_name = 'refund_status'
  ) THEN
    ALTER TABLE public.registrations ADD COLUMN refund_status TEXT NOT NULL DEFAULT 'none';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'registrations' AND column_name = 'refund_amount'
  ) THEN
    ALTER TABLE public.registrations ADD COLUMN refund_amount NUMERIC(10, 2) NOT NULL DEFAULT 0.00;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'registrations' AND column_name = 'refund_id'
  ) THEN
    ALTER TABLE public.registrations ADD COLUMN refund_id TEXT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'registrations' AND column_name = 'refunded_at'
  ) THEN
    ALTER TABLE public.registrations ADD COLUMN refunded_at TIMESTAMPTZ;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'registrations' AND column_name = 'cancellation_reason'
  ) THEN
    ALTER TABLE public.registrations ADD COLUMN cancellation_reason TEXT;
  END IF;
END $$;

-- 3. Create public.refunds table for immutable audit ledger of all refunds
CREATE TABLE IF NOT EXISTS public.refunds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id UUID REFERENCES public.registrations(id) ON DELETE SET NULL,
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount NUMERIC(10, 2) NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  refund_id TEXT,
  payment_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'successful', 'failed', 'not_eligible')),
  reason TEXT,
  error_message TEXT,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Create public.club_upi_details table
CREATE TABLE IF NOT EXISTS public.club_upi_details (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  upi_id TEXT NOT NULL,
  account_holder_name TEXT NOT NULL,
  bank_name TEXT,
  status TEXT NOT NULL DEFAULT 'pending_verification' CHECK (status IN ('pending_verification', 'verified', 'rejected')),
  rejection_reason TEXT,
  submitted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  verified_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. Create public.club_settlements table
CREATE TABLE IF NOT EXISTS public.club_settlements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  event_id UUID REFERENCES public.events(id) ON DELETE SET NULL,
  total_collected NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  total_refunded NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  platform_fee NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  net_payable NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
  upi_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'failed')),
  utr_number TEXT,
  notes TEXT,
  settled_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  settled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. Indexes
CREATE INDEX IF NOT EXISTS idx_registrations_refund_status ON public.registrations(refund_status);
CREATE INDEX IF NOT EXISTS idx_registrations_refund_id ON public.registrations(refund_id);
CREATE INDEX IF NOT EXISTS idx_refunds_event_id ON public.refunds(event_id);
CREATE INDEX IF NOT EXISTS idx_refunds_registration_id ON public.refunds(registration_id);
CREATE INDEX IF NOT EXISTS idx_refunds_status ON public.refunds(status);
CREATE INDEX IF NOT EXISTS idx_club_upi_org ON public.club_upi_details(organization_id);
CREATE INDEX IF NOT EXISTS idx_club_settlements_org ON public.club_settlements(organization_id);
CREATE INDEX IF NOT EXISTS idx_club_settlements_status ON public.club_settlements(status);

-- 7. RLS Configuration
ALTER TABLE public.refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_upi_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.club_settlements ENABLE ROW LEVEL SECURITY;

-- Admins full access
CREATE POLICY "Admins full access to refunds" ON public.refunds
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')
  );

CREATE POLICY "Admins full access to club_upi_details" ON public.club_upi_details
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')
  );

CREATE POLICY "Admins full access to club_settlements" ON public.club_settlements
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')
  );

-- Club members access their own organization's records
CREATE POLICY "Club organizers can view their refunds" ON public.refunds
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.events e
      JOIN public.organization_members om ON om.organization_id = e.organization_id
      WHERE e.id = refunds.event_id AND om.user_id = auth.uid()
    )
  );

CREATE POLICY "Club organizers can manage their club UPI" ON public.club_upi_details
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.organization_members om
      WHERE om.organization_id = club_upi_details.organization_id AND om.user_id = auth.uid()
    )
  );

CREATE POLICY "Club organizers can view their settlements" ON public.club_settlements
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.organization_members om
      WHERE om.organization_id = club_settlements.organization_id AND om.user_id = auth.uid()
    )
  );

-- Participants can view their own refunds
CREATE POLICY "Participants view their refunds" ON public.refunds
  FOR SELECT USING (user_id = auth.uid());
