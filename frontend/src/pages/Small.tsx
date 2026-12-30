import { Link } from "react-router-dom";
import credits from "../data/photo-credits.json";
import { useTitle } from "../ui/kit";
import { Ticket } from "../ticket/Ticket";

const MAIL = "manavrpatel12345@gmail.com";

export function Contact() {
  useTitle("Contact");
  return (
    <div className="wrap pb-16 pt-6 md:pt-8">
      <h1 className="t-huge">Write to us</h1>
      <p className="mt-8"><a className="font-extrabold break-all tracking-tight text-[1.35rem] underline decoration-red decoration-[5px] underline-offset-[10px]" href={`mailto:${MAIL}?subject=EventifyX`}>{MAIL}</a></p>
      <div className="mt-14 grid max-w-[1000px] gap-10 border-t-2 border-ink pt-8 md:grid-cols-2">
        <div><h2 className="t-mid mb-3">About a ticket</h2><p>Write the six letters on your ticket and the name of the event. All your tickets are on <Link className="link" to="/my-tickets">My tickets</Link>.</p></div>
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
            <img src={c.photo} alt="" loading="lazy" className="aspect-[3/2] w-full object-cover" />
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

export function Stopped() {
  useTitle("Payment stopped");
  return (
    <div className="wrap pb-16 pt-6 md:pt-8">
      <h1 className="t-huge">Nothing was paid.</h1>
      <p className="mb-8 mt-5 text-[17px]">You stopped the payment. The tickets are still there, as long as nobody else takes them.</p>
      <Link className="btn" to="/events">Back to the events</Link>
    </div>
  );
}
