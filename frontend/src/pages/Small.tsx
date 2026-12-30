import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import credits from "../data/photo-credits.json";
import { dropOrder, waiting } from "../lib/orders";
import { stopOrder } from "../services/ticketService";
import { useTitle } from "../ui/kit";
import Photo from "../ui/Photo";
import { Ticket } from "../ticket/Ticket";

const MAIL = "manavrpatel12345@gmail.com";

export function Contact() {
  useTitle("Contact");
  return (
    <div className="wrap pb-16 pt-6 md:pt-8">
      <h1 className="t-huge">Write to us</h1>
      <p className="mt-8"><a className="font-extrabold break-all tracking-tight text-[1.35rem] underline decoration-red decoration-[5px] underline-offset-[10px]" href={`mailto:${MAIL}?subject=EventifyX`}>{MAIL}</a></p>
      <div className="mt-14 grid max-w-[1000px] gap-10 border-t-2 border-ink pt-8 md:grid-cols-2">
        <div><h2 className="t-mid mb-3">About a ticket</h2><p>Write the number on your ticket and the name of the event. All your tickets are on <Link className="link" to="/my-tickets">My tickets</Link>.</p></div>
        <div><h2 className="t-mid mb-3">About hosting</h2><p>You can send your event with the <Link className="link" to="/create-event">host form</Link>. We answer on the page of your requests.</p></div>
      </div>
    </div>
  );
}

export function Photos() {
  useTitle("Photo credits");
  return (
    <div className="wrap pb-16 pt-6 md:pt-8">
      <h1 className="t-huge">Photo credits</h1>
      <p className="mt-5 max-w-[56ch] text-[17px]">The photos of the example events are free to use. Thank you to the people who took them.</p>
      <ul className="mt-12 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
        {credits.map((c) => (
          <li key={c.photo}>
            <Photo src={c.photo} sizes="(min-width: 1024px) 400px, (min-width: 640px) 50vw, 100vw" className="aspect-[3/2] w-full object-cover" />
            <p className="mt-3"><b>{c.by}</b><br /><a className="link" href={c.page} target="_blank" rel="noreferrer">{c.title}</a>, {c.license}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function NotFound() {
  useTitle("Page not found");
  return (
    <div className="wrap grid items-center gap-12 py-16 lg:grid-cols-[1fr_1.2fr]">
      <div>
        <h1 className="t-huge">Wrong door.</h1>
        <p className="mb-8 mt-5 text-[17px]">There is no page at this address.</p>
        <Link className="btn" to="/events">Find an event</Link>
      </div>
      <div className="rotate-3 drop-shadow-xl" aria-hidden="true">
        <Ticket face={{ title: "Nothing on tonight", photo: "/events/swan-alone.webp", day: "Any day", date: "Never", time: "--:--", place: "Nowhere", hall: "Gate 404", price: "404", note: "Not valid", qr: window.location.origin, tone: "paper" }} />
      </div>
    </div>
  );
}

/** Stripe sends the buyer here when they stop. The order goes back, so other people can have the tickets. */
export function Stopped() {
  useTitle("Payment stopped");
  const [order] = useState(waiting.get);
  const [paid, setPaid] = useState(false);
  useEffect(() => {
    if (!order) return;
    /* It can be paid already, in another tab. Then the tickets are ready. */
    stopOrder(order.id).then((done) => {
      if (done) return setPaid(true);
      waiting.clear();
      dropOrder(order.id);
    }, () => {});
  }, [order]);
  if (paid && order) return <Navigate to={`/checkout-success?session_id=${encodeURIComponent(order.id)}`} replace />;
  return (
    <div className="wrap pb-16 pt-6 md:pt-8">
      <h1 className="t-huge">Nothing was paid.</h1>
      <p className="mb-8 mt-5 text-[17px]">You stopped the payment. The tickets are still there, as long as nobody else takes them.</p>
      <div className="flex flex-wrap gap-3">
        {order && <Link className="btn" to={order.back}>Try again</Link>}
        <Link className={`btn ${order ? "btn-line" : ""}`} to="/events">See other events</Link>
      </div>
    </div>
  );
}
