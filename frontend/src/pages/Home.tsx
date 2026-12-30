import { lazy, Suspense, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { categoryOf, dayKey, eventPath, isSoldOut, longDate, lowestPrice, photoOf, rupeeSum, useEvents, weekday } from "../lib/events";
import { count, events_, find, isOn } from "../lib/find";
import { city } from "../lib/store";
import { faceOf, Ticket } from "../ticket/Ticket";
import DayStrip from "../ui/DayStrip";
import { Deal, useTitle } from "../ui/kit";
import { SampleNote } from "../ui/Layout";
import Poster, { PosterBlank } from "../ui/Poster";

const Stage = lazy(() => import("../ticket/Stage"));
/* On a phone the posters come first, and the 3D part is not loaded. */
const roomy = () => matchMedia("(min-width: 900px)").matches;

export default function Home() {
  useTitle("");
  const { events, sample, loading } = useEvents();
  const here = city.use();
  const go = useNavigate();
  const [day, setDay] = useState("");
  const [flat, setFlat] = useState(false);
  const [big] = useState(roomy);

  const near = useMemo(() => find(events, {}, here), [events, here]);
  const chosen = day ? near.filter((e) => isOn(e, day)) : [];
  const away = here ? events.filter((e) => e.venue.city !== here) : [];

  /* One ticket for every day of the strip. Press a day, and its ticket comes to the top. */
  const deck = useMemo(() => {
    const open = near.filter((e) => !isSoldOut(e));
    return open.filter((e, i) => open.findIndex((o) => dayKey(o.startDate) === dayKey(e.startDate)) === i).slice(0, 9);
  }, [near]);
  const faces = useMemo(() => deck.map((e, i) => faceOf(e, i % 2 ? "paper" : "red")), [deck]);
  const top = Math.max(0, deck.findIndex((e) => day && isOn(e, day)));

  const kinds = useMemo(() => count(events, categoryOf).map(([k, n]) => ({ k, n, photo: photoOf(events.filter((e) => categoryOf(e) === k).at(-1)!) })), [events]);
  const free = events.filter((e) => lowestPrice(e) === 0).length;
  const paid = events.find((e) => lowestPrice(e) > 0);

  const row = (title: string, list: typeof events, more?: string) =>
    list.length > 0 && (
      <section className="wrap mt-9 first:mt-7 md:mt-11" key={title + here}>
        <div className="mb-3 flex items-center justify-between gap-6">
          <h2 className="t-mid">{title}</h2>
          {more && <Link to={more} className="link inline-flex min-h-11 shrink-0 items-center">See all</Link>}
        </div>
        <Deal className="posters">{list.map((e, i) => <Poster key={e._id} event={e} i={i} />)}</Deal>
      </section>
    );

  return (
    <>
      {sample && <SampleNote />}
      <section className="table-light border-b border-line">
        <div className="wrap grid items-center pt-5 min-[900px]:grid-cols-[1fr_1fr] min-[900px]:pt-0">
          <div>
            <h1 className="t-huge">Which day are you free?</h1>
            <p className="mt-2 max-w-[44ch] text-[17px] text-soft">Press a day to see its events{here ? ` in ${here}` : ""}. The price you see is the price you pay.</p>
          </div>
          {big && (
            <div className="relative h-[212px]">
              {faces.length > 0 && (flat ? <div className="flex h-full items-center"><div className="ml-auto w-[600px] shrink-0 [zoom:0.66]"><Ticket face={faces[top]} /></div></div> : (
                <Suspense fallback={null}><Stage faces={faces} deck pick={top} onOpen={(i) => deck[i] && go(eventPath(deck[i]))} onFail={() => setFlat(true)} /></Suspense>
              ))}
            </div>
          )}
        </div>
        <div className="wrap pb-5 pt-4 min-[900px]:pt-0">
          {loading ? <div className="h-[72px] animate-pulse bg-table" /> : <DayStrip events={near} day={day} onPick={setDay} onLater={() => go("/events?when=later")} />}
        </div>
      </section>

      <div aria-live="polite" className="sr-only">{day && `${longDate(day)}: ${events_(chosen.length)}`}</div>
      <div>
        {loading ? <div className="wrap mt-9"><PosterBlank /></div> : day ? (
          <>
            {row(`${longDate(`${day}T12:00`)}${here ? ` in ${here}` : ""}`, chosen)}
            {row(`Not on ${weekday(`${day}T12:00`)}? Look at these`, near.filter((e) => !chosen.includes(e)).slice(0, 6), "/events")}
          </>
        ) : (
          <>
            {row(here ? `Coming up in ${here}` : "Coming up", near.slice(0, 6), "/events")}
            {row("Later", near.slice(6, 12), "/events")}
            {!near.length && <p className="wrap mt-10">{here ? `There are no events in ${here} now.` : "No events are planned yet."}</p>}
          </>
        )}
        {row("In other cities", day ? [] : away.slice(0, 6))}
      </div>

      {kinds.length > 1 && (
        <section className="wrap mt-12 md:mt-16">
          <h2 className="t-big">What do you like?</h2>
          <ul className="mt-5 grid grid-cols-3 gap-x-3 gap-y-5 lg:grid-cols-[repeat(var(--n),1fr)]" style={{ "--n": Math.min(6, kinds.length + (free ? 1 : 0)) } as React.CSSProperties}>
            {kinds.slice(0, free ? 5 : 6).map(({ k, n, photo }) => (
              <li key={k}>
                <Link to={`/events?kind=${encodeURIComponent(k)}`} className="group block">
                  <span className="block aspect-[4/3] overflow-hidden rounded-sm bg-red">{photo && <img src={photo} alt="" loading="lazy" className="size-full object-cover transition-transform duration-500 group-hover:scale-105" />}</span>
                  <b className="t-print mt-2 block !font-sans !text-[16px] !leading-tight decoration-red decoration-[3px] underline-offset-[5px] group-hover:underline">{k}</b>
                  <span className="text-[14px] text-soft">{events_(n)}</span>
                </Link>
              </li>
            ))}
            {free > 0 && (
              <li>
                <Link to="/events?price=free" className="group block">
                  <span className="t-print grid aspect-[4/3] place-items-center rounded-sm bg-red text-[2.4rem]">₹0</span>
                  <b className="t-print mt-2 block !font-sans !text-[16px] !leading-tight decoration-red decoration-[3px] underline-offset-[5px] group-hover:underline">Free</b>
                  <span className="text-[14px] text-soft">{events_(free)}</span>
                </Link>
              </li>
            )}
          </ul>
        </section>
      )}

      {paid && (
        <section className="mt-12 bg-paper md:mt-16">
          <div className="wrap grid items-center gap-12 py-9 md:py-11 lg:grid-cols-[1fr_420px] lg:gap-16">
            <div>
              <h2 className="t-big max-w-[16em]">The price you see is the price you pay.</h2>
              <ol className="mt-5 max-w-[46ch] space-y-2.5 text-[17px]">
                <li><b>Choose your tickets</b> on the page of the event.</li>
                <li><b>Write your name and email.</b> You do not need an account.</li>
                <li><b>Pay by card.</b> Your ticket with its QR code is on the screen at once.</li>
              </ol>
            </div>
            <dl className="rounded-sm bg-white px-6 py-4">
              <div className="flex justify-between gap-6 border-b border-line py-2.5"><dt>1 ticket, {paid.title}</dt><dd>{rupeeSum(lowestPrice(paid))}</dd></div>
              <div className="flex justify-between border-b border-line py-2.5"><dt>Booking fee</dt><dd>₹0</dd></div>
              <div className="flex justify-between pt-3 text-[18px] font-extrabold"><dt>You pay</dt><dd>{rupeeSum(lowestPrice(paid))}</dd></div>
            </dl>
          </div>
        </section>
      )}

      <section className="bg-red">
        <div className="wrap grid items-center gap-5 py-9 md:grid-cols-[1fr_auto] md:py-11">
          <div>
            <h2 className="t-big">Do you plan an event?</h2>
            <p className="mt-4 max-w-[46ch] text-[17px] leading-snug">Write the details and see your ticket at once. We look at every event before it goes online.</p>
          </div>
          <Link to="/create-event" className="btn btn-ink">Host an event</Link>
        </div>
      </section>
    </>
  );
}
