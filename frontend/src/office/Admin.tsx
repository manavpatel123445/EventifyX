import { useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { eventPath, fullDate, longDate, rupees, rupeeSum, typeName, type Event } from "../lib/events";
import { useUser } from "../lib/session";
import { createCategory, deleteCategory, getAllUsers, getDashboardStats, getRevenueAnalytics, updateCategory, updateUserRole, updateUserStatus, type DashboardStats } from "../services/adminService";
import { getAllCategories } from "../services/categoryService";
import { approveRequest, getAllRequests, rejectRequest } from "../services/eventManagerRequestService";
import { approveEventRequest, getAllEventRequests, getAllEvents, rejectEventRequest, softDeleteEventAdmin, type EventRequest } from "../services/eventService";
import { Ticket } from "../ticket/Ticket";
import type { User, UserRole } from "../types/user";
import { Dialog, Field, Text, useTitle } from "../ui/kit";
import CancelEvent from "./CancelEvent";
import { Load, Numbers, Office, Pages, Sold, State, Table, useWork } from "./parts";

export const AdminOffice = () => <Office links={[["/admin", "Overview"], ["/admin/requests", "Requests"], ["/admin/events", "Events"], ["/admin/users", "People"], ["/admin/categories", "Kinds"], ["/admin/revenue", "Money"], ["/admin/payments", "Payments"]]} />;

const useAgain = (...keys: string[]) => {
  const client = useQueryClient();
  return () => Promise.all([...keys, "stats"].map((k) => client.invalidateQueries({ queryKey: [k] })));
};

export function AdminHome() {
  useTitle("Admin");
  const q = useQuery({ queryKey: ["stats"], queryFn: async () => (await getDashboardStats()).data as DashboardStats });
  const d = q.data;
  const n = d?.requests.pending ?? 0;
  return (
    <Load q={q} what="the numbers">
      <h1 className="t-huge max-w-[7em]">{n === 0 ? "All answered." : `${n} ${n === 1 ? "event waits" : "events wait"} for your answer.`}</h1>
      <Link className={`btn mt-8 ${n ? "" : "btn-line"}`} to="/admin/requests">{n ? "Look at the requests" : "See old requests"}</Link>
      <div className="mt-16"><Numbers list={[["events now and next", (d?.events.upcoming ?? 0) + (d?.events.ongoing ?? 0)], ["people", d?.users.total ?? 0], ["tickets sold", d?.revenue.totalBookings ?? 0], ["paid by buyers", rupeeSum(d?.revenue.totalRevenue ?? 0)]]} /></div>
    </Load>
  );
}

export function AdminRequests() {
  useTitle("Requests");
  const [status, setStatus] = useState("pending");
  const events = useQuery({ queryKey: ["event-requests", status], placeholderData: keepPreviousData, queryFn: async () => (await getAllEventRequests({ status, limit: 50 })).data.requests as EventRequest[] });
  const hosts = useQuery({ queryKey: ["host-requests", status], placeholderData: keepPreviousData, queryFn: () => getAllRequests({ status, limit: 50 }) });
  const { busy, work, note } = useWork(useAgain("event-requests", "host-requests", "events", "admin-events", "users"));
  const [open, setOpen] = useState<EventRequest | null>(null);
  const [words, setWords] = useState("");
  const answer = async (yes: boolean) => {
    if (!open) return;
    const ok = await work(open._id, () => (yes ? approveEventRequest(open._id, words) : rejectEventRequest(open._id, words)), yes ? `${open.title} is online now.` : `${open.title} is not accepted.`);
    if (ok) setOpen(null);
  };
  return (
    <>
      <h1 className="t-big mb-8">Requests</h1>
      <div className="mb-8 flex flex-wrap gap-2">{[["pending", "Waiting"], ["approved", "Accepted"], ["rejected", "Not accepted"]].map(([s, name]) => <button key={s} className="chip" aria-pressed={status === s} onClick={() => setStatus(s)}>{name}</button>)}</div>
      {note}
      <h2 className="t-mid mb-4">Events</h2>
      <Load q={events} what="the events">
        <Table head={["Event", "From", "Day", "Place", ""]} empty={!events.data?.length && "No events here."}>
          {events.data?.map((r) => (
            <tr key={r._id}>
              <td className="font-bold">{r.title}<br /><span className="font-normal text-soft">{r.category?.name}</span></td>
              <td>{r.requestedBy?.name}<br /><span className="text-soft">{r.requestedBy?.email}</span></td>
              <td className="whitespace-nowrap">{fullDate(r.startDate)}<br />{r.startTime}</td>
              <td>{r.venue.name}<br />{r.venue.city}</td>
              <td className="text-right"><button className="btn btn-small" onClick={() => { setOpen(r); setWords(r.adminNotes ?? ""); }}>Look</button></td>
            </tr>
          ))}
        </Table>
      </Load>
      <h2 className="t-mid mb-4 mt-14">People who want to host</h2>
      <Load q={hosts} what="the people">
        <Table head={["Name", "What they plan", "Sent", ""]} empty={!hosts.data?.data.length && "No people here."}>
          {hosts.data?.data.map((r) => (
            <tr key={r._id}>
              <td className="font-bold">{r.user?.name}<br /><span className="font-normal text-soft">{r.user?.email}</span></td>
              <td className="max-w-[46ch]">{r.reason}</td>
              <td className="whitespace-nowrap">{fullDate(r.createdAt)}</td>
              <td className="whitespace-nowrap text-right">
                {r.status === "pending" ? (
                  <>
                    <button className="btn btn-small" disabled={!!busy} onClick={() => work(r._id, () => approveRequest(r._id), `${r.user?.name} is a host now.`)}>Accept</button>
                    <button className="link ml-4 min-h-11" disabled={!!busy} onClick={() => work(r._id, () => rejectRequest(r._id), "The person sees your answer.")}>Say no</button>
                  </>
                ) : <State s={r.status} />}
              </td>
            </tr>
          ))}
        </Table>
      </Load>
      {open && (
        <Dialog title={open.title} onClose={() => setOpen(null)}>
          <Ticket face={{ title: open.title, photo: open.images?.[0], day: longDate(open.startDate).split(" ")[0].replace(",", ""), date: fullDate(open.startDate).slice(0, -5), time: open.startTime, place: "City", hall: open.venue.city, price: rupees(Math.min(...open.ticketPricing.map((t) => t.price))), note: open.category?.name ?? "", qr: window.location.origin, tone: "red" }} />
          <p className="mt-6 whitespace-pre-line">{open.description}</p>
          <p className="mt-4">{longDate(open.startDate)}, {open.startTime} to {open.endTime}<br />{open.venue.name}, {open.venue.address}, {open.venue.city}, {open.venue.state}, space for {open.venue.capacity} people</p>
          <p className="mt-4">{open.ticketPricing.map((t) => `${typeName(t.type)}: ${t.quantity} tickets, ${rupees(t.price)}`).join(". ")}</p>
          {open.status === "pending" ? (
            <div className="mt-7 space-y-5 border-t-2 border-ink pt-6">
              <Field label="Words to the host" hint="They see this on the page of their requests.">{(p) => <textarea {...p} maxLength={500} style={{ minHeight: 90 }} value={words} onChange={(e) => setWords(e.target.value)} />}</Field>
              {note}
              <div className="flex flex-wrap gap-4">
                <button className="btn" disabled={!!busy} onClick={() => answer(true)}>Put it online</button>
                <button className="btn btn-line" disabled={!!busy} onClick={() => answer(false)}>Do not accept</button>
              </div>
            </div>
          ) : <p className="mt-6"><State s={open.status} /> {open.adminNotes}</p>}
        </Dialog>
      )}
    </>
  );
}

export function AdminEvents() {
  useTitle("Events");
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("all");
  const q = useQuery({ queryKey: ["admin-events", page, status], placeholderData: keepPreviousData, queryFn: async () => (await getAllEvents({ page, limit: 20, status, sortBy: "startDate", sortOrder: "desc" })).data as { events: Event[]; pagination: { pages: number } } });
  const again = useAgain("admin-events", "events");
  const { busy, work, note } = useWork(again);
  const [stop, setStop] = useState<Event | null>(null);
  const [gone, setGone] = useState<Event | null>(null);
  return (
    <>
      <h1 className="t-big mb-8">Events</h1>
      <div className="mb-8 flex flex-wrap gap-2">{[["all", "All"], ["upcoming", "Coming"], ["ongoing", "Now"], ["completed", "Over"], ["cancelled", "Cancelled"]].map(([s, name]) => <button key={s} className="chip" aria-pressed={status === s} onClick={() => { setStatus(s); setPage(1); }}>{name}</button>)}</div>
      {note}
      <Load q={q} what="the events">
        <Table head={["Event", "Host", "Day", "Tickets", "State", ""]} empty={!q.data?.events.length && "No events here."}>
          {q.data?.events.map((e) => (
            <tr key={e._id}>
              <td><Link className="link" to={eventPath(e)}>{e.title}</Link><br /><span className="text-soft">{e.venue.city}</span></td>
              <td>{e.eventManager?.name ?? "No host"}</td>
              <td className="whitespace-nowrap">{fullDate(e.startDate)}</td>
              <td><Sold sold={e.ticketPricing.reduce((n, t) => n + (t.sold ?? 0), 0)} all={e.ticketPricing.reduce((n, t) => n + t.quantity, 0)} /></td>
              <td><State s={e.status} /></td>
              <td className="whitespace-nowrap text-right">
                {(e.status === "upcoming" || e.status === "ongoing") && <Link className="link mr-4 inline-flex min-h-11 items-center" to={`/manager/door/${e._id}`} aria-label={`Door of ${e.title}`}>Door</Link>}
                {e.status === "upcoming" && <button className="link mr-4 min-h-11" onClick={() => setStop(e)}>Cancel</button>}
                <button className="link min-h-11" onClick={() => setGone(e)}>Remove</button>
              </td>
            </tr>
          ))}
        </Table>
        <Pages page={page} pages={q.data?.pagination.pages ?? 1} go={setPage} />
      </Load>
      {stop && <CancelEvent event={stop} onClose={() => setStop(null)} onDone={again} />}
      {gone && (
        <Dialog title={`Remove ${gone.title}?`} onClose={() => setGone(null)}>
          <p>The event leaves the website. When people have tickets for it, cancel it first, so that they get their money back.</p>
          <button className="btn btn-ink mt-7" disabled={!!busy} onClick={async () => { await work(gone._id, () => softDeleteEventAdmin(gone._id), `${gone.title} is removed.`); setGone(null); }}>Remove the event</button>
        </Dialog>
      )}
    </>
  );
}

const ROLE: Record<UserRole, string> = { user: "Guest", event_manager: "Host", admin: "Admin" };

export function AdminUsers() {
  useTitle("People");
  const me = useUser();
  const [page, setPage] = useState(1);
  const [role, setRole] = useState("all");
  const [search, setSearch] = useState("");
  const q = useQuery({ queryKey: ["users", page, role, search], placeholderData: keepPreviousData, queryFn: async () => (await getAllUsers({ page, limit: 20, role, ...(search ? { search } : {}) })).data as { users: User[]; pagination: { pages: number } } });
  const { busy, work, note } = useWork(useAgain("users"));
  const [change, setChange] = useState<{ u: User; role: UserRole } | null>(null);
  return (
    <>
      <h1 className="t-big mb-8">People</h1>
      <div className="mb-8 grid gap-4 sm:grid-cols-[2fr_1fr]">
        <div className="field"><label htmlFor="us">Name or email</label><input id="us" type="search" className="box" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></div>
        <div className="field"><label htmlFor="ur">Who</label><select id="ur" className="box" value={role} onChange={(e) => { setRole(e.target.value); setPage(1); }}><option value="all">All</option>{Object.entries(ROLE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
      </div>
      {note}
      <Load q={q} what="the people">
        <Table head={["Name", "Since", "Role", "State", ""]} empty={!q.data?.users.length && "Nobody fits this search."}>
          {q.data?.users.map((u) => (
            <tr key={u._id}>
              <td className="font-bold">{u.name}<br /><span className="font-normal text-soft">{u.email}</span></td>
              <td className="whitespace-nowrap">{u.createdAt ? fullDate(u.createdAt) : ""}</td>
              <td>
                {u._id === me?._id ? "Admin (you)" : (
                  <select className="box !min-h-11 !w-auto !py-1" aria-label={`Role of ${u.name}`} value={u.role} disabled={!!busy} onChange={(e) => setChange({ u, role: e.target.value as UserRole })}>
                    {Object.entries(ROLE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                )}
              </td>
              <td><State s={u.status} /></td>
              <td className="text-right">
                {u._id !== me?._id && (u.status === "blocked"
                  ? <button className="btn btn-line btn-small" disabled={!!busy} onClick={() => work(u._id, () => updateUserStatus(u._id, "active"), `${u.name} can log in again.`)}>Let in</button>
                  : <button className="link min-h-11" disabled={!!busy} onClick={() => work(u._id, () => updateUserStatus(u._id, "blocked"), `${u.name} cannot log in any more.`)}>Block</button>)}
              </td>
            </tr>
          ))}
        </Table>
        <Pages page={page} pages={q.data?.pagination.pages ?? 1} go={setPage} />
      </Load>
      {change && (
        <Dialog title={`Make ${change.u.name} ${change.role === "user" ? "a guest" : change.role === "admin" ? "an admin" : "a host"}?`} onClose={() => setChange(null)}>
          <p>{change.role === "admin" ? "An admin can change everything: events, people and money pages." : change.role === "event_manager" ? "A host can see and change their own events and sales." : "A guest can only buy tickets. Their events will have no host."}</p>
          <button className="btn mt-7" disabled={!!busy} onClick={async () => { await work(change.u._id, () => updateUserRole(change.u._id, change.role), `${change.u.name}: ${ROLE[change.role]}.`); setChange(null); }}>Change role</button>
        </Dialog>
      )}
    </>
  );
}

type Kind = { _id: string; name: string; description?: string };

export function AdminCategories() {
  useTitle("Kinds of events");
  const q = useQuery({ queryKey: ["categories"], queryFn: async () => (await getAllCategories()).data as Kind[] });
  const { busy, work, note } = useWork(useAgain("categories"));
  const [name, setName] = useState("");
  const [edit, setEdit] = useState<Kind | null>(null);
  return (
    <>
      <h1 className="t-big mb-8">Kinds of events</h1>
      {note}
      <form className="mb-10 flex flex-wrap items-end gap-4" onSubmit={async (e) => { e.preventDefault(); if (name.trim() && (await work("new", () => createCategory({ name: name.trim() }), `${name.trim()} is added.`))) setName(""); }}>
        <Text label="New kind" value={name} onChange={setName} maxLength={40} wrapClass="grow max-w-[420px]" />
        <button className="btn" disabled={!!busy || !name.trim()}>Add</button>
      </form>
      <Load q={q} what="the kinds">
        <ul className="border-t-2 border-ink">
          {q.data?.map((c) => (
            <li key={c._id} className="flex flex-wrap items-center justify-between gap-4 border-b border-line py-3">
              <span className="font-extrabold tracking-tight text-[1.5rem]">{c.name}</span>
              <span>
                <button className="btn btn-line btn-small" onClick={() => setEdit(c)}>Change name</button>
                <button className="link ml-4 min-h-11" disabled={!!busy} onClick={() => work(c._id, () => deleteCategory(c._id), `${c.name} is removed.`)}>Remove</button>
              </span>
            </li>
          ))}
        </ul>
      </Load>
      {edit && (
        <Dialog title="Change name" onClose={() => setEdit(null)}>
          <form className="space-y-6" onSubmit={async (e) => { e.preventDefault(); await work(edit._id, () => updateCategory(edit._id, { name: edit.name.trim() }), "Saved."); setEdit(null); }}>
            <Text label="Name" value={edit.name} onChange={(v) => setEdit({ ...edit, name: v })} />
            <button className="btn" disabled={!!busy || !edit.name.trim()}>Save name</button>
          </form>
        </Dialog>
      )}
    </>
  );
}

type Month = { _id: { year: number; month: number }; totalRevenue: number; totalBookings: number; eventCount: number };

export function AdminRevenue() {
  useTitle("Money");
  const q = useQuery({ queryKey: ["revenue"], queryFn: async () => (await getRevenueAnalytics()).data as Month[] });
  const list = [...(q.data ?? [])].reverse();
  const most = Math.max(1, ...list.map((m) => m.totalRevenue));
  const sum = (k: "totalRevenue" | "totalBookings") => list.reduce((n, m) => n + m[k], 0);
  return (
    <Load q={q} what="the money">
      <h1 className="t-huge">{rupeeSum(sum("totalRevenue"))}</h1>
      <p className="mb-12 mt-3 text-[17px]">paid by buyers for {sum("totalBookings")} tickets</p>
      <Table head={["Month the event was added", "Money", "Tickets", "Events"]} empty={!list.length && "No events yet."}>
        {list.map((m) => (
          <tr key={`${m._id.year}-${m._id.month}`}>
            <td className="whitespace-nowrap font-bold">{new Date(m._id.year, m._id.month - 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</td>
            <td className="w-1/2"><div className="flex items-center gap-4"><span className="h-6 bg-red" aria-hidden="true" style={{ width: `${(m.totalRevenue / most) * 70}%`, minWidth: m.totalRevenue ? 4 : 0 }} /><span className="whitespace-nowrap">{rupeeSum(m.totalRevenue)}</span></div></td>
            <td>{m.totalBookings}</td>
            <td>{m.eventCount}</td>
          </tr>
        ))}
      </Table>
    </Load>
  );
}
