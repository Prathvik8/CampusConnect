-- 005_payment_integration.sql
-- Migration: Complete Razorpay Online Payment Integration for CampusConnect

-- 1. Add pricing columns to public.events
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'events' AND column_name = 'is_paid'
  ) THEN
    ALTER TABLE public.events ADD COLUMN is_paid BOOLEAN NOT NULL DEFAULT false;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'events' AND column_name = 'price'
  ) THEN
    ALTER TABLE public.events ADD COLUMN price NUMERIC(10, 2) NOT NULL DEFAULT 0.00 CHECK (price >= 0);
  END IF;
END $$;

-- 2. Add payment columns to public.registrations
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'registrations' AND column_name = 'payment_status'
  ) THEN
    ALTER TABLE public.registrations ADD COLUMN payment_status TEXT NOT NULL DEFAULT 'free';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'registrations' AND column_name = 'amount_paid'
  ) THEN
    ALTER TABLE public.registrations ADD COLUMN amount_paid NUMERIC(10, 2) NOT NULL DEFAULT 0.00;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'registrations' AND column_name = 'currency'
  ) THEN
    ALTER TABLE public.registrations ADD COLUMN currency TEXT NOT NULL DEFAULT 'INR';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'registrations' AND column_name = 'order_id'
  ) THEN
    ALTER TABLE public.registrations ADD COLUMN order_id TEXT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'registrations' AND column_name = 'payment_id'
  ) THEN
    ALTER TABLE public.registrations ADD COLUMN payment_id TEXT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'registrations' AND column_name = 'payment_signature'
  ) THEN
    ALTER TABLE public.registrations ADD COLUMN payment_signature TEXT;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'registrations' AND column_name = 'paid_at'
  ) THEN
    ALTER TABLE public.registrations ADD COLUMN paid_at TIMESTAMPTZ;
  END IF;
END $$;

-- 3. Create public.payments audit table for complete transaction tracking
CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id UUID REFERENCES public.registrations(id) ON DELETE SET NULL,
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  order_id TEXT NOT NULL,
  payment_id TEXT,
  signature TEXT,
  amount NUMERIC(10, 2) NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'authorized', 'captured', 'failed', 'refunded')),
  receipt TEXT,
  error_code TEXT,
  error_description TEXT,
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Create Indexes
CREATE INDEX IF NOT EXISTS idx_events_is_paid ON public.events(is_paid);
CREATE INDEX IF NOT EXISTS idx_registrations_payment_status ON public.registrations(payment_status);
CREATE INDEX IF NOT EXISTS idx_registrations_order_id ON public.registrations(order_id);
CREATE INDEX IF NOT EXISTS idx_registrations_payment_id ON public.registrations(payment_id);
CREATE INDEX IF NOT EXISTS idx_payments_order_id ON public.payments(order_id);
CREATE INDEX IF NOT EXISTS idx_payments_payment_id ON public.payments(payment_id);
CREATE INDEX IF NOT EXISTS idx_payments_event_id ON public.payments(event_id);
CREATE INDEX IF NOT EXISTS idx_payments_user_id ON public.payments(user_id);

-- 5. Row Level Security for Payments
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

-- Users can view their own payment transactions
DROP POLICY IF EXISTS "Users can view their own payment records" ON public.payments;
CREATE POLICY "Users can view their own payment records"
  ON public.payments FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- Event organizers and admins can view payments for their events
DROP POLICY IF EXISTS "Organizers can view payments for their events" ON public.payments;
CREATE POLICY "Organizers can view payments for their events"
  ON public.payments FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.events e
      JOIN public.organization_members om ON om.organization_id = e.organization_id
      WHERE e.id = payments.event_id AND om.user_id = auth.uid()
    )
    OR
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );
