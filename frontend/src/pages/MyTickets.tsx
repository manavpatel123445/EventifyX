import { useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { saveToCalendar } from "../lib/calendar";
import { longDate, typeName } from "../lib/events";
import { dropOrder, useOrders, type Order } from "../lib/orders";
import { errorText, useUser } from "../lib/session";
import { claimOrder, mailTickets } from "../services/ticketService";
import { boughtFace, bySession, fileName, isOver, mine, numberOf, type Bought } from "../ticket/bought";
import { downloadTicket } from "../ticket/print";
import { Ticket } from "../ticket/Ticket";
import { Blank, Deal, Dialog, Empty, Notice, nth, Text, useTitle } from "../ui/kit";

const STATE: Record<Bought["status"], string> = { active: "", used: "Used", cancelled: "Cancelled", refunded: "Money back" };

function Tickets({ list }: { list: Bought[] }) {
  const [show, setShow] = useState<Bought | null>(null);
  const gone = (t: Bought) => isOver(t) || t.status !== "active";
  const groups = [["Next", list.filter((t) => !gone(t))], ["Before", list.filter(gone)]] as const;
  return (
    <>
      {groups.map(([name, group]) => group.length > 0 && (
        <section key={name} className="mb-10 border-t border-line pt-4">
          <h2 className="t-mid mb-4">{name}</h2>
          <Deal className="grid gap-x-8 gap-y-7 lg:grid-cols-2">
            {group.map((t, i) => (
              <button key={t._id} className="tk-link w-full text-left" style={nth(i)} onClick={() => setShow(t)} aria-label={`Show ticket for ${t.event?.title ?? "event"}, ${typeName(t.type)}${STATE[t.status] && `, ${STATE[t.status]}`}`}>
                <Ticket face={{ ...boughtFace(t), ...(STATE[t.status] ? { price: STATE[t.status] } : {}) }} off={name === "Before"} />
              </button>
            ))}
          </Deal>
        </section>
      ))}
      {show && (
        <Dialog title={show.event?.title ?? "Ticket"} onClose={() => setShow(null)}>
          <div className="grid items-center gap-6 sm:grid-cols-[300px_1fr] sm:gap-8">
            {show.status === "active" ? <img src={show.qrCode} alt="Your QR code" className="mx-auto w-full max-w-[320px] border-2 border-ink [image-rendering:pixelated]" /> : <p className="grid aspect-square w-full max-w-[320px] place-items-center bg-table text-[20px] font-extrabold">{STATE[show.status]}</p>}
            <div className="space-y-4">
              <p><b>{typeName(show.type)} ticket</b><br />Number {numberOf(show)}</p>
              {show.event && <p>{longDate(show.event.startDate)}{show.event.startTime ? `, ${show.event.startTime}` : ""}<br />{show.event.venue.name}<br />{show.event.venue.address}, {show.event.venue.city}</p>}
              {show.status === "refunded" && <p>The host cancelled this event. The money goes back to your card. Your bank can need some days for this.</p>}
              {show.status === "active" && (
                <div className="flex flex-wrap gap-3">
                  <button className="btn" onClick={() => downloadTicket(boughtFace(show), fileName(show))}>Save as picture</button>
                  {show.event && <button className="btn btn-line" onClick={() => saveToCalendar(show.event!)}>Add to calendar</button>}
                </div>
              )}
            </div>
          </div>
        </Dialog>
      )}
    </>
  );
}

/** Tickets of orders that were made in this browser without an account. */
function useHere(orders: Order[]) {
  const all = useQueries({ queries: orders.map((o) => ({ queryKey: ["session", o.id], queryFn: () => bySession(o.id), retry: false, staleTime: 30_000 })) });
  return { loading: all.some((x) => x.isPending), list: orders.map((o, i) => ({ id: o.id, tickets: all[i].data ?? [] })) };
}

function Mail() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  return (
    <form className="max-w-[520px] space-y-3" noValidate onSubmit={async (e) => {
      e.preventDefault();
      setBusy(true);
      try {
        setNote({ text: await mailTickets(email.trim()) });
      } catch (x) {
        setNote({ text: errorText(x, "We could not send this. Please try again."), bad: true });
      }
      setBusy(false);
    }}>
      <h2 className="t-mid">Your ticket is not here?</h2>
      <Text label="The email you used" type="email" autoComplete="email" value={email} onChange={setEmail} hint="We send the links to your tickets to this email." />
      {note && <Notice bad={note.bad}>{note.text}</Notice>}
      <button className="btn btn-line" disabled={busy || !email.trim()}>Send my tickets</button>
    </form>
  );
}

function Guest() {
  const { loading, list } = useHere(useOrders());
  const tickets = list.flatMap((o) => o.tickets);
  return (
    <>
      {loading ? <Blank n={2} /> : tickets.length ? <Tickets list={tickets} /> : <p className="mb-9 text-[17px]">There are no tickets in this browser yet. <Link className="link" to="/events">Find an event</Link></p>}
      <div className="grid gap-9 border-t border-line pt-6 md:grid-cols-2">
        <Mail />
        <div><h2 className="t-mid">Have your tickets everywhere</h2><p className="mb-4 mt-2 max-w-[44ch]">With an account, your tickets are on your phone and on your computer.</p><Link className="btn btn-line" to="/login" state={{ from: "/my-tickets" }}>Log in or make an account</Link></div>
      </div>
    </>
  );
}

function Member({ email }: { email: string }) {
  const orders = useOrders();
  const q = useQuery({
    queryKey: ["mine", email],
    queryFn: async () => {
      /* Bought in this browser with the same email before the login: these are yours. */
      for (const o of orders.filter((x) => x.email === email)) await claimOrder(o.id).then(() => dropOrder(o.id), () => {});
      return mine();
    },
  });
  const here = useHere(orders);
  const loose = here.list.filter((o) => o.tickets.length && !o.tickets[0].user);
  const n = loose.reduce((sum, o) => sum + o.tickets.length, 0);
  const add = async () => {
    for (const o of loose) await claimOrder(o.id).then(() => dropOrder(o.id), () => {});
    q.refetch();
  };
  if (q.isPending) return <Blank n={2} />;
  if (q.error) return <Notice bad>{errorText(q.error, "We could not load your tickets.")} <button className="link ml-3" onClick={() => q.refetch()}>Try again</button></Notice>;
  return (
    <>
      {n > 0 && <div className="mb-8 flex flex-wrap items-center gap-4"><Notice>{n === 1 ? "1 ticket" : `${n} tickets`} from this browser {n === 1 ? "is" : "are"} not in your account.</Notice><button className="btn btn-small" onClick={add}>Add to my account</button></div>}
      {q.data.length ? <Tickets list={q.data} /> : <Empty title="No tickets yet">When you buy a ticket, it is here with its QR code. <Link className="link" to="/events">Find an event</Link></Empty>}
    </>
  );
}

export default function MyTickets() {
  useTitle("My tickets");
  const user = useUser();
  return (
    <div className="wrap pb-16 pt-6 md:pt-8">
      <h1 className="t-huge mb-6">My tickets</h1>
      {user ? <Member key={user._id} email={user.email} /> : <Guest />}
    </div>
  );
}
