import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getFastServerUser } from '@/lib/supabase/auth-fast';
import { getSchemaCapabilities } from '@/lib/supabase/schemaCache';
import { getAuthEmailMap } from '@/lib/supabase/emailCache';
import {
  parseEventOperations,
  parseFullRegistrationResponses,
  getEffectiveRegistrationStatus,
} from '@/lib/eventOperationsHelper';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ eventId: string }> }
) {
  const [{ eventId }, user] = await Promise.all([params, getFastServerUser()]);

  if (!user) {
    return new NextResponse('Unauthorized', { status: 401 });
  }

  const adminClient = createAdminClient();
  const caps = await getSchemaCapabilities(adminClient);

  const eventCols = caps.hasCustomQuestions
    ? 'id, title, organization_id, created_by, description, custom_questions'
    : 'id, title, organization_id, created_by, description';

  const [{ data: event, error: eventErr }, { data: profile }] = await Promise.all([
    (adminClient as any).from('events').select(eventCols).eq('id', eventId).single(),
    adminClient.from('profiles').select('role').eq('id', user.id).maybeSingle(),
  ]);

  if (eventErr || !event) {
    return new NextResponse('Event not found', { status: 404 });
  }

  const ev = event as any;
  const isAdmin = profile?.role === 'admin';
  const regCols = caps.hasCustomResponses
    ? 'id, registered_at, status, ticket_token_hash, custom_responses, user_id, profiles (full_name), event_checkins (checked_in_at, gate_name)'
    : 'id, registered_at, status, ticket_token_hash, user_id, profiles (full_name), event_checkins (checked_in_at, gate_name)';

  const [memberRes, regRes, emailMap] = await Promise.all([
    !isAdmin
      ? adminClient
          .from('organization_members')
          .select('role, status')
          .eq('organization_id', ev.organization_id)
          .eq('user_id', user.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    adminClient.from('registrations').select(regCols).eq('event_id', eventId),
    getAuthEmailMap(adminClient, 250),
  ]);

  const isMember = Boolean(memberRes.data && memberRes.data.status !== 'suspended');
  if (!isAdmin && !isMember && ev.created_by !== user.id) {
    return new NextResponse('Forbidden: You are not authorized to export roster for this club.', { status: 403 });
  }

  const { custom_questions } = parseEventOperations(ev);
  const registrations: any[] = (regRes.data as any[]) || [];

  // Header row
  const header = [
    'Registration ID',
    'Participant Name',
    'Email',
    'Status',
    'Registered At',
    'Checked In At',
    'Gate Name',
    ...custom_questions.map((q) => q.label),
  ];

  const rows = [header];

  registrations?.forEach((reg: any) => {
    const effStatus = getEffectiveRegistrationStatus(reg);
    const checkin = Array.isArray(reg.event_checkins) ? reg.event_checkins[0] : reg.event_checkins;
    const userEmail = reg.profiles?.email || emailMap[reg.user_id] || '';
    const responses = parseFullRegistrationResponses(reg);

    const customAnswerCols = custom_questions.map((q) => {
      const val = responses[q.id];
      return val !== undefined && val !== null ? String(val) : '';
    });

    rows.push([
      reg.id,
      reg.profiles?.full_name || 'Student Member',
      userEmail,
      effStatus,
      reg.registered_at,
      checkin?.checked_in_at || 'Not Checked In',
      checkin?.gate_name || 'N/A',
      ...customAnswerCols,
    ]);
  });

  const sanitizeCsvCell = (value: unknown) => {
    const raw = String(value ?? '');
    const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    return `"${neutralized.replace(/"/g, '""')}"`;
  };

  const csvContent = rows
    .map((row) => row.map((cell) => sanitizeCsvCell(cell)).join(','))
    .join('\n');

  return new NextResponse(csvContent, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="attendance-${ev.id.substring(0, 8)}.csv"`,
    },
  });
}
