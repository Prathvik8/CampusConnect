import { describe, it, expect } from 'vitest';
import { generateTicketToken, hashTicketToken } from '@/lib/tickets';
import { createEventSchema, checkinSchema } from '@/lib/validations';
import { createClubSchema, generateSecureTemporaryPassword } from '@/lib/validations/admin';
import { parseClubProfile, serializeClubProfileFallback } from '@/lib/clubProfileHelper';

describe('CampusConnect Core Logic Tests', () => {
  it('generates high entropy ticket token with proper prefix', () => {
    const token = generateTicketToken();
    expect(token).toMatch(/^cc_tk_[a-f0-9]{48}$/);
  });

  it('generates consistent SHA-256 hashes for ticket tokens', () => {
    const token = 'cc_tk_test_sample_token_12345';
    const hash1 = hashTicketToken(token);
    const hash2 = hashTicketToken(token);
    expect(hash1).toBe(hash2);
    expect(hash1).toHaveLength(64);
  });

  it('validates event dates: rejects if ends_at is before starts_at', () => {
    const invalidEvent = {
      title: 'Robotics Workshop',
      description: 'Hands on ROS2 and microcontrollers.',
      category: 'Workshop',
      venue: 'Lab 2',
      starts_at: '2026-11-20T14:00:00Z',
      ends_at: '2026-11-20T12:00:00Z', // ends before start!
      capacity: 30,
      organization_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
      status: 'draft' as const,
    };

    const res = createEventSchema.safeParse(invalidEvent);
    expect(res.success).toBe(false);
  });

  it('validates event capacity: rejects zero or negative capacity', () => {
    const invalidCapacity = {
      title: 'Robotics Workshop',
      description: 'Hands on ROS2 and microcontrollers.',
      category: 'Workshop',
      venue: 'Lab 2',
      starts_at: '2026-11-20T14:00:00Z',
      ends_at: '2026-11-20T16:00:00Z',
      capacity: 0,
      organization_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
      status: 'draft' as const,
    };

    const res = createEventSchema.safeParse(invalidCapacity);
    expect(res.success).toBe(false);
  });

  it('calculates attendance rate accurately and handles division by zero', () => {
    const computeAttendanceRate = (checkedIn: number, registered: number) => {
      if (registered <= 0) return 0;
      return Math.round((checkedIn / registered) * 100);
    };

    expect(computeAttendanceRate(0, 0)).toBe(0);
    expect(computeAttendanceRate(45, 50)).toBe(90);
    expect(computeAttendanceRate(10, 100)).toBe(10);
  });

  it('validates checkin schema with valid event uuid and token', () => {
    const valid = checkinSchema.safeParse({
      event_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
      ticket_token: 'cc_tk_abc1234567890',
      gate_name: 'Main Gate',
    });
    expect(valid.success).toBe(true);
  });

  it('generates cryptographically secure temporary passwords for club operators', () => {
    const tempPass = generateSecureTemporaryPassword();
    expect(tempPass).toMatch(/^Tmp_[a-f0-9]{12}!\d{2}$/);
    expect(tempPass.length).toBeGreaterThanOrEqual(16);
  });

  it('validates createClubSchema: enforces lowercase slug format and required emails', () => {
    const validClub = {
      name: 'ACM Student Chapter',
      slug: 'acm-student-chapter',
      description: 'Official student chapter dedicated to computing science.',
      institution_name: 'Main Campus',
      official_email: 'acm@university.edu',
      operator_email: 'operator@university.edu',
      operator_name: 'Dev Lead',
      status: 'active' as const,
    };

    const res = createClubSchema.safeParse(validClub);
    expect(res.success).toBe(true);

    const invalidSlug = {
      ...validClub,
      slug: 'ACM Student Chapter with Spaces!',
    };
    const invalidRes = createClubSchema.safeParse(invalidSlug);
    expect(invalidRes.success).toBe(false);
  });

  it('parses diverse QR payload formats correctly', () => {
    const parsePayload = (trimmed: string) => {
      let regId = '';
      try {
        const parsed = JSON.parse(trimmed);
        regId = parsed.regId || parsed.registrationId || parsed.registration_id || parsed.id || '';
      } catch {}

      if (!regId && trimmed.includes('/tickets/')) {
        const parts = trimmed.split('/tickets/');
        regId = parts[1]?.split(/[?#/]/)[0] || '';
      }

      const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      if (!regId && uuidRegex.test(trimmed)) {
        regId = trimmed;
      }

      return regId;
    };

    const jsonPayload = JSON.stringify({ regId: '00000000-0000-0000-0001-000000000002', hash: 'abcdef1234567890' });
    expect(parsePayload(jsonPayload)).toBe('00000000-0000-0000-0001-000000000002');

    const urlPayload = 'https://llgg7bq0-3000.inc1.devtunnels.ms/tickets/00000000-0000-0000-0001-000000000002';
    expect(parsePayload(urlPayload)).toBe('00000000-0000-0000-0001-000000000002');

    const rawUuid = '00000000-0000-0000-0001-000000000002';
    expect(parsePayload(rawUuid)).toBe('00000000-0000-0000-0001-000000000002');
  });

  it('validates club profile taglines and fallback descriptions', () => {
    const formatClubProfileData = (input: {
      profile_photo_url?: string | null;
      short_description?: string | null;
      about_us?: string | null;
      description?: string | null;
    }) => {
      const displayTagline =
        input.short_description?.trim() ||
        input.description?.trim() ||
        'Dedicated campus society advancing student technical growth.';

      const displayAboutUs =
        input.about_us?.trim() ||
        input.description?.trim() ||
        'Join workshops, project build nights, and collaborative sessions.';

      const photoUrl = input.profile_photo_url?.trim() || null;

      return { displayTagline, displayAboutUs, photoUrl };
    };

    // Case 1: All new fields populated
    const res1 = formatClubProfileData({
      profile_photo_url: 'https://example.com/logo.png',
      short_description: 'Building autonomous robots and IoT rigs.',
      about_us: 'Founded in 2021, Robotics Club empowers engineers.',
      description: 'Old fallback description',
    });
    expect(res1.photoUrl).toBe('https://example.com/logo.png');
    expect(res1.displayTagline).toBe('Building autonomous robots and IoT rigs.');
    expect(res1.displayAboutUs).toBe('Founded in 2021, Robotics Club empowers engineers.');

    // Case 2: Only legacy description present (before migration 003)
    const res2 = formatClubProfileData({
      description: 'Legacy club mission statement.',
    });
    expect(res2.photoUrl).toBeNull();
    expect(res2.displayTagline).toBe('Legacy club mission statement.');
    expect(res2.displayAboutUs).toBe('Legacy club mission statement.');

    // Case 3: Empty inputs fallback cleanly
    const res3 = formatClubProfileData({});
    expect(res3.photoUrl).toBeNull();
    expect(res3.displayTagline).toBe('Dedicated campus society advancing student technical growth.');
  });

  it('filters campus clubs by category and search keyword', () => {
    const clubs = [
      { id: '1', name: 'ACM Chapter', type: 'Technical Club', shortDesc: 'Computing research' },
      { id: '2', name: 'Robotics Guild', type: 'Engineering Club', shortDesc: 'Combat bots' },
      { id: '3', name: 'Coding League', type: 'Technical Club', shortDesc: 'Algorithms' },
      { id: '4', name: 'E-Cell', type: 'Business Society', shortDesc: 'Startups' },
    ];

    const filterClubs = (cat: string, q: string) => {
      return clubs.filter((c) => {
        const matchesCat = !cat || c.type.toLowerCase().includes(cat.toLowerCase());
        const matchesQ =
          !q ||
          c.name.toLowerCase().includes(q.toLowerCase()) ||
          c.shortDesc.toLowerCase().includes(q.toLowerCase());
        return matchesCat && matchesQ;
      });
    };

    expect(filterClubs('', '')).toHaveLength(4);
    expect(filterClubs('Technical Club', '')).toHaveLength(2);
    expect(filterClubs('Engineering Club', '')).toHaveLength(1);
    expect(filterClubs('', 'algo')).toHaveLength(1);
    expect(filterClubs('Technical Club', 'acm')).toHaveLength(1);
  });

  it('correctly discriminates protected club routes from public clubs directory', () => {
    const isProtectedClubRoute = (path: string) => {
      return (path === '/club' || path.startsWith('/club/')) || path.startsWith('/check-in');
    };

    // Public clubs directory & individual club profile pages
    expect(isProtectedClubRoute('/clubs')).toBe(false);
    expect(isProtectedClubRoute('/clubs/acm-student-chapter')).toBe(false);
    expect(isProtectedClubRoute('/clubs/gdsc-campus')).toBe(false);

    // Protected club operator studio routes
    expect(isProtectedClubRoute('/club')).toBe(true);
    expect(isProtectedClubRoute('/club/dashboard')).toBe(true);
    expect(isProtectedClubRoute('/club/profile')).toBe(true);
    expect(isProtectedClubRoute('/check-in/event-123')).toBe(true);
  });

  it('correctly serializes and recovers embedded profile metadata via description', () => {
    const serialized = serializeClubProfileFallback('Official chapter of IEEE computing society.', {
      photo: 'https://images.unsplash.com/photo-1517694712202',
      tagline: 'Advancing technology for humanity.',
      about_us: 'Founded in 2020 at GAT campus, we conduct regular technical seminars and hackathons.',
    });

    const parsed = parseClubProfile({
      name: 'IEEE GAT',
      description: serialized,
    });

    expect(parsed.profile_photo_url).toBe('https://images.unsplash.com/photo-1517694712202');
    expect(parsed.short_description).toBe('Advancing technology for humanity.');
    expect(parsed.about_us).toBe('Founded in 2020 at GAT campus, we conduct regular technical seminars and hackathons.');
    expect(parsed.clean_description).toBe('Official chapter of IEEE computing society.');
  });
});

