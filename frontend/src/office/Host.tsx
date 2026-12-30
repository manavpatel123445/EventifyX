import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { eventPath, fullDate, longDate, rupeeSum, typeName, type Event } from "../lib/events";
import { cancelEvent, getMyManagedEvents, updateEvent } from "../services/eventService";
import { faceOf, Ticket } from "../ticket/Ticket";
import EventForm from "../ui/EventForm";
import { Dialog, Notice, useTitle } from "../ui/kit";
import { Load, Numbers, Office, Sold, State, Table, useWork } from "./parts";

const useMine = () => useQuery({ queryKey: ["managed"], queryFn: async () => (await getMyManagedEvents({ limit: 100 })).data as { events: Event[]; stats: { totalEvents: number; totalRevenue: number; totalBookings: number; upcomingEvents: number } } });
const seats = (e: Event) => ({ all: e.ticketPricing.reduce((n, t) => n + t.quantity, 0), sold: e.ticketPricing.reduce((n, t) => n + (t.sold ?? 0), 0) });

export const HostOffice = () => <Office links={[["/manager", "Overview"], ["/manager/eventlist", "Events"], ["/manager/sale-revenue", "Sales"], ["/manager/payments", "Payments"]]} />;

export function HostHome() {
  useTitle("Host");
  const q = useMine();
  const next = q.data?.events.filter((e) => e.status === "upcoming" || e.status === "ongoing").sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
  return (
    <Load q={q} what="your events">
      {next ? (
        <div className="grid items-center gap-10 lg:grid-cols-[1fr_1.2fr]">
          <div>
            <h1 className="t-huge">{seats(next).sold} of {seats(next).all}</h1>
            <p className="mb-7 mt-4 max-w-[34ch] text-[17px]">tickets are sold for your next event. It is on {longDate(next.startDate)} at {next.startTime}.</p>
            <Link className="btn" to="/manager/eventlist">Change my events</Link>
          </div>
          <Link className="tk-link" to={eventPath(next)} aria-label={`Open the page of ${next.title}`}><Ticket face={faceOf(next)} /></Link>
        </div>
      ) : (
        <><h1 className="t-huge">Nothing planned</h1><p className="mb-7 mt-4 text-[17px]">Send us your next event.</p><Link className="btn" to="/create-event">Host an event</Link></>
      )}
      <div className="mt-16"><Numbers list={[["events", q.data?.stats.totalEvents ?? 0], ["coming", q.data?.stats.upcomingEvents ?? 0], ["tickets sold", q.data?.stats.totalBookings ?? 0], ["earned", rupeeSum(q.data?.stats.totalRevenue ?? 0)]]} /></div>
    </Load>
  );
}

export function HostEvents() {
  useTitle("My events");
  const q = useMine();
  const client = useQueryClient();
  const again = () => { client.invalidateQueries({ queryKey: ["events"] }); return client.invalidateQueries({ queryKey: ["managed"] }); };
  const { busy, work, note } = useWork(again);
  const [edit, setEdit] = useState<Event | null>(null);
  const [stop, setStop] = useState<Event | null>(null);
  return (
    <>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-5"><h1 className="t-big">Events</h1><Link className="btn" to="/create-event">Host an event</Link></div>
      {note}
      <Load q={q} what="your events">
        <Table head={["Event", "Day", "Tickets", "State", ""]} empty={!q.data?.events.length && "You have no events yet."}>
          {q.data?.events.map((e) => (
            <tr key={e._id}>
              <td><Link className="link" to={eventPath(e)}>{e.title}</Link><br /><span className="text-soft">{e.venue.name}, {e.venue.city}</span></td>
              <td className="whitespace-nowrap">{fullDate(e.startDate)}<br />{e.startTime}</td>
              <td><Sold {...seats(e)} /></td>
              <td><State s={e.status} /></td>
              <td className="whitespace-nowrap text-right">
                {(e.status === "upcoming" || e.status === "ongoing") && <button className="btn btn-line btn-small" onClick={() => setEdit(e)}>Change</button>}
                {e.status === "upcoming" && <button className="link ml-4 min-h-11" onClick={() => setStop(e)}>Cancel</button>}
              </td>
            </tr>
          ))}
        </Table>
      </Load>
      {edit && (
        <Dialog wide title="Change event" onClose={() => setEdit(null)}>
          <EventForm start={{ ...edit, category: edit.category?._id, venue: { ...edit.venue, capacity: edit.venue.capacity ?? 1 } }} button="Save event" onSend={async (d) => { await updateEvent(edit._id, d); await again(); setEdit(null); }} />
        </Dialog>
      )}
      {stop && (
        <Dialog title={`Cancel ${stop.title}?`} onClose={() => setStop(null)}>
          <p>The event leaves the website, and nobody can buy a ticket any more. You cannot undo this. {seats(stop).sold > 0 && `${seats(stop).sold} tickets are sold already. Write to the buyers and give their money back in Stripe.`}</p>
          <button className="btn btn-ink mt-7" disabled={!!busy} onClick={async () => { await work(stop._id, () => cancelEvent(stop._id), `${stop.title} is cancelled.`); setStop(null); }}>Cancel the event</button>
        </Dialog>
      )}
    </>
  );
}

export function HostSales() {
  useTitle("Sales");
  const q = useMine();
  const list = [...(q.data?.events ?? [])].sort((a, b) => b.totalRevenue - a.totalRevenue);
  return (
    <Load q={q} what="your sales">
      <h1 className="t-huge">{rupeeSum(q.data?.stats.totalRevenue ?? 0)}</h1>
      <p className="mb-12 mt-3 text-[17px]">from {q.data?.stats.totalBookings ?? 0} tickets</p>
      <Table head={["Event", "Kinds of tickets", "Sold", "Money"]} empty={!list.length && "You have no events yet."}>
        {list.map((e) => (
          <tr key={e._id}>
            <td className="font-bold">{e.title}<br /><span className="font-normal text-soft">{fullDate(e.startDate)}</span></td>
            <td>{e.ticketPricing.map((t) => <div key={t.type}>{typeName(t.type)}: {t.sold ?? 0} of {t.quantity}, {rupeeSum(t.price)} each</div>)}</td>
            <td><Sold {...seats(e)} /></td>
            <td className="t-print whitespace-nowrap text-[1.25rem]">{rupeeSum(e.totalRevenue)}</td>
          </tr>
        ))}
      </Table>
      {list.length > 0 && <div className="mt-8"><Notice>This is the money that buyers paid. Stripe takes its fee from it.</Notice></div>}
    </Load>
  );
}
