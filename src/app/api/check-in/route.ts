import { NextResponse } from 'next/server';
import { processTicketCheckinAction } from '@/lib/actions/checkin';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { eventId, rawTicketPayload, gateName } = body;

    if (!eventId || !rawTicketPayload) {
      return NextResponse.json(
        {
          success: false,
          code: 'bad_request',
          message: 'Both eventId and rawTicketPayload are required.',
        },
        { status: 400 }
      );
    }

    const result = await processTicketCheckinAction(
      eventId,
      rawTicketPayload,
      gateName || 'Main Gate'
    );

    return NextResponse.json(result);
  } catch (err: any) {
    console.error('API checkin exception:', err);
    return NextResponse.json(
      {
        success: false,
        code: 'internal_error',
        message: err?.message || 'Check-in request failed unexpectedly.',
      },
      { status: 500 }
    );
  }
}
