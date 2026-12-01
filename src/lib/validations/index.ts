import { z } from 'zod';

const uuidRegex = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export const customQuestionSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1, 'Question label cannot be empty').max(100),
  type: z.enum(['text', 'select', 'textarea', 'checkbox']),
  options: z.array(z.string()).optional(),
  required: z.boolean().default(false),
});

export const baseEventSchema = z.object({
  title: z.string().min(3, 'Title must be at least 3 characters').max(120),
  description: z.string().min(10, 'Description must be at least 10 characters'),
  category: z.string().min(2, 'Category is required'),
  venue: z.string().min(2, 'Venue is required'),
  starts_at: z.string().refine((val) => !isNaN(Date.parse(val)), 'Valid start date/time is required'),
  ends_at: z.string().refine((val) => !isNaN(Date.parse(val)), 'Valid end date/time is required'),
  registration_deadline: z.string().optional().nullable().transform((v) => (v && v.trim() !== '' ? v : null)),
  capacity: z.coerce.number().int().min(1, 'Capacity must be at least 1 seat'),
  organization_id: z.string().regex(uuidRegex, 'Valid organization ID is required'),
  status: z.enum(['draft', 'published', 'cancelled', 'completed']).default('draft'),
  poster_path: z.string().optional().nullable().transform((v) => (v && v.trim() !== '' ? v : null)),
  custom_questions: z.array(customQuestionSchema).optional().default([]),
  waitlist_enabled: z.boolean().optional().default(true),
  is_paid: z.boolean().optional().default(false),
  price: z.coerce.number().min(0, 'Registration fee cannot be negative').default(0),
  refund_policy_type: z.enum(['full', 'partial', 'no_refund', 'time_based']).optional().default('full'),
  refund_percentage: z.coerce.number().min(0).max(100).default(100),
  cancellation_deadline_hours: z.coerce.number().min(0).default(24),
  refund_policy_rules: z.array(z.object({ hours_before: z.number(), percentage: z.number() })).optional().default([]),
  refund_policy_description: z.string().optional().nullable(),
});

export const createEventSchema = baseEventSchema.refine((data) => {
  const start = new Date(data.starts_at).getTime();
  const end = new Date(data.ends_at).getTime();
  return end > start;
}, {
  message: 'Event end time must be after the start time',
  path: ['ends_at'],
});

export const updateEventSchema = baseEventSchema.extend({
  organization_id: z.string().regex(uuidRegex).optional(),
}).refine((data) => {
  if (data.starts_at && data.ends_at) {
    return new Date(data.ends_at).getTime() > new Date(data.starts_at).getTime();
  }
  return true;
}, {
  message: 'Event end time must be after the start time',
  path: ['ends_at'],
});

export const checkinSchema = z.object({
  event_id: z.string().regex(uuidRegex, 'Invalid event ID'),
  ticket_token: z.string().min(10, 'Invalid ticket token format'),
  gate_name: z.string().optional().default('Main Gate'),
});

export const registrationSchema = z.object({
  event_id: z.string().regex(uuidRegex, 'Invalid event ID'),
  custom_responses: z.record(z.string(), z.any()).optional().default({}),
});

export const certificateVerificationSchema = z.object({
  code: z.string().min(4, 'Certificate code is required'),
});

export const organizationSchema = z.object({
  name: z.string().min(3, 'Name must be at least 3 characters'),
  slug: z.string().min(3, 'Slug must be at least 3 characters').regex(/^[a-z0-9-]+$/, 'Slug must be lowercase alphanumeric with hyphens'),
  description: z.string().optional(),
  organization_type: z.string().optional(),
});
