import { lazy, Suspense, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { useUser } from "../lib/session";
import { boughtFace, bySession, fileName } from "../ticket/bought";
import { saveToCalendar } from "../lib/calendar";
import { downloadTicket } from "../ticket/print";
import { Ticket } from "../ticket/Ticket";
import { Empty, useTitle } from "../ui/kit";

const Stage = lazy(() => import("../ticket/Stage"));

/** Stripe tells our server about the payment. That can take some seconds, so we ask again until the tickets are there. */
export default function Done() {
  useTitle("Your tickets");
  const [q] = useSearchParams();
  const id = q.get("session_id") ?? "";
  const user = useUser();
  const [flat, setFlat] = useState(false);
  const { data, failureCount, isError } = useQuery({ queryKey: ["session", id], enabled: !!id, queryFn: () => bySession(id), retry: 20, retryDelay: 2500 });
  const faces = useMemo(() => (data?.length ? [boughtFace(data[0])] : []), [data]);

  if (!id || isError)
    return (
      <div className="wrap"><Empty title={id ? "Your ticket needs more time" : "No payment here"}>
        {id ? <>If you paid, your money is safe. Look again in some minutes on <Link className="link" to="/my-tickets">My tickets</Link>, or <Link className="link" to="/contact">write to us</Link>.</> : <Link className="link" to="/events">Find an event</Link>}
      </Empty></div>
    );
  if (!data?.length)
    return (
      <div className="wrap py-24 text-center" role="status">
        <h1 className="t-big">Printing your ticket</h1>
        <p className="mt-5">{failureCount > 4 ? "This takes longer than normal. Please keep this page open." : "This takes some seconds."}</p>
      </div>
    );

  return (
    <div className="table-light">
      <div className="wrap pb-20 pt-6 text-center md:pt-10">
        <h1 className="t-huge">See you there.</h1>
        <p className="mt-4 text-[17px]">{data.length === 1 ? "Your ticket is ready." : `Your ${data.length} tickets are ready.`} Show the QR code at the door.</p>
        {flat ? (
          <div className="mx-auto my-10 max-w-3xl"><Ticket face={faces[0]} /></div>
        ) : (
          <div className="relative h-[230px] md:h-[min(46svh,400px)]" role="img" aria-label={`Ticket for ${faces[0].title}`}><Suspense fallback={null}><Stage faces={faces} solo onFail={() => setFlat(true)} /></Suspense></div>
        )}
        <div className="flex flex-wrap justify-center gap-4">
          <button className="btn" onClick={async () => { for (const t of data) await downloadTicket(boughtFace(t), fileName(t)); }}>Save {data.length === 1 ? "ticket" : "tickets"} as picture</button>
          {data[0].event && <button className="btn btn-line" onClick={() => saveToCalendar(data[0].event!)}>Add to calendar</button>}
          {user ? <Link className="btn btn-line" to="/my-tickets">My tickets</Link> : <Link className="btn btn-line" to="/register">Make an account to keep them</Link>}
        </div>
      </div>
    </div>
  );
}
