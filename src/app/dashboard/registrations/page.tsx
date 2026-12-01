import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { formatDate } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import Link from 'next/link';
import { Calendar, QrCode, Award } from 'lucide-react';
import { getEffectiveRegistrationStatus } from '@/lib/eventOperationsHelper';

export default async function StudentRegistrationsPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login?next=/dashboard/registrations');
  }

  // Fetch registrations belonging to this student
  const { data: registrations } = await supabase
    .from('registrations')
    .select(`
      *,
      events (
        id,
        title,
        slug,
        category,
        venue,
        starts_at,
        organizations (name)
      ),
      event_checkins (
        checked_in_at
      )
    `)
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12 space-y-8">
      <div className="border-b border-[#E5E4DF] pb-5">
        <h1 className="text-3xl font-serif font-bold text-[#191B20]">
          My Event Passes
        </h1>
        <p className="text-sm text-[#686C75] mt-1">
          Admission tickets, waitlist status, and check-in confirmation records for your campus registrations.
        </p>
      </div>

      {registrations && registrations.length > 0 ? (
        <div className="space-y-4">
          {registrations.map((reg) => {
            const event = (reg as any).events;
            const checkin = Array.isArray((reg as any).event_checkins)
              ? (reg as any).event_checkins[0]
              : (reg as any).event_checkins;
            const effStatus = getEffectiveRegistrationStatus(reg);
            const isWaitlisted = effStatus === 'waitlisted';
            const isCancelled = effStatus === 'cancelled';
            const isCheckedIn = Boolean(checkin);

            return (
              <div
                key={reg.id}
                className="bg-white border border-[#E5E4DF] rounded-[6px] p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <Badge variant="outline">{event?.category}</Badge>
                    <span className="text-xs text-[#686C75]">
                      {event?.organizations?.name || 'Club'}
                    </span>
                    <Badge
                      variant={
                        isCancelled
                          ? 'error'
                          : isWaitlisted
                          ? 'warning'
                          : isCheckedIn
                          ? 'success'
                          : 'default'
                      }
                    >
                      {isCancelled
                        ? 'Cancelled'
                        : isWaitlisted
                        ? 'Waitlisted'
                        : isCheckedIn
                        ? 'Attended'
                        : 'Confirmed'}
                    </Badge>
                  </div>
                  <h3 className="text-base font-semibold text-[#191B20]">
                    {event?.title}
                  </h3>
                  <p className="text-xs text-[#686C75] flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[#3457D5]" />
                    {event && formatDate(event.starts_at)} • {event?.venue}
                  </p>
                  {isCheckedIn && (
                    <div className="pt-1">
                      <a
                        href={`/api/certificates/${reg.id}`}
                        download
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-[#287A54] bg-[#E8F5EE] border border-[#B7E2CD] hover:bg-[#D5EFE2] px-2 py-0.5 rounded transition-colors"
                      >
                        <Award className="w-3 h-3 text-[#A96818]" />
                        Download Verified Certificate
                      </a>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-3 w-full sm:w-auto">
                  <Link
                    href={`/tickets/${reg.id}`}
                    className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold uppercase tracking-wider bg-[#3457D5] hover:bg-[#2643AA] text-white px-3.5 py-2 rounded-[4px] transition-colors w-full sm:w-auto"
                  >
                    <QrCode className="w-3.5 h-3.5" /> View Pass
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-white border border-dashed border-[#E5E4DF] rounded-[6px] p-12 text-center space-y-3">
          <p className="text-sm font-medium text-[#191B20]">No event passes found</p>
          <p className="text-xs text-[#686C75] max-w-sm mx-auto">
            You have not registered for any upcoming campus events yet.
          </p>
          <Link
            href="/events"
            className="inline-flex items-center text-xs font-semibold uppercase tracking-wider text-[#3457D5] hover:underline"
          >
            Browse event directory &rarr;
          </Link>
        </div>
      )}
    </div>
  );
}
