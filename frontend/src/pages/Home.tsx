import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { categoryOf, dayKey, eventPath, isSoldOut, longDate, lowestPrice, useEvents, type Event } from "../lib/events";
import { faceOf, Ticket, toneOf } from "../ticket/Ticket";
import { Deal, nth, useTitle } from "../ui/kit";
import { SampleNote } from "../ui/Layout";

const Stage = lazy(() => import("../ticket/Stage"));

const STEPS = [
  ["Pick your night.", "Look by day, by city, or by the money you have. The price you see is the price you pay."],
  ["Pay once.", "Pay by card with Stripe. Then your QR code is printed on your ticket."],
  ["Walk in.", "Show the QR code at the door. The big part of the ticket is yours to keep."],
];

export default function Home() {
  useTitle("");
  const { events, sample, loading } = useEvents();
  const go = useNavigate();
  const show = useRef<HTMLDivElement>(null);
  const progress = useRef(0);
  const [turn, setTurn] = useState(0);
  const [front, setFront] = useState(0);
  const [flat, setFlat] = useState(false);

  const open = useMemo(() => events.filter((e) => !isSoldOut(e)), [events]);
  const top = open.slice(0, 4);
  const faces = useMemo(() => top.map((e, i) => faceOf(e, i % 2 ? "paper" : "red")), [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const first = events[0] && dayKey(events[0].startDate);

  useEffect(() => {
    const onScroll = () => {
      const b = show.current?.getBoundingClientRect();
      if (b) progress.current = Math.min(3, Math.max(0, (-b.top / (b.height - innerHeight)) * 3));
    };
    onScroll();
    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("resize", onScroll);
    return () => {
      removeEventListener("scroll", onScroll);
      removeEventListener("resize", onScroll);
    };
  }, []);

  const cities = useMemo(() => {
    const m = new Map<string, number>();
    events.forEach((e) => m.set(e.venue.city, (m.get(e.venue.city) ?? 0) + 1));
    return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 8);
  }, [events]);
  const kinds = useMemo(() => [...new Set(events.map(categoryOf))].slice(0, 6), [events]);
  const free = events.some((e) => lowestPrice(e) === 0);

  return (
    <>
      <div ref={show} className="relative -mt-[84px] h-[400svh]">
        <div className="table-light sticky top-0 h-svh overflow-hidden">
          {flat ? (
            top[0] && <div className="absolute inset-x-5 top-[34svh] wide:left-auto wide:right-14 wide:w-[52vw]"><Ticket face={faces[0]} /></div>
          ) : (
            faces.length > 0 && (
              <Suspense fallback={null}>
                <Stage faces={faces} progress={progress} turn={turn} onFront={setFront} onOpen={(i) => top[i] && go(eventPath(top[i]))} onFail={() => setFlat(true)} />
              </Suspense>
            )
          )}
        </div>

        <div className="pointer-events-none absolute inset-0">
          <section className="flex h-svh flex-col pt-[84px]">
            <div className="wrap flex flex-1 flex-col pb-8 pt-4 wide:justify-center wide:pt-0">
              <h1 className="t-huge max-w-[4.6em] wide:max-w-none">Hold your <br className="hidden wide:block" />next night <br className="hidden wide:block" />out.</h1>
              <p className="mt-5 hidden max-w-[28ch] text-[21px] leading-snug wide:block short:hidden">Pick an event, pay in rupees, and your ticket with its QR code is ready.</p>
              <div className="pointer-events-auto mt-auto flex flex-wrap items-center gap-x-7 gap-y-3 self-start wide:mt-8">
                <Link to="/events" className="btn">Find an event</Link>
                {top.length > 1 && !flat && <button className="link min-h-11" onClick={() => setTurn((t) => t + 1)}>Next ticket</button>}
              </div>
              <p className="sr-only" aria-live="polite">{top[front] ? `Ticket on top: ${top[front].title}` : ""}</p>
            </div>
            <nav aria-label="Kinds of events" className="wrap pointer-events-auto hidden gap-x-9 pb-8 text-[18px] font-semibold wide:flex short:hidden">
              <Link className="inline-flex min-h-11 items-center font-extrabold hover:underline" to="/events?when=weekend">This weekend</Link>
              {kinds.map((k) => <Link key={k} className="inline-flex min-h-11 items-center hover:underline" to={`/events?kind=${encodeURIComponent(k)}`}>{k}</Link>)}
              {free && <Link className="inline-flex min-h-11 items-center hover:underline" to="/events?price=free">Free</Link>}
            </nav>
          </section>
          {STEPS.map(([title, text]) => (
            <section key={title} className="flex h-svh items-end wide:items-center">
              <div className="wrap pb-14 wide:pb-0">
                <h2 className="t-huge max-w-[4em]">{title}</h2>
                <p className="mt-5 max-w-[28ch] text-[19px] leading-snug wide:text-[21px]">{text}</p>
              </div>
            </section>
          ))}
        </div>
      </div>
      {sample && <SampleNote />}

      <section className="wrap py-20 md:py-28">
        <div className="mb-12 flex flex-wrap items-end justify-between gap-6">
          <h2 className="t-big">Coming up</h2>
          <Link to="/events" className="btn btn-line">See all events</Link>
        </div>
        {!loading && !events.length ? (
          <p>No events are planned yet. <Link className="link" to="/create-event">Host the first one</Link>.</p>
        ) : (
          <Deal className="grid gap-x-8 gap-y-9 lg:grid-cols-2">
            {events.slice(0, 6).map((e, i) => <EventLink key={e._id} event={e} i={i} next={first} />)}
          </Deal>
        )}
      </section>

      {cities.length > 1 && (
        <section className="bg-table">
          <div className="wrap py-20 md:py-28">
            <h2 className="t-mid mb-8">Choose a city</h2>
            <ul>
              {cities.map(([city, n]) => (
                <li key={city} className="border-t-2 border-ink last:border-b-2">
                  <Link to={`/events?city=${encodeURIComponent(city)}`} className="group flex items-baseline justify-between gap-6 py-3 transition-[padding,background-color] duration-200 hover:bg-red hover:px-5 focus-visible:bg-red">
                    <span className="t-print text-[clamp(2.8rem,6vw,5.4rem)]">{city}</span>
                    <span className="text-[19px] font-semibold">{n} {n === 1 ? "event" : "events"}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <section className="bg-red">
        <div className="wrap grid items-end gap-8 py-20 md:grid-cols-[1fr_auto] md:py-28">
          <div>
            <h2 className="t-huge max-w-[5.6em]">Print your own ticket.</h2>
            <p className="mt-6 max-w-[42ch] text-[21px] leading-snug">Do you plan a concert, a class or a street party? Write the details and see your ticket at once. We look at every event before it goes online.</p>
          </div>
          <Link to="/create-event" className="btn btn-ink">Host an event</Link>
        </div>
      </section>
    </>
  );
}

export function EventLink({ event: e, i, next }: { event: Event; i: number; next?: string }) {
  return (
    <Link to={eventPath(e)} className="tk-link" style={nth(i)} aria-label={`${e.title}, ${longDate(e.startDate)}, ${e.startTime}, ${e.venue.city}`}>
      <Ticket face={faceOf(e, toneOf(e, next))} off={isSoldOut(e)} />
    </Link>
  );
}
