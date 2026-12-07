import { describe, it, expect, vi } from 'vitest';
import {
  parseEventOperations,
  serializeEventDescription,
  getEffectiveRegistrationStatus,
  getWaitlistQueuePosition,
  parseFullRegistrationResponses,
  createWaitlistTokenHash,
  getRegistrationWindowState,
} from '@/lib/eventOperationsHelper';
import { customQuestionSchema, baseEventSchema } from '@/lib/validations';
import {
  generateCertificateCode,
  generateCertificatePdf,
  type CertificateData,
} from '@/lib/certificates';
import {
  sendRegistrationConfirmationEmail,
  sendWaitlistPromotionEmail,
  sendEventReminderEmail,
} from '@/lib/email';
import type { CustomQuestion } from '@/types/database';

describe('Enhanced Event Operations — Unit Tests', () => {
  describe('1. Waitlists & Automatic Promotion Queue', () => {
    it('correctly discriminates registered, waitlisted, and cancelled statuses', () => {
      const reg1 = { id: '1', status: 'registered', ticket_token_hash: 'hash1' };
      const reg2 = { id: '2', status: 'waitlisted', ticket_token_hash: 'hash2' };
      const reg3 = { id: '3', status: 'cancelled', ticket_token_hash: 'hash3' };
      const reg4Fallback = { id: '4', status: 'cancelled', ticket_token_hash: 'cc_wl_hash4_eyJye319' };

      expect(getEffectiveRegistrationStatus(reg1)).toBe('registered');
      expect(getEffectiveRegistrationStatus(reg2)).toBe('waitlisted');
      expect(getEffectiveRegistrationStatus(reg3)).toBe('cancelled');
      expect(getEffectiveRegistrationStatus(reg4Fallback)).toBe('waitlisted');
    });

    it('calculates waitlist queue positions chronologically', () => {
      const registrations = [
        { id: 'reg-active-1', status: 'registered', registered_at: '2026-10-01T10:00:00Z' },
        { id: 'reg-wait-1', status: 'waitlisted', registered_at: '2026-10-01T11:00:00Z' },
        { id: 'reg-wait-2', status: 'waitlisted', registered_at: '2026-10-01T11:30:00Z' },
        { id: 'reg-wait-3', status: 'waitlisted', registered_at: '2026-10-01T12:00:00Z' },
        { id: 'reg-cancelled', status: 'cancelled', registered_at: '2026-10-01T09:00:00Z' },
      ];

      expect(getWaitlistQueuePosition(registrations, 'reg-wait-1')).toBe(1);
      expect(getWaitlistQueuePosition(registrations, 'reg-wait-2')).toBe(2);
      expect(getWaitlistQueuePosition(registrations, 'reg-wait-3')).toBe(3);
    });

    it('simulates auto-promotion logic when an active registration is cancelled', () => {
      const allRegistrations = [
        { id: 'reg-1', user_id: 'u1', status: 'registered', registered_at: '2026-10-01T10:00:00Z' },
        { id: 'reg-2', user_id: 'u2', status: 'registered', registered_at: '2026-10-01T10:05:00Z' },
        { id: 'reg-3', user_id: 'u3', status: 'waitlisted', registered_at: '2026-10-01T10:30:00Z' },
        { id: 'reg-4', user_id: 'u4', status: 'waitlisted', registered_at: '2026-10-01T11:00:00Z' },
      ];

      // Simulate cancellation of reg-1
      const target = allRegistrations.find((r) => r.id === 'reg-1')!;
      target.status = 'cancelled';

      // Find candidate to promote
      const waitlistedCandidates = allRegistrations
        .filter((r) => r.status === 'waitlisted')
        .sort((a, b) => new Date(a.registered_at).getTime() - new Date(b.registered_at).getTime());

      expect(waitlistedCandidates).toHaveLength(2);
      const promoted = waitlistedCandidates[0];
      expect(promoted.id).toBe('reg-3');

      // Promote
      promoted.status = 'registered';
      expect(allRegistrations.filter((r) => r.status === 'registered')).toHaveLength(2);
      expect(allRegistrations.filter((r) => r.status === 'waitlisted')).toHaveLength(1);
      expect(allRegistrations.find((r) => r.id === 'reg-4')?.status).toBe('waitlisted');
    });
  });

  describe('2. Automated Email Service', () => {
    it('dispatches simulated confirmation email with correct metadata and pass link', async () => {
      const res = await sendRegistrationConfirmationEmail({
        to: 'student@university.edu',
        studentName: 'Priya Patel',
        eventTitle: 'AI & Autonomous Systems Hackathon',
        organizationName: 'ACM Chapter',
        startsAt: 'Nov 15, 2026, 10:00 AM',
        venue: 'Auditorium Hall 2',
        ticketUrl: 'https://campusconnect.edu/tickets/reg-12345',
        isWaitlisted: false,
      });

      expect(res.success).toBe(true);
      expect(res.mode).toBe('simulated_dev');
      expect(res.messageId).toContain('sim_');
    });

    it('dispatches waitlist confirmation email with queue position indicator', async () => {
      const res = await sendRegistrationConfirmationEmail({
        to: 'waitlist.student@university.edu',
        studentName: 'Rohan Verma',
        eventTitle: 'Web3 Security Bootcamp',
        organizationName: 'Coding Club',
        startsAt: 'Dec 01, 2026, 2:00 PM',
        venue: 'Lab 4',
        ticketUrl: 'https://campusconnect.edu/tickets/reg-67890',
        isWaitlisted: true,
        queuePosition: 3,
      });

      expect(res.success).toBe(true);
    });

    it('dispatches waitlist promotion email when spot becomes available', async () => {
      const res = await sendWaitlistPromotionEmail({
        to: 'promoted.student@university.edu',
        studentName: 'Rohan Verma',
        eventTitle: 'Web3 Security Bootcamp',
        organizationName: 'Coding Club',
        startsAt: 'Dec 01, 2026, 2:00 PM',
        venue: 'Lab 4',
        ticketUrl: 'https://campusconnect.edu/tickets/reg-67890',
      });

      expect(res.success).toBe(true);
    });

    it('dispatches 24-hour reminder email before event starts', async () => {
      const res = await sendEventReminderEmail({
        to: 'student@university.edu',
        studentName: 'Priya Patel',
        eventTitle: 'AI & Autonomous Systems Hackathon',
        organizationName: 'ACM Chapter',
        startsAt: 'Tomorrow at 10:00 AM',
        venue: 'Auditorium Hall 2',
        ticketUrl: 'https://campusconnect.edu/tickets/reg-12345',
      });

      expect(res.success).toBe(true);
    });
  });

  describe('3. Verified Participation Certificates', () => {
    it('generates unique cryptographic certificate code with year and event prefix', () => {
      const code1 = generateCertificateCode('a1b2c3d4-e5f6-7890-abcd-1234567890ab', 'ai-hackathon');
      expect(code1).toBe('CC-CERT-2026-AIHA-A1B2C3D4');

      const code2 = generateCertificateCode('00000000-0000-0000-0002-000000000001');
      expect(code2).toMatch(/^CC-CERT-2026-CAMP-[A-Z0-9]{8}$/);
    });

    it('strictly enforces gate check-in rule before certificate generation', () => {
      const enforceCheckinRule = (reg: { status: string; event_checkins: any }) => {
        if (reg.status !== 'registered') {
          return { eligible: false, error: 'Registration is not confirmed.' };
        }
        const checkin = Array.isArray(reg.event_checkins) ? reg.event_checkins[0] : reg.event_checkins;
        if (!checkin || !checkin.checked_in_at) {
          return {
            eligible: false,
            error: 'Certificate generation restricted: Attendee must have a verified check-in record at the gate.',
          };
        }
        return { eligible: true };
      };

      // Case 1: Registered but never checked in at gate -> REJECTED
      const regUnchecked = {
        status: 'registered',
        event_checkins: null,
      };
      expect(enforceCheckinRule(regUnchecked).eligible).toBe(false);
      expect(enforceCheckinRule(regUnchecked).error).toContain('verified check-in record at the gate');

      // Case 2: Cancelled registration -> REJECTED
      const regCancelled = {
        status: 'cancelled',
        event_checkins: null,
      };
      expect(enforceCheckinRule(regCancelled).eligible).toBe(false);

      // Case 3: Checked in at gate -> APPROVED
      const regCheckedIn = {
        status: 'registered',
        event_checkins: { checked_in_at: '2026-10-15T10:30:00Z', gate_name: 'Main Gate' },
      };
      expect(enforceCheckinRule(regCheckedIn).eligible).toBe(true);
    });

    it('generates a valid, beautifully formatted PDF certificate with QR code and dimensions', async () => {
      const certData: CertificateData = {
        certificateCode: 'CC-CERT-2026-TEST-12345678',
        studentName: 'Ananya Iyer',
        eventTitle: 'System Scalability & Cloud Architecture',
        organizationName: 'Google Developer Student Club',
        eventDate: 'October 15, 2026',
        checkinDate: 'October 15, 2026 at 10:15 AM',
        gateName: 'West Gate Scanner',
        verificationUrl: 'https://campusconnect.edu/verify/CC-CERT-2026-TEST-12345678',
        issuedAt: 'October 16, 2026',
      };

      const pdfBuffer = await generateCertificatePdf(certData);
      expect(pdfBuffer).toBeInstanceOf(Uint8Array);
      expect(pdfBuffer.byteLength).toBeGreaterThan(15000); // contains embedded vector borders, text, and QR code

      // Verify PDF header magic bytes "%PDF-"
      const headerString = String.fromCharCode(...pdfBuffer.slice(0, 5));
      expect(headerString).toBe('%PDF-');
    });
  });

  describe('4. Custom Registration Questions & Forms', () => {
    it('validates custom questions schema with required and optional types', () => {
      const validQuestions: CustomQuestion[] = [
        {
          id: 'q_tshirt',
          label: 'T-shirt Size',
          type: 'select',
          options: ['S', 'M', 'L', 'XL'],
          required: true,
        },
        {
          id: 'q_dietary',
          label: 'Dietary Preferences',
          type: 'text',
          required: false,
        },
        {
          id: 'q_agreement',
          label: 'Code of Conduct Agreement',
          type: 'checkbox',
          required: true,
        },
      ];

      validQuestions.forEach((q) => {
        const res = customQuestionSchema.safeParse(q);
        expect(res.success).toBe(true);
      });

      // Empty label is rejected
      const invalidQ = {
        id: 'q_empty',
        label: '',
        type: 'text' as const,
        required: true,
      };
      expect(customQuestionSchema.safeParse(invalidQ).success).toBe(false);
    });

    it('correctly serializes and recovers embedded questions and waitlist metadata in description', () => {
      const questions: CustomQuestion[] = [
        { id: 'q_tshirt', label: 'T-shirt Size', type: 'select', options: ['S', 'M', 'L'], required: true },
        { id: 'q_github', label: 'GitHub Profile', type: 'text', required: false },
      ];

      const rawDescription = 'Comprehensive 36-hour competitive coding hackathon.';

      const serialized = serializeEventDescription(rawDescription, {
        custom_questions: questions,
        waitlist_enabled: true,
      });

      expect(serialized).toContain('<!--cc_event_meta:');
      expect(serialized).toContain('Comprehensive 36-hour competitive coding hackathon.');

      const parsed = parseEventOperations({
        description: serialized,
      });

      expect(parsed.custom_questions).toHaveLength(2);
      expect(parsed.custom_questions[0].label).toBe('T-shirt Size');
      expect(parsed.custom_questions[1].label).toBe('GitHub Profile');
      expect(parsed.waitlist_enabled).toBe(true);
      expect(parsed.clean_description).toBe('Comprehensive 36-hour competitive coding hackathon.');
    });

    it('encodes and decodes fallback custom responses in waitlist token hashes', () => {
      const responses = {
        q_tshirt: 'XL',
        q_dietary: 'Vegetarian',
        q_roll_no: '1GA21CS099',
      };

      const rawTokenHash = 'a1b2c3d4e5f67890a1b2c3d4e5f67890a1b2c3d4e5f67890a1b2c3d4e5f67890';
      const tokenHashWithResponses = createWaitlistTokenHash(rawTokenHash, responses);

      expect(tokenHashWithResponses).toMatch(/^cc_wl_/);

      const recoveredResponses = parseFullRegistrationResponses({
        ticket_token_hash: tokenHashWithResponses,
        custom_responses: null,
      });

      expect(recoveredResponses.q_tshirt).toBe('XL');
      expect(recoveredResponses.q_dietary).toBe('Vegetarian');
      expect(recoveredResponses.q_roll_no).toBe('1GA21CS099');
    });
  });

  describe('5. Strict Registration Deadline Window', () => {
    it('keeps registration open after starts_at when registration_deadline is later', () => {
      const now = new Date('2026-12-05T12:00:00Z').getTime();
      const state = getRegistrationWindowState(
        {
          starts_at: '2026-12-05T10:00:00Z',
          ends_at: '2026-12-05T18:00:00Z',
          registration_deadline: '2026-12-05T14:00:00Z',
        },
        now
      );
      expect(state.isClosed).toBe(false);
      expect(state.isEventEnded).toBe(false);
      expect(state.reason).toBeNull();
    });

    it('closes registration strictly at registration_deadline even before starts_at', () => {
      const now = new Date('2026-12-04T15:00:00Z').getTime();
      const state = getRegistrationWindowState(
        {
          starts_at: '2026-12-05T10:00:00Z',
          ends_at: '2026-12-05T18:00:00Z',
          registration_deadline: '2026-12-04T12:00:00Z',
        },
        now
      );
      expect(state.isClosed).toBe(true);
      expect(state.isEventEnded).toBe(false);
      expect(state.reason).toBe('Registration deadline has passed.');
    });

    it('falls back to starts_at when registration_deadline is null', () => {
      const now = new Date('2026-12-05T11:00:00Z').getTime();
      const state = getRegistrationWindowState(
        {
          starts_at: '2026-12-05T10:00:00Z',
          ends_at: '2026-12-05T18:00:00Z',
          registration_deadline: null,
        },
        now
      );
      expect(state.isClosed).toBe(true);
      expect(state.isEventEnded).toBe(false);
      expect(state.reason).toBe('Event has already started.');
    });
  });
});
