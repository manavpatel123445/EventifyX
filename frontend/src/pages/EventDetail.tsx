import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { categoryOf, dayKey, isSoldOut, leftOf, longDate, photoOf, rupees, rupeeSum, typeName, useEvent } from "../lib/events";
import { Blank, Empty, useTitle } from "../ui/kit";
import { SampleNote } from "../ui/Layout";

const MOST = 12;

export default function EventDetail() {
  const { id = "" } = useParams();
  const { event: e, sample, loading, missing } = useEvent(id);
  const go = useNavigate();
  const [kind, setKind] = useState("");
  const [n, setN] = useState(1);
  useTitle(e?.title ?? "Event");

  if (loading) return <div className="wrap py-16"><Blank n={2} /></div>;
  if (missing || !e)
    return (
      <div className="wrap">
        <Empty title="We cannot find this event">It may be over, or the address is wrong. <Link className="link" to="/events">See all events</Link></Empty>
      </div>
    );

  const type = e.ticketPricing.find((t) => t.type === kind && leftOf(t)) ?? e.ticketPricing.find((t) => leftOf(t)) ?? e.ticketPricing[0];
  const left = type ? leftOf(type) : 0;
  const count = Math.min(n, left, MOST);
  const over = e.status === "completed" || e.status === "cancelled";
  const longer = dayKey(e.startDate) !== dayKey(e.endDate);
  const where = [e.venue.name, e.venue.address, e.venue.city, e.venue.state].filter(Boolean);

  return (
    <>
      {sample && <SampleNote />}
      <article className="wrap pb-24 pt-6 md:pt-10">
        <h1 className="t-huge max-w-[10em]">{e.title}</h1>
        <p className="mt-5 text-[21px] font-semibold">{longDate(e.startDate)}, {e.startTime}, {e.venue.city}</p>
        <div className="mt-9 grid items-start gap-10 lg:grid-cols-[1fr_400px] lg:gap-14">
          <div className="lg:col-start-1">
            {photoOf(e) && <img src={photoOf(e)} alt="" className="aspect-[3/2] w-full bg-table object-cover" />}
          </div>
          <aside className="stub lg:sticky lg:top-6 lg:col-start-2 lg:row-span-2 lg:row-start-1" aria-label="Tickets">
            <h2 className="t-mid">Tickets</h2>
            {over ? (
              <p className="mt-5">{e.status === "cancelled" ? "The host cancelled this event." : "This event is over."}</p>
            ) : isSoldOut(e) || !type ? (
              <p className="mt-5">All tickets are sold. <Link className="link" to="/events">Find another event</Link></p>
            ) : (
              <form onSubmit={(ev) => { ev.preventDefault(); go(`/checkout?eventId=${e.slug || e._id}&type=${type.type}&n=${count}`); }}>
                <fieldset className="mt-5">
                  <legend className="sr-only">Kind of ticket</legend>
                  {e.ticketPricing.map((t) => (
                    <label key={t.type} className={`flex min-h-16 items-center gap-4 border-t border-ink/25 py-3 ${leftOf(t) ? "cursor-pointer" : "opacity-55"}`}>
                      <input type="radio" name="type" className="size-5 accent-ink" checked={t.type === type.type} disabled={!leftOf(t)} onChange={() => setKind(t.type)} />
                      <span className="flex-1"><b>{typeName(t.type)}</b><br /><span className="text-[15px]">{leftOf(t) ? (leftOf(t) <= 20 ? `Only ${leftOf(t)} left` : "Available") : "Sold out"}</span></span>
                      <span className="t-print text-[2rem]">{rupees(t.price)}</span>
                    </label>
                  ))}
                </fieldset>
                <div className="flex items-center justify-between border-y border-ink/25 py-3">
                  <span className="font-bold" id="many">How many</span>
                  <span className="flex items-center gap-1" role="group" aria-labelledby="many">
                    <button type="button" className="size-12 text-2xl font-bold hover:bg-white disabled:opacity-30" aria-label="One less" disabled={count <= 1} onClick={() => setN(count - 1)}>−</button>
                    <output className="t-print w-10 text-center text-[2rem]">{count}</output>
                    <button type="button" className="size-12 text-2xl font-bold hover:bg-white disabled:opacity-30" aria-label="One more" disabled={count >= Math.min(left, MOST)} onClick={() => setN(count + 1)}>+</button>
                  </span>
                </div>
                <p className="flex items-baseline justify-between py-5"><b>Total</b><span className="t-print text-[3rem]">{type.price ? rupeeSum(type.price * count) : "Free"}</span></p>
                <button className="btn w-full">{type.price ? "Buy" : "Get"} {count === 1 ? "ticket" : "tickets"}</button>
              </form>
            )}
          </aside>
          <div className="lg:col-start-1 lg:row-start-2">
            <p className="max-w-[62ch] whitespace-pre-line text-[20px] leading-relaxed">{e.description}</p>
            <dl className="mt-10 grid gap-x-10 border-t-2 border-ink sm:grid-cols-2">
              {[
                ["Date", longer ? `${longDate(e.startDate)} to ${longDate(e.endDate)}` : longDate(e.startDate)],
                ["Time", `${e.startTime} to ${e.endTime}`],
                ["Place", where.join(", ")],
                ["Kind", categoryOf(e)],
                ...(e.eventManager?.name ? [["Host", e.eventManager.name]] : []),
              ].map(([k, v]) => (
                <div key={k} className="border-b border-line py-4">
                  <dt className="font-bold">{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
            <a className="link mt-6 inline-flex min-h-11 items-center" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(where.join(", "))}`}>Open the place on a map</a>
          </div>
        </div>
      </article>
    </>
  );
}
