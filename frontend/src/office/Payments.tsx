import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { fullDate, rupeeSum } from "../lib/events";
import { getPaymentLogs } from "../services/paymentService";
import { useTitle } from "../ui/kit";
import { Load, Pages, State, Table } from "./parts";

export default function Payments() {
  useTitle("Payments");
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [eventName, setEventName] = useState("");
  const q = useQuery({ queryKey: ["payments", page, status, eventName], placeholderData: keepPreviousData, queryFn: () => getPaymentLogs({ page, limit: 20, ...(status ? { status } : {}), ...(eventName ? { eventName } : {}) }) });
  return (
    <>
      <h1 className="t-big mb-8">Payments</h1>
      <div className="mb-8 grid gap-4 sm:grid-cols-[2fr_1fr]">
        <div className="field"><label htmlFor="pe">Event</label><input id="pe" type="search" className="box" value={eventName} onChange={(e) => { setEventName(e.target.value); setPage(1); }} /></div>
        <div className="field"><label htmlFor="ps">State</label>
          <select id="ps" className="box" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">All</option><option value="succeeded">Paid</option><option value="reserved">Started</option><option value="expired">Not paid</option><option value="refunding">Money on the way</option><option value="refunded">Money back</option>
          </select>
        </div>
      </div>
      <Load q={q} what="the payments">
        <Table head={["Day", "Event", "Buyer", "Money", "State"]} empty={!q.data?.data.length && "No payments here yet."}>
          {q.data?.data.map((p) => (
            <tr key={p._id}>
              <td className="whitespace-nowrap">{fullDate(p.createdAt)}</td>
              <td className="font-bold">{typeof p.event === "object" ? p.event?.title ?? "Removed event" : ""}</td>
              <td>{typeof p.user === "object" && p.user ? <>{p.user.name}<br /><span className="text-soft">{p.user.email}</span></> : "Guest"}</td>
              <td className="whitespace-nowrap">{rupeeSum(p.amount)}</td>
              <td><State s={p.status} /></td>
            </tr>
          ))}
        </Table>
        <Pages page={page} pages={q.data?.pagination?.totalPages ?? 1} go={setPage} />
      </Load>
    </>
  );
}
