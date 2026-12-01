import { NextRequest, NextResponse } from 'next/server';
import { getVerifiedCertificate } from '@/lib/certificates';

interface RouteProps {
  params: Promise<{ registrationId: string }>;
}

export async function GET(request: NextRequest, { params }: RouteProps) {
  const { registrationId } = await params;

  if (!registrationId) {
    return NextResponse.json({ error: 'Missing registrationId parameter' }, { status: 400 });
  }

  try {
    const result = await getVerifiedCertificate(registrationId);

    if (!result.success || !result.pdfBuffer) {
      return NextResponse.json(
        {
          error: result.message || 'Certificate generation restricted: Attendee must have a verified check-in record.',
        },
        { status: 403 }
      );
    }

    const filename = `Certificate-${result.data?.certificateCode || registrationId}.pdf`;

    return new NextResponse(Buffer.from(result.pdfBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'public, max-age=3600',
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
