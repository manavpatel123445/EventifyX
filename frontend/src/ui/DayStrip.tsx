import { useEffect, useMemo, useRef } from "react";
import { dayKey, longDate, type Event } from "../lib/events";
import { events_, isOn, plusDays } from "../lib/find";

/** The next 14 days as a strip of tear-off tickets. Press a day to see its events. */
export default function DayStrip({ events, day, onPick, onLater }: { events: Event[]; day: string; onPick: (day: string) => void; onLater?: () => void }) {
  const days = useMemo(
    () => Array.from({ length: 14 }, (_, i) => {
      const d = plusDays(i);
      const key = dayKey(d);
      return { d, key, n: events.filter((e) => isOn(e, key)).length };
    }),
    [events],
  );
  const later = events.filter((e) => dayKey(e.endDate) >= dayKey(plusDays(14))).length;
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const b = box.current;
    const on = b?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (b && on) b.scrollTo({ left: on.offsetLeft - b.clientWidth / 2 + on.clientWidth / 2, behavior: "smooth" });
  }, [day]);
  return (
    <div ref={box} className="days" role="group" aria-label="Choose a day">
      {days.map(({ d, key, n }, i) => (
        <button key={key} type="button" aria-pressed={day === key} disabled={!n} onClick={() => onPick(day === key ? "" : key)} aria-label={`${longDate(d)}, ${n ? events_(n) : "no events"}`}>
          <span>{i === 0 ? "Today" : d.toLocaleDateString("en-GB", { weekday: "short" })}</span>
          <b>{d.getDate()}</b>
          <span>{n ? events_(n) : d.toLocaleDateString("en-GB", { month: "short" })}</span>
        </button>
      ))}
      {onLater && later > 0 && <button type="button" onClick={onLater} aria-label={`Later, ${events_(later)}`}><span>Later</span><b>+</b><span>{events_(later)}</span></button>}
    </div>
  );
}
