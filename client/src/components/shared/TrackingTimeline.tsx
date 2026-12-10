import { CheckCircle2, Clock, MapPin } from 'lucide-react';
import { TrackingEvent } from '../../types';
import { StatusBadge } from './StatusBadge';

export function TrackingTimeline({ events }: { events: TrackingEvent[] }) {
  if (!events || events.length === 0) {
    return <p className="text-sm text-muted-foreground">No tracking events recorded yet.</p>;
  }

  return (
    <div className="relative pl-6 space-y-6 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-border">
      {events.map((ev, index) => {
        const isLast = index === events.length - 1;
        return (
          <div key={ev.id} className="relative">
            <span
              className={`absolute -left-6 top-1 flex h-5 w-5 items-center justify-center rounded-full border-2 ${
                isLast
                  ? 'border-[#22C55E] bg-[#22C55E] text-white dark:border-[#A3E635] dark:bg-[#A3E635] dark:text-[#101814]'
                  : 'border-border bg-card text-muted-foreground'
              }`}
            >
              {isLast ? <CheckCircle2 className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
            </span>
            <div className="rounded-xl border border-border bg-card/60 p-3.5 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <StatusBadge status={ev.newStatus} />
                <span className="text-xs text-muted-foreground">
                  {new Date(ev.createdAt).toLocaleString()}
                </span>
              </div>
              {ev.remarks && <p className="text-sm text-foreground">{ev.remarks}</p>}
              <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
                {ev.location && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3 w-3" />
                    {ev.location}
                  </span>
                )}
                {ev.actor && (
                  <span>
                    Verified by {ev.actor.fullName} ({ev.actor.role})
                  </span>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
