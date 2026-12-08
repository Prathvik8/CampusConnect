import Link from 'next/link';
import { Calendar, MapPin, Users, ArrowUpRight } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { formatShortDate, formatTime, stripHtmlCommentMeta } from '@/lib/utils';
import { parseEventOperations } from '@/lib/eventOperationsHelper';
import type { Event } from '@/types/database';

interface EventCardProps {
  event: Event & {
    organizations?: { name: string; slug: string } | null;
    registrations_count?: number;
  };
  nowIso?: string;
}

export function EventCard({ event, nowIso }: EventCardProps) {
  const referenceMs = nowIso ? new Date(nowIso).getTime() : 0;
  const isPast = referenceMs > 0 ? new Date(event.ends_at).getTime() < referenceMs : false;
  const seatsLeft = Math.max(0, event.capacity - (event.registrations_count || 0));
  const description = stripHtmlCommentMeta(event.description);
  const { is_paid: isPaid, price } = parseEventOperations(event);

  return (
    <article className="group relative flex flex-col justify-between border border-[#E5E4DF] bg-white rounded-[6px] p-5 hover:border-[#3457D5]/40 transition-all shadow-[0_1px_3px_rgba(0,0,0,0.02)] overflow-hidden">
      <div>
        {event.poster_path && (
          <div className="-mx-5 -mt-5 mb-4 h-40 overflow-hidden bg-[#F7F6F2] border-b border-[#E5E4DF]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={event.poster_path}
              alt={event.title}
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
            />
          </div>
        )}
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-1.5 flex-wrap">
            <Badge variant="outline">{event.category}</Badge>
            {isPaid ? (
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-[4px] bg-[#E8F5EE] text-[#287A54] border border-[#B7E2CD]">
                ₹{price}
              </span>
            ) : (
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-[4px] bg-[#F7F6F2] text-[#686C75] border border-[#E5E4DF]">
                Free
              </span>
            )}
          </div>
          {event.organizations?.name && (
            <Link
              href={`/clubs/${event.organizations.slug || ''}`}
              className="relative z-10 text-xs text-[#686C75] hover:text-[#3457D5] hover:underline truncate max-w-[150px] transition-colors"
            >
              {event.organizations.name}
            </Link>
          )}
        </div>

        <h3 className="font-semibold text-lg text-[#191B20] group-hover:text-[#3457D5] transition-colors leading-snug line-clamp-2 mb-2">
          <Link href={`/events/${event.slug}`} className="focus:outline-none">
            <span className="absolute inset-0" aria-hidden="true" />
            {event.title}
          </Link>
        </h3>

        <p className="text-sm text-[#686C75] line-clamp-2 mb-4 leading-relaxed">
          {description}
        </p>
      </div>

      <div className="pt-4 border-t border-[#E5E4DF]/70 space-y-2 text-xs text-[#686C75]">
        <div className="flex items-center gap-2">
          <Calendar className="w-3.5 h-3.5 text-[#3457D5] shrink-0" />
          <span>
            {formatShortDate(event.starts_at)} • {formatTime(event.starts_at)}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MapPin className="w-3.5 h-3.5 text-[#686C75] shrink-0" />
            <span className="truncate max-w-[170px]">{event.venue}</span>
          </div>

          <div className="flex items-center gap-1 font-medium">
            <Users className="w-3.5 h-3.5" />
            <span className={seatsLeft <= 5 && seatsLeft > 0 ? 'text-[#A96818]' : ''}>
              {isPast ? 'Ended' : seatsLeft <= 0 ? 'Full' : `${seatsLeft} seats left`}
            </span>
          </div>
        </div>
      </div>
    </article>
  );
}
