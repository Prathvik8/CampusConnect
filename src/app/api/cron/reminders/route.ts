import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getFastServerUser } from '@/lib/supabase/auth-fast';
import { sendEventReminderEmail } from '@/lib/email';
import { formatDate } from '@/lib/utils';
import { resolveSiteUrl } from '@/lib/serverUrl';

export async function GET(request: NextRequest) {
  return handleReminders(request);
}

export async function POST(request: NextRequest) {
  return handleReminders(request);
}

async function handleReminders(request: NextRequest) {
  const adminClient = createAdminClient();
  const url = new URL(request.url);
  const targetEventId = url.searchParams.get('eventId');

  // Verify caller authorization: valid CRON_SECRET Bearer token OR authenticated admin / event club operator
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get('authorization');
  const hasValidCronSecret = Boolean(cronSecret && authHeader === `Bearer ${cronSecret}`);

  if (!hasValidCronSecret) {
    const user = await getFastServerUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized: organizer session or CRON_SECRET required.' }, { status: 401 });
    }

    const { data: prof } = await adminClient
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle();
    const role = prof?.role || (user.user_metadata?.role as string);

    if (role !== 'admin') {
      if (!targetEventId || role !== 'club') {
        return NextResponse.json({ error: 'Forbidden: organizer permissions required.' }, { status: 403 });
      }
      const { data: evAuth } = await adminClient
        .from('events')
        .select('organization_id, created_by')
        .eq('id', targetEventId)
        .maybeSingle();
      if (!evAuth) {
        return NextResponse.json({ error: 'Event not found.' }, { status: 404 });
      }
      const { data: member } = await adminClient
        .from('organization_members')
        .select('role, status')
        .eq('organization_id', evAuth.organization_id)
        .eq('user_id', user.id)
        .maybeSingle();
      if ((!member || member.status === 'suspended') && evAuth.created_by !== user.id) {
        return NextResponse.json({ error: 'Forbidden: you do not manage this event.' }, { status: 403 });
      }
    }
  }

  try {
    const now = new Date();
    const in24Hours = new Date(now.getTime() + 28 * 60 * 60 * 1000); // 24-28 hour window

    let eventsQuery = adminClient
      .from('events')
      .select('id, title, starts_at, venue, organizations(name)')
      .eq('status', 'published');

    if (targetEventId) {
      eventsQuery = eventsQuery.eq('id', targetEventId);
    } else {
      eventsQuery = eventsQuery
        .gte('starts_at', now.toISOString())
        .lte('starts_at', in24Hours.toISOString());
    }

    const { data: upcomingEvents, error: evErr } = await eventsQuery;

    if (evErr) {
      return NextResponse.json({ error: evErr.message }, { status: 500 });
    }

    if (!upcomingEvents || upcomingEvents.length === 0) {
      return NextResponse.json({
        success: true,
        message: 'No upcoming events requiring 24-hour reminders at this time.',
        remindersSent: 0,
      });
    }

    // Get auth emails mapping
    const emailMap: Record<string, string> = {};
    try {
      const { data: userData } = await adminClient.auth.admin.listUsers({ perPage: 200 });
      if (userData?.users) {
        for (const u of userData.users) {
          if (u.email) emailMap[u.id] = u.email;
        }
      }
    } catch (e) {
      console.warn('Could not list users for email mapping:', e);
    }

    const siteUrl = await resolveSiteUrl(url.origin);
    let totalSent = 0;
    const dispatchedDetails: any[] = [];

    for (const ev of upcomingEvents) {
      let registrations: any[] = [];
      const { data: regsWithReminder, error: rErr } = await adminClient
        .from('registrations')
        .select('id, user_id, status, reminder_sent_at, profiles(full_name)')
        .eq('event_id', ev.id)
        .eq('status', 'registered');

      if (rErr || !regsWithReminder) {
        const { data: regsFallback } = await adminClient
          .from('registrations')
          .select('id, user_id, status, profiles(full_name)')
          .eq('event_id', ev.id)
          .eq('status', 'registered');
        registrations = regsFallback || [];
      } else {
        registrations = regsWithReminder;
      }

      if (!registrations || registrations.length === 0) continue;

      for (const reg of registrations) {
        // Skip if reminder was already sent
        if (reg.reminder_sent_at && !targetEventId) continue;

        const profile = reg.profiles as any;
        const recipientEmail = profile?.email || emailMap[reg.user_id];
        const studentName = profile?.full_name || 'Participant';

        if (!recipientEmail) continue;

        const ticketUrl = `${siteUrl}/tickets/${reg.id}`;
        const orgName = (ev as any).organizations?.name || 'Campus Club';

        const sendResult = await sendEventReminderEmail({
          to: recipientEmail,
          studentName,
          eventTitle: ev.title,
          organizationName: orgName,
          startsAt: formatDate(ev.starts_at),
          venue: ev.venue,
          ticketUrl,
        });

        if (sendResult.success) {
          totalSent++;
          dispatchedDetails.push({
            eventId: ev.id,
            eventTitle: ev.title,
            studentEmail: recipientEmail,
            mode: sendResult.mode,
          });

          // Update reminder_sent_at
          try {
            await adminClient
              .from('registrations')
              .update({ reminder_sent_at: new Date().toISOString() })
              .eq('id', reg.id);
          } catch {
            // Ignore if column pending migration
          }
        }
      }
    }

    return NextResponse.json({
      success: true,
      remindersSent: totalSent,
      processedEvents: upcomingEvents.length,
      dispatchedDetails,
    });
  } catch (err: any) {
    console.error('Error running reminders cron:', err);
    return NextResponse.json({ error: err?.message || 'Error processing reminders' }, { status: 500 });
  }
}
