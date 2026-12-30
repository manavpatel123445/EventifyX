import { useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { categoryOf, dayKey, isSoldOut, leftOf, longDate, lowestPrice, photoOf, rupees, rupeeSum, typeName, useEvent, useEvents, type Event } from "../lib/events";
import { Icon } from "../ui/Icon";
import { Blank, Empty, Notice, useTitle } from "../ui/kit";
import { SampleNote } from "../ui/Layout";
import Photo from "../ui/Photo";
import Poster, { Heart, manyPrices } from "../ui/Poster";

const MOST = 12;

function lengthOf(a: string, b: string) {
  const min = (t: string) => t.split(":").reduce((h, m) => h * 60 + Number(m), 0);
  const n = min(b) - min(a);
  const h = Math.floor(n / 60);
  return [h && `${h} ${h === 1 ? "hour" : "hours"}`, n % 60 && `${n % 60} minutes`].filter(Boolean).join(" ");
}

/** Facts for search engines, so that the event can show in their event lists. */
function Facts({ e }: { e: Event }) {
  const day = (d: string, t: string) => `${dayKey(d)}T${t}:00+05:30`;
  const facts = {
    "@context": "https://schema.org", "@type": "Event", name: e.title, description: e.description, image: e.images,
    startDate: day(e.startDate, e.startTime), endDate: day(e.endDate, e.endTime),
    eventStatus: `https://schema.org/Event${e.status === "cancelled" ? "Cancelled" : "Scheduled"}`,
    location: { "@type": "Place", name: e.venue.name, address: { "@type": "PostalAddress", streetAddress: e.venue.address, addressLocality: e.venue.city, addressRegion: e.venue.state, addressCountry: "IN" } },
    offers: e.ticketPricing.map((t) => ({ "@type": "Offer", name: typeName(t.type), price: t.price, priceCurrency: "INR", url: location.href, availability: `https://schema.org/${leftOf(t) ? "InStock" : "SoldOut"}` })),
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(facts).replace(/</g, "\\u003c") }} />;
}

function Share({ title }: { title: string }) {
  const [done, setDone] = useState(false);
  const share = async () => {
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) return await navigator.share({ title, url: location.href });
      await navigator.clipboard.writeText(location.href);
      setDone(true);
      setTimeout(() => setDone(false), 2500);
    } catch {
      /* The visitor closed the share window. */
    }
  };
  return <button type="button" className="btn btn-line btn-small gap-2" onClick={share}><Icon name="share" size={19} /><span aria-live="polite">{done ? "Link copied" : "Share"}</span></button>;
}

export default function EventDetail() {
  const { id = "" } = useParams();
  return <OneEvent key={id} id={id} />;
}

function OneEvent({ id }: { id: string }) {
  const { event: e, sample, loading, missing } = useEvent(id);
  const { events } = useEvents();
  const go = useNavigate();
  const box = useRef<HTMLFormElement>(null);
  const [many, setMany] = useState<Record<string, number> | null>(null);
  const [none, setNone] = useState(false);
  useTitle(e?.title ?? "Event");

  if (loading) return <div className="wrap py-10"><Blank n={2} /></div>;
  if (missing || !e)
    return (
      <div className="wrap">
        <Empty title="We cannot find this event">It may be over, or the address is wrong. <Link className="link" to="/events">See all events</Link></Empty>
      </div>
    );

  /* With one kind of ticket there is nothing to choose, so one ticket is ready. */
  const counts = many ?? (e.ticketPricing.length === 1 && leftOf(e.ticketPricing[0]) ? { [e.ticketPricing[0].type]: 1 } : {});
  const picked = e.ticketPricing.filter((t) => counts[t.type] > 0);
  const n = picked.reduce((s, t) => s + counts[t.type], 0);
  const total = picked.reduce((s, t) => s + counts[t.type] * t.price, 0);
  const set = (type: string, v: number) => (setNone(false), setMany({ ...counts, [type]: v }));

  const over = e.status === "completed" || e.status === "cancelled";
  const closed = over || isSoldOut(e) || !e.ticketPricing.length;
  const longer = dayKey(e.startDate) !== dayKey(e.endDate);
  const where = [e.venue.name, e.venue.address, e.venue.city, e.venue.state].filter(Boolean).join(", ");
  const map = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(where)}`;
  const low = lowestPrice(e);
  const kind = categoryOf(e);
  const near = (x: typeof e) => (categoryOf(x) === kind ? 0 : 2) + (x.venue.city === e.venue.city ? 0 : 1);
  const like = events.filter((x) => x._id !== e._id && !isSoldOut(x)).sort((a, b) => near(a) - near(b)).slice(0, 6);
  const words = n ? `${total ? "Book" : "Get"} ${n} ${n === 1 ? "ticket" : "tickets"}` : "Book tickets";

  const next = (ev?: React.FormEvent) => {
    ev?.preventDefault();
    if (!n) return setNone(true);
    go(`/checkout?eventId=${e.slug || e._id}&t=${picked.map((t) => `${t.type}:${counts[t.type]}`).join(",")}`);
  };

  return (
    <>
      {sample ? <SampleNote /> : <Facts e={e} />}
      <article className="wrap pb-28 pt-4 md:pb-16 md:pt-5">
        <nav aria-label="Where you are" className="mb-3 text-[14px] text-soft">
          <Link className="inline-flex min-h-8 items-center hover:underline" to="/events">Events</Link><span className="mx-2">/</span><Link className="inline-flex min-h-8 items-center hover:underline" to={`/events?kind=${encodeURIComponent(kind)}`}>{kind}</Link>
        </nav>
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <h1 className="t-huge">{e.title}</h1>
          <div className="flex gap-2.5"><Heart event={e} words /><Share title={e.title} /></div>
        </div>

        <div className="mt-5 grid items-start gap-8 lg:grid-cols-[1fr_372px] lg:gap-10">
          <div className="relative aspect-[16/9] overflow-hidden rounded-sm bg-red lg:col-start-1">
            {photoOf(e) ? <Photo first src={photoOf(e)} sizes="(min-width: 1024px) 860px, 100vw" className="size-full object-cover" /> : <span className="t-print grid size-full place-items-center text-[3rem]">{kind}</span>}
          </div>

          <aside aria-label="Tickets" className="lg:sticky lg:top-[78px] lg:col-start-2 lg:row-span-2 lg:row-start-1">
            <form ref={box} onSubmit={next} className="stub scroll-mt-28">
              <ul className="facts border-b border-ink/20 pb-3 font-semibold">
                <li><Icon name="day" />{longer ? `${longDate(e.startDate)} to ${longDate(e.endDate)}` : longDate(e.startDate)}</li>
                <li><Icon name="clock" />{e.startTime} to {e.endTime}</li>
                <li><Icon name="pin" /><span>{e.venue.name}, {e.venue.city}<br /><a className="link text-[14px]" target="_blank" rel="noreferrer" href={map}>Open map</a></span></li>
              </ul>
              {over ? (
                <p className="pt-4 font-semibold">{e.status === "cancelled" ? "The host cancelled this event." : "This event is over."}</p>
              ) : closed ? (
                <p className="pt-4"><b>All tickets are sold.</b><br /><Link className="link" to="/events">Find another event</Link></p>
              ) : (
                <>
                  <fieldset>
                    <legend className="pt-3 font-extrabold">Choose your tickets</legend>
                    {e.ticketPricing.map((t) => {
                      const left = leftOf(t);
                      const c = counts[t.type] ?? 0;
                      const name = typeName(t.type);
                      return (
                        <div key={t.type} className="flex min-h-[66px] items-center gap-3 border-b border-ink/20 py-2">
                          <div className="flex-1 leading-snug"><b>{name}</b>, {rupees(t.price)}<br /><span className="text-[14px] text-soft">{!left ? "Sold out" : left <= 20 ? `Only ${left} left` : "Available"}</span></div>
                          {c > 0 ? (
                            <div role="group" aria-label={`${name}: how many`} className="flex items-center rounded-sm bg-red font-extrabold">
                              <button type="button" className="size-11 text-xl" aria-label={`One ${name} less`} onClick={() => set(t.type, c - 1)}>−</button>
                              <output className="w-6 text-center">{c}</output>
                              <button type="button" className="size-11 text-xl disabled:opacity-35" aria-label={`One ${name} more`} disabled={c >= left || n >= MOST} onClick={() => set(t.type, c + 1)}>+</button>
                            </div>
                          ) : (
                            <button type="button" className="btn btn-line btn-small !min-h-11" disabled={!left || n >= MOST} aria-label={`Add ${name}`} onClick={() => set(t.type, 1)}>Add</button>
                          )}
                        </div>
                      );
                    })}
                  </fieldset>
                  <p className="flex items-baseline justify-between pb-3 pt-3.5" aria-live="polite"><span>{n ? "Total, no extra fee" : "No tickets chosen yet"}</span><b className="text-[20px]">{n ? rupeeSum(total) : ""}</b></p>
                  {none && <div className="mb-3"><Notice bad>Press Add to choose a ticket first.</Notice></div>}
                  <button className="btn w-full">{words}</button>
                </>
              )}
            </form>
          </aside>

          <div className="max-w-[68ch] space-y-8 lg:col-start-1 lg:row-start-2">
            <section>
              <h2 className="t-mid">About the event</h2>
              <p className="mt-2 whitespace-pre-line text-[17px] leading-relaxed">{e.description}</p>
            </section>
            <section>
              <h2 className="t-mid">Good to know</h2>
              <ul className="facts mt-1.5 sm:grid sm:grid-cols-2 sm:gap-x-8">
                {!longer && <li><Icon name="clock" />{lengthOf(e.startTime, e.endTime)}</li>}
                <li><Icon name="people" />{e.minAge ? `From ${e.minAge} years` : "For all ages"}</li>
                {e.spoken && <li><Icon name="speech" />{e.spoken}</li>}
                <li><Icon name="ticket" />Show the QR code at the door</li>
              </ul>
              {!!e.goodToKnow?.length && <ul className="mt-2 list-disc space-y-1 pl-5 marker:text-red">{e.goodToKnow.map((x) => <li key={x}>{x}</li>)}</ul>}
            </section>
            <section>
              <h2 className="t-mid">The place</h2>
              <p className="mt-2">{where}</p>
              <a className="link inline-flex min-h-11 items-center" target="_blank" rel="noreferrer" href={map}>Open map</a>
            </section>
            <section>
              <h2 className="t-mid mb-2">Questions</h2>
              {[
                ["How do I get my ticket?", "It is on the screen after you pay. You can save it as a picture. It is also on My tickets, and you do not need an account for that."],
                ["What if the event is cancelled?", "You get all your money back on the card that you paid with."],
                ["Is there an extra fee?", "No. You pay the price of the ticket and nothing more."],
                ["Do I need an account?", "No. Your name and email are enough."],
              ].map(([q, a]) => (
                <details key={q} className="group border-b border-line first-of-type:border-t">
                  <summary className="flex min-h-12 items-center justify-between gap-4 font-bold">{q}<span className="transition-transform group-open:rotate-180"><Icon name="down" size={18} /></span></summary>
                  <p className="pb-4 pr-8">{a}</p>
                </details>
              ))}
              <p className="mt-4 text-[15px]">{e.eventManager?.name ? `The host is ${e.eventManager.name}. ` : ""}Another question? <Link className="link" to="/contact">Write to us</Link></p>
            </section>
          </div>
        </div>
        {like.length > 0 && (
          <section className="mt-14">
            <h2 className="t-mid mb-4">You may also like</h2>
            <div className="posters">{like.map((x) => <Poster key={x._id} event={x} />)}</div>
          </section>
        )}
      </article>
      {!closed && (
        <div className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-4 border-t border-line bg-white px-4 py-2.5 pb-[calc(10px+env(safe-area-inset-bottom))] lg:hidden">
          <p className="flex-1 leading-tight"><b className="text-[18px]">{n ? rupeeSum(total) : rupees(low)}</b><br /><span className="text-[14px] text-soft">{n ? "No extra fee" : manyPrices(e) ? "and up" : "for one ticket"}</span></p>
          <button type="button" className="btn" onClick={() => (n ? next() : box.current?.scrollIntoView({ behavior: "smooth" }))}>{words}</button>
        </div>
      )}
    </>
  );
}
