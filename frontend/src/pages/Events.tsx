import { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { categoryOf, dayKey, lowestPrice, useEvents, type Event } from "../lib/events";
import { Blank, Deal, Empty, useTitle } from "../ui/kit";
import { SampleNote } from "../ui/Layout";
import { EventLink } from "./Home";

const WHEN = [["", "Any day"], ["today", "Today"], ["week", "Next 7 days"], ["weekend", "This weekend"]] as const;

function inTime(e: Event, when: string) {
  if (!when) return true;
  const today = new Date();
  const start = dayKey(e.startDate);
  const end = dayKey(e.endDate);
  const plus = (n: number) => dayKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() + n));
  if (when === "today") return start <= plus(0) && end >= plus(0);
  if (when === "week") return start <= plus(7) && end >= plus(0);
  const d = today.getDay();
  const sat = d === 0 ? -1 : 6 - d;
  return start <= plus(sat + 1) && end >= plus(Math.max(0, sat));
}

/** Tickets lie in heaps: this week, next week, then month by month. */
function heapOf(e: Event) {
  const now = new Date();
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const d = new Date(e.startDate);
  const week = Math.floor((d.getTime() - monday.getTime()) / 6048e5);
  if (week <= 0) return "This week";
  if (week === 1) return "Next week";
  const month = d.toLocaleDateString("en-GB", { month: "long", ...(d.getFullYear() > now.getFullYear() + 1 ? { year: "numeric" } : {}) });
  const second = new Date(monday.getTime() + 6048e5 * 2);
  return second.getMonth() === d.getMonth() && second.getDate() > 1 ? `Later in ${month}` : month;
}

export default function Events() {
  useTitle("Events");
  const { events, sample, loading } = useEvents();
  const [q, setQ] = useSearchParams();
  const get = (k: string) => q.get(k) ?? "";
  const set = (k: string, v: string) => {
    const n = new URLSearchParams(q);
    if (v) n.set(k, v);
    else n.delete(k);
    setQ(n, { replace: true, preventScrollReset: true });
  };
  const [text, city, kind, when, price] = ["q", "city", "kind", "when", "price"].map(get);
  const cities = useMemo(() => [...new Set(events.map((e) => e.venue.city))].sort(), [events]);
  const kinds = useMemo(() => [...new Set(events.map(categoryOf))].sort(), [events]);

  const found = events.filter(
    (e) =>
      (!city || e.venue.city === city) && (!kind || categoryOf(e) === kind) && (!price || lowestPrice(e) === 0) && inTime(e, when) &&
      (!text || `${e.title} ${e.venue.name} ${e.venue.city} ${categoryOf(e)} ${e.description}`.toLowerCase().includes(text.toLowerCase())),
  );
  const heaps = [...new Set(found.map(heapOf))];
  const some = !!(text || city || kind || when || price);
  const first = events[0] && dayKey(events[0].startDate);

  return (
    <>
      {sample && <SampleNote />}
      <div className="wrap pb-24 pt-8 md:pt-12">
        <h1 className="t-huge">Events</h1>
        <div className="mt-9 grid gap-4 md:grid-cols-[2fr_1fr]">
          <div className="field">
            <label htmlFor="q">Search</label>
            <input id="q" type="search" className="box" placeholder="Name, place or kind of event" value={text} onChange={(e) => set("q", e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="city">City</label>
            <select id="city" className="box" value={city} onChange={(e) => set("city", e.target.value)}>
              <option value="">All cities</option>
              {cities.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
        </div>
        <div className="mt-5 flex gap-2 overflow-x-auto py-1 md:flex-wrap" role="group" aria-label="Day">
          {WHEN.map(([v, name]) => <button key={v} className="chip" aria-pressed={when === v} onClick={() => set("when", v)}>{name}</button>)}
          <span className="mx-2 w-px shrink-0 bg-line" />
          {kinds.map((k) => <button key={k} className="chip" aria-pressed={kind === k} onClick={() => set("kind", kind === k ? "" : k)}>{k}</button>)}
          <button className="chip" aria-pressed={!!price} onClick={() => set("price", price ? "" : "free")}>Free</button>
        </div>
        <p className="mt-6 font-semibold" aria-live="polite">
          {!loading && `${found.length} ${found.length === 1 ? "event" : "events"}`}
          {some && <button className="link ml-5 min-h-11" onClick={() => setQ({}, { replace: true })}>Clear all</button>}
        </p>

        {loading ? (
          <div className="mt-10"><Blank /></div>
        ) : found.length ? (
          heaps.map((h) => (
            <section key={h} className="mt-12 border-t-2 border-ink pt-5">
              <h2 className="t-mid mb-6">{h}</h2>
              <Deal className="grid gap-x-8 gap-y-7 lg:grid-cols-2">
                {found.filter((e) => heapOf(e) === h).map((e, i) => <EventLink key={e._id} event={e} i={i} next={first} />)}
              </Deal>
            </section>
          ))
        ) : (
          <Empty title={some ? "No event fits this search" : "No events are planned yet"}>{some ? "Try another day or city, or clear the search." : "Come back soon."}</Empty>
        )}
      </div>
    </>
  );
}
