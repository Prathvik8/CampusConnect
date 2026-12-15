import { NextRequest, NextResponse } from 'next/server';
import { getVerifiedCertificate } from '@/lib/certificates';
import { createAdminClient } from '@/lib/supabase/admin';
import { getFastServerUser } from '@/lib/supabase/auth-fast';
import { extractOriginFromRequest } from '@/lib/serverUrl';

interface RouteProps {
  params: Promise<{ registrationId: string }>;
}

export async function GET(request: NextRequest, { params }: RouteProps) {
  const [{ registrationId }, user] = await Promise.all([params, getFastServerUser()]);

  if (!registrationId) {
    return NextResponse.json({ error: 'Missing registrationId parameter' }, { status: 400 });
  }

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized: Sign in required to download certificate.' }, { status: 401 });
  }

  try {
    const reqOrigin = extractOriginFromRequest(request);
    const result = await getVerifiedCertificate(registrationId, reqOrigin);

    if (!result.success || !result.pdfBuffer) {
      return NextResponse.json(
        {
          error: result.message || 'Certificate generation restricted: Attendee must have a verified check-in record.',
        },
        { status: 403 }
      );
    }

    const reg = result.registration;
    if (reg && reg.user_id !== user.id) {
      const adminClient = createAdminClient();
      const [{ data: profile }, { data: eventRow }] = await Promise.all([
        adminClient.from('profiles').select('role').eq('id', user.id).maybeSingle(),
        adminClient
          .from('events')
          .select('organization_id, created_by')
          .eq('id', reg.event_id)
          .maybeSingle(),
      ]);

      const isAdmin = profile?.role === 'admin';
      let isOrganizer = false;
      if (!isAdmin && eventRow) {
        const { data: member } = await adminClient
          .from('organization_members')
          .select('status')
          .eq('organization_id', eventRow.organization_id)
          .eq('user_id', user.id)
          .maybeSingle();
        isOrganizer =
          Boolean(member && member.status !== 'suspended') || eventRow.created_by === user.id;
      }

      if (!isAdmin && !isOrganizer) {
        return NextResponse.json(
          { error: 'Forbidden: You are not authorized to download this certificate.' },
          { status: 403 }
        );
      }
    }

    const filename = `Certificate-${result.data?.certificateCode || registrationId}.pdf`;

    return new NextResponse(Buffer.from(result.pdfBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'private, no-store',
      },
    });
  } catch (err: any) {
    console.error('Certificate generation error:', err);
    return NextResponse.json(
      { error: err?.message || 'Failed to generate certificate' },
      { status: 500 }
    );
  }
}
