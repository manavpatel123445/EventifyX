import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { longDate, typeName } from "../lib/events";
import { saveToCalendar } from "../lib/calendar";
import { errorText } from "../lib/session";
import { boughtFace, fileName, isOver, mine, type Bought } from "../ticket/bought";
import { downloadTicket } from "../ticket/print";
import { Ticket } from "../ticket/Ticket";
import { Blank, Deal, Dialog, Empty, Notice, nth, useTitle } from "../ui/kit";

const STATE: Record<Bought["status"], string> = { active: "", used: "Used", cancelled: "Cancelled", refunded: "Money back" };

export default function MyTickets() {
  useTitle("My tickets");
  const { data = [], isPending, error, refetch } = useQuery({ queryKey: ["mine"], queryFn: mine });
  const [show, setShow] = useState<Bought | null>(null);
  const gone = (t: Bought) => isOver(t) || t.status !== "active";
  const groups = [["Next", data.filter((t) => !gone(t))], ["Before", data.filter(gone)]] as const;

  return (
    <div className="wrap pb-16 pt-6 md:pt-8">
      <h1 className="t-huge">My tickets</h1>
      <div className="mt-6">
        {isPending ? <Blank n={2} /> : error ? (
          <Notice bad>{errorText(error, "We could not load your tickets.")} <button className="link ml-3" onClick={() => refetch()}>Try again</button></Notice>
        ) : !data.length ? (
          <Empty title="No tickets yet">When you buy a ticket, it is here with its QR code. <Link className="link" to="/events">Find an event</Link></Empty>
        ) : (
          groups.map(([name, list]) => list.length > 0 && (
            <section key={name} className="mb-10 border-t border-line pt-4">
              <h2 className="t-mid mb-4">{name}</h2>
              <Deal className="grid gap-x-8 gap-y-7 lg:grid-cols-2">
                {list.map((t, i) => (
                  <button key={t._id} className="tk-link w-full text-left" style={nth(i)} onClick={() => setShow(t)} aria-label={`Show ticket for ${t.event?.title ?? "event"}, ${typeName(t.type)}`}>
                    <Ticket face={{ ...boughtFace(t), ...(STATE[t.status] ? { price: STATE[t.status] } : {}) }} off={name === "Before"} />
                  </button>
                ))}
              </Deal>
            </section>
          ))
        )}
      </div>
      {show && (
        <Dialog title={show.event?.title ?? "Ticket"} onClose={() => setShow(null)}>
          <div className="grid items-center gap-8 sm:grid-cols-[300px_1fr]">
            <img src={show.qrCode} alt="Your QR code" className="mx-auto w-full max-w-[320px] border-2 border-ink [image-rendering:pixelated]" />
            <div className="space-y-4">
              <p><b>{typeName(show.type)} ticket</b><br />Number {show._id.slice(-6).toUpperCase()}</p>
              {show.event && <p>{longDate(show.event.startDate)}{show.event.startTime ? `, ${show.event.startTime}` : ""}<br />{show.event.venue.name}<br />{show.event.venue.address}, {show.event.venue.city}</p>}
              <div className="flex flex-wrap gap-3">
                <button className="btn" onClick={() => downloadTicket(boughtFace(show), fileName(show))}>Save as picture</button>
                {show.event && <button className="btn btn-line" onClick={() => saveToCalendar(show.event!)}>Add to calendar</button>}
              </div>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}
