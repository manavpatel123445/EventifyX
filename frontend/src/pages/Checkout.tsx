import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { eventPath, leftOf, longDate, photoOf, rupeeSum, typeName, useEvent } from "../lib/events";
import { mailGuess } from "../lib/mailGuess";
import { addOrder, waiting } from "../lib/orders";
import { errorText, useUser } from "../lib/session";
import { createCheckoutSession } from "../services/paymentService";
import { Blank, Empty, Notice, Text, useTitle } from "../ui/kit";
import { SampleNote } from "../ui/Layout";
import Photo from "../ui/Photo";

const isMail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

export default function Checkout() {
  useTitle("Pay");
  const [q] = useSearchParams();
  const { event: e, sample, loading, missing } = useEvent(q.get("eventId") ?? "");
  const user = useUser();
  const client = useQueryClient();
  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  /* "Back" on the payment page shows this page as it was, with a button that still waits. Wake it up. */
  useEffect(() => {
    const awake = (ev: PageTransitionEvent) => ev.persisted && setBusy(false);
    addEventListener("pageshow", awake);
    return () => removeEventListener("pageshow", awake);
  }, []);

  if (loading) return <div className="wrap py-16"><Blank n={2} /></div>;
  /* The address keeps the order: t=regular:2,vip:1 */
  const order = (q.get("t") ?? "").split(",").flatMap((x) => {
    const [name, n] = x.split(":");
    const type = e?.ticketPricing.find((t) => t.type === name);
    const count = type ? Math.min(Math.floor(Number(n)) || 0, leftOf(type), 12) : 0;
    return type && count > 0 ? [{ ...type, count }] : [];
  });
  if (missing || !e || !order.length)
    return <div className="wrap"><Empty title="There is nothing to pay yet"><Link className="link" to="/events">Choose an event first</Link></Empty></div>;

  const total = order.reduce((n, t) => n + t.price * t.count, 0);
  const many = order.reduce((n, t) => n + t.count, 0);
  const bad = { name: name.trim().length < 2 ? "Write your name" : "", email: isMail(email) ? "" : "Write an email like name@example.com" };

  const guess = mailGuess(email);

  const pay = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setTried(true);
    setError("");
    if (bad.name || bad.email || busy) return;
    if (sample) return setError("This is an example event, so you cannot buy a ticket for it.");
    setBusy(true);
    try {
      const { id, url } = await createCheckoutSession(e._id, order.map((t) => ({ type: t.type, quantity: t.count })), { name: name.trim(), email: email.trim() }, waiting.get()?.id);
      if (!user) addOrder({ id, email: email.trim().toLowerCase() });
      if (total) waiting.set({ id, back: `/checkout?${q}` });
      window.location.assign(url);
    } catch (err) {
      setError(errorText(err, "We could not start the payment. Nothing was paid. Please try again."));
      /* The number of tickets that are left may be different now. */
      if ((err as { response?: { status?: number } }).response?.status === 409) client.invalidateQueries({ queryKey: ["event"] });
      setBusy(false);
    }
  };

  return (
    <>
      {sample && <SampleNote />}
      <div className="wrap pb-16 pt-6 md:pt-8">
        <ol className="flex gap-2 text-[14px] font-bold" aria-label="Steps">
          {[["Tickets", eventPath(e)], ["Your details"], ["Payment"]].slice(0, total ? 3 : 2).map(([name, to], i) => (
            <li key={name} aria-current={i === 1 ? "step" : undefined} className={`flex-1 border-t-4 pt-1.5 ${i < 2 ? "border-red" : "border-line text-soft"}`}>
              {to ? <Link className="hover:underline" to={to}>{i + 1}. {name}</Link> : `${i + 1}. ${name}`}
            </li>
          ))}
        </ol>
        <div className="mt-7 grid items-start gap-8 lg:grid-cols-[1fr_440px] lg:gap-16">
          <form onSubmit={pay} noValidate className="max-w-[520px] space-y-4">
            <h1 className="t-huge">Who is coming?</h1>
            <Text label="Your name" autoComplete="name" value={name} onChange={setName} error={tried ? bad.name : ""} />
            <Text label="Email" type="email" autoComplete="email" value={email} onChange={setEmail} error={tried ? bad.email : ""}
              hint="Your tickets belong to this email, so check it well." />
            {guess && <p className="text-[15px]" role="status">Did you mean <button type="button" className="link min-h-11 font-bold" onClick={() => setEmail(guess)}>{guess}</button>?</p>}
            {error && <Notice bad>{error}</Notice>}
            <button className="btn w-full" disabled={busy}>{busy ? "One moment" : total ? `Pay ${rupeeSum(total)}` : `Get ${many === 1 ? "my free ticket" : "my free tickets"}`}</button>
            {total > 0 && <p className="text-[14px] text-soft">You pay on the safe page of Stripe. We keep your tickets for 30 minutes while you pay, and never see your card number.</p>}
          </form>
          <aside aria-label="Your order" className="stub order-first lg:order-none">
            <div className="flex gap-4">
              {photoOf(e) && <Photo src={photoOf(e)} sizes="84px" className="size-[84px] shrink-0 rounded-sm object-cover" />}
              <div><h2 className="t-mid">{e.title}</h2><p className="mt-1 text-[15px]">{longDate(e.startDate)}, {e.startTime}<br />{e.venue.name}, {e.venue.city}</p></div>
            </div>
            <dl className="mt-4 border-t border-ink/20 pt-2">
              {order.map((t) => <div key={t.type} className="flex justify-between py-1"><dt>{t.count} × {typeName(t.type)}</dt><dd>{rupeeSum(t.price * t.count)}</dd></div>)}
              <div className="flex justify-between py-1"><dt>Booking fee</dt><dd>₹0</dd></div>
              <div className="mt-2 flex justify-between border-t border-ink/20 pt-3 text-[18px] font-extrabold"><dt>You pay</dt><dd>{rupeeSum(total)}</dd></div>
            </dl>
            <Link className="link mt-2 inline-flex min-h-11 items-center text-[15px]" to={eventPath(e)}>Change tickets</Link>
          </aside>
        </div>
      </div>
    </>
  );
}
