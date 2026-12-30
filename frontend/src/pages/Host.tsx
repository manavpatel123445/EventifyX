import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { fullDate } from "../lib/events";
import { errorText, useUser } from "../lib/session";
import { getUserRequest, submitEventManagerRequest } from "../services/eventManagerRequestService";
import { createEventRequest, getMyEventRequests, type EventRequest } from "../services/eventService";
import EventForm from "../ui/EventForm";
import { Empty, Field, Notice, useTitle } from "../ui/kit";

const STATE = { pending: "We are looking at it", approved: "Online", rejected: "Not accepted" };

export function CreateEvent() {
  useTitle("Host an event");
  const [sent, setSent] = useState("");
  return (
    <div className="wrap pb-24 pt-8 md:pt-12">
      <h1 className="t-huge max-w-[7em]">Host an event</h1>
      {sent ? (
        <Empty title={`${sent} is with us now`}>
          <p>We look at every event before it goes online. You see the answer on the page of your requests.</p>
          <p className="mt-6 flex flex-wrap gap-4"><Link className="btn" to="/my-events">See my requests</Link><button className="btn btn-line" onClick={() => setSent("")}>Send another event</button></p>
        </Empty>
      ) : (
        <>
          <p className="mb-12 mt-5 max-w-[46ch] text-[20px]">Write the details, and your ticket is printed while you type. We look at every event before it goes online.</p>
          <EventForm button="Send event" onSend={async (d) => { await createEventRequest(d); setSent(d.title); window.scrollTo(0, 0); }} />
        </>
      )}
    </div>
  );
}

export function MyRequests() {
  useTitle("My event requests");
  const { data = [], isPending, error } = useQuery({ queryKey: ["my-requests"], queryFn: async () => (await getMyEventRequests({ limit: 100 })).data.requests as EventRequest[] });
  return (
    <div className="wrap pb-24 pt-8 md:pt-12">
      <h1 className="t-huge">My requests</h1>
      <div className="mt-10">
        {isPending ? <p role="status">Loading</p> : error ? <Notice bad>{errorText(error, "We could not load your requests.")}</Notice> : !data.length ? (
          <Empty title="No requests yet"><Link className="link" to="/create-event">Host an event</Link></Empty>
        ) : (
          <ul className="border-t-2 border-ink">
            {data.map((r) => (
              <li key={r._id} className="grid gap-2 border-b border-line py-6 md:grid-cols-[1fr_auto] md:gap-10">
                <div>
                  <h2 className="t-mid">{r.title}</h2>
                  <p className="mt-2">{fullDate(r.startDate)}, {r.startTime}, {r.venue.city}</p>
                  {r.adminNotes && <p className="mt-2 max-w-[60ch]"><b>Answer:</b> {r.adminNotes}</p>}
                </div>
                <p className="font-bold md:text-right">
                  <span className={`inline-block px-3 py-1.5 ${r.status === "approved" ? "bg-red" : r.status === "pending" ? "bg-table" : "bg-ink text-white"}`}>{STATE[r.status]}</span>
                  {r.status === "approved" && <><br /><Link className="link mt-3 inline-block" to={`/events/${typeof r.approvedEvent === "string" ? r.approvedEvent : (r.approvedEvent as unknown as { slug?: string })?.slug}`}>See the page</Link></>}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function BecomeHost() {
  useTitle("Become a host");
  const user = useUser();
  const client = useQueryClient();
  const { data, isPending } = useQuery({ queryKey: ["host-request"], queryFn: async () => (await getUserRequest()).data as { status: keyof typeof STATE; adminResponse?: string } | null, retry: false });
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const done = user?.role !== "user" || data?.status === "approved";
  return (
    <div className="wrap max-w-[860px] pb-24 pt-8 md:pt-12">
      <h1 className="t-huge">Become a host</h1>
      <div className="mt-10 space-y-6">
        {isPending ? null : done ? <Notice>You are a host. Log out and in again if you do not see your host pages.</Notice> : data?.status === "pending" ? <Notice>We have your request and are looking at it.</Notice> : (
          <form className="space-y-6" onSubmit={async (e) => {
            e.preventDefault();
            if (reason.trim().length < 10) return setError("Write one or two sentences.");
            setError("");
            try {
              await submitEventManagerRequest({ reason: reason.trim() });
              client.invalidateQueries({ queryKey: ["host-request"] });
            } catch (x) {
              setError(errorText(x, "We could not send this."));
            }
          }}>
            {data?.status === "rejected" && <Notice>We did not accept your last request. {data.adminResponse}</Notice>}
            <p>Do you want to host more than one event? Tell us what you plan. For one event, you can <Link className="link" to="/create-event">send it at once</Link>.</p>
            <Field label="What do you plan?" error={error}>{(p) => <textarea {...p} value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
            <button className="btn">Send request</button>
          </form>
        )}
      </div>
    </div>
  );
}
