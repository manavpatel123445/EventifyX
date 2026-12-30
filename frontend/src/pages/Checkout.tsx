import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { eventPath, leftOf, longDate, rupeeSum, typeName, useEvent } from "../lib/events";
import { errorText, useUser } from "../lib/session";
import { createCheckoutSession } from "../services/paymentService";
import { faceOf, Ticket } from "../ticket/Ticket";
import { Blank, Empty, Notice, Text, useTitle } from "../ui/kit";
import { SampleNote } from "../ui/Layout";

const isMail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

export default function Checkout() {
  useTitle("Pay");
  const [q] = useSearchParams();
  const { event: e, sample, loading, missing } = useEvent(q.get("eventId") ?? "");
  const user = useUser();
  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (loading) return <div className="wrap py-16"><Blank n={2} /></div>;
  const type = e?.ticketPricing.find((t) => t.type === q.get("type")) ?? e?.ticketPricing[0];
  if (missing || !e || !type)
    return <div className="wrap"><Empty title="There is nothing to pay yet"><Link className="link" to="/events">Choose an event first</Link></Empty></div>;

  const count = Math.max(1, Math.min(Number(q.get("n")) || 1, leftOf(type), 12));
  const total = type.price * count;
  const bad = { name: name.trim().length < 2 ? "Write your name" : "", email: isMail(email) ? "" : "Write an email like name@example.com" };

  const pay = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setTried(true);
    setError("");
    if (bad.name || bad.email || busy) return;
    if (sample) return setError("This is an example event, so you cannot buy a ticket for it.");
    setBusy(true);
    try {
      const { url } = await createCheckoutSession(e._id, [{ type: type.type, quantity: count }], { name: name.trim(), email: email.trim() });
      window.location.assign(url);
    } catch (err) {
      setError(errorText(err, "We could not start the payment. Nothing was paid. Please try again."));
      setBusy(false);
    }
  };

  return (
    <>
      {sample && <SampleNote />}
      <div className="wrap grid items-start gap-12 pb-24 pt-8 lg:grid-cols-[1fr_1.25fr] lg:gap-20 lg:pt-14">
        <form onSubmit={pay} noValidate className="order-2 space-y-6 lg:order-1">
          <h1 className="t-big">Who is coming?</h1>
          {q.get("stopped") && <Notice>You stopped the payment. Nothing was paid.</Notice>}
          <Text label="Your name" autoComplete="name" value={name} onChange={setName} error={tried ? bad.name : ""} />
          <Text label="Email" type="email" autoComplete="email" value={email} onChange={setEmail} error={tried ? bad.email : ""}
            hint={user ? "" : "Later, make an account with this email and your tickets are there."} />
          <dl className="border-y-2 border-ink py-4">
            <div className="flex justify-between py-1"><dt>{count} × {typeName(type.type)}</dt><dd>{type.price ? `${rupeeSum(type.price)} each` : "Free"}</dd></div>
            <div className="flex items-baseline justify-between pt-2 font-bold"><dt>You pay</dt><dd className="t-print text-[3rem]">{rupeeSum(total)}</dd></div>
          </dl>
          {error && <Notice bad>{error}</Notice>}
          <button className="btn w-full" disabled={busy}>{busy ? "One moment" : total ? `Pay ${rupeeSum(total)}` : "Get free tickets"}</button>
          <p className="text-[15px] text-soft">{total ? "You pay on the safe page of Stripe. We never see your card number. " : ""}<Link className="link" to={eventPath(e)}>Back to the event</Link></p>
        </form>
        <div className="order-1 lg:sticky lg:top-8 lg:order-2">
          <div className="drop-shadow-xl"><Ticket face={{ ...faceOf(e), price: rupeeSum(type.price), note: name.trim() ? name.trim().slice(0, 18) : typeName(type.type) }} /></div>
          <p className="mt-6 font-semibold">{longDate(e.startDate)}, {e.startTime}. {e.venue.name}, {e.venue.address}, {e.venue.city}.</p>
        </div>
      </div>
    </>
  );
}
