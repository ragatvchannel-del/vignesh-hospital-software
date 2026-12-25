import { formatDay } from "@/lib/dates";
import type { DayCount } from "./queries";

/** Appointments per day for a week. One series, so one colour and no legend. */
export function WeekChart({ days }: { days: DayCount[] }) {
  const highest = Math.max(...days.map((d) => d.booked), 1);
  return (
    <ol className="flex min-h-52 w-full items-stretch">
      {days.map(({ day, booked, seen }, index) => {
        const isToday = index === days.length - 1;
        const text = `${formatDay(day, { weekday: "long", day: "numeric", month: "short" })}: ${booked} booked, ${seen} seen`;
        return (
          <li key={day} tabIndex={0} className="group relative flex flex-1 flex-col items-center rounded-lg hover:bg-canvas">
            <span className="sr-only">{text}</span>
            <div aria-hidden className="flex w-full flex-1 flex-col items-center justify-end border-b border-line pt-2">
              {/* The space above and the bar share the height, so the bars fill whatever room the card has. */}
              <div style={{ flex: `${highest - booked} 1 0` }} />
              <span className="mb-1 text-sm tabular-nums">{booked}</span>
              {booked > 0 && (
                <div className="w-6 rounded-t bg-brand group-hover:bg-brand-dark" style={{ flex: `${booked} 1 0` }} />
              )}
            </div>
            <span aria-hidden className={`pt-2 text-xs ${isToday ? "font-semibold" : "text-muted"}`}>
              {isToday ? "Today" : formatDay(day, { weekday: "short" })}
            </span>
            <span
              aria-hidden
              className={`pointer-events-none absolute top-0 z-10 hidden -translate-y-full rounded bg-ink px-2 py-1 text-xs whitespace-nowrap text-surface group-hover:block group-focus-visible:block ${index < 2 ? "left-0" : index > 4 ? "right-0" : ""}`}
            >
              {text}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
