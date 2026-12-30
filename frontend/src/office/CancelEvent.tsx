import { useState } from "react";
import type { Event } from "../lib/events";
import { errorText } from "../lib/session";
import { cancelEvent } from "../services/eventService";
import { Dialog, Field, Notice } from "../ui/kit";

/** Ask before an event is cancelled, because the money goes back to all buyers. */
export default function CancelEvent({ event: e, onClose, onDone }: { event: Event; onClose: () => void; onDone: () => unknown }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [answer, setAnswer] = useState("");
  const sold = e.ticketPricing.reduce((n, t) => n + (t.sold ?? 0), 0);

  const stop = async () => {
    setBusy(true);
    setError("");
    try {
      const { data } = await cancelEvent(e._id, reason.trim());
      setAnswer(!sold ? "The event is cancelled." : data.waiting ? `The event is cancelled. ${data.refunded} orders are paid back. ${data.waiting} did not work yet, and the server tries them again.` : "The event is cancelled, and all buyers get their money back.");
      await onDone();
    } catch (x) {
      setError(errorText(x, "We could not cancel the event. Please try again."));
    }
    setBusy(false);
  };

  return (
    <Dialog title={answer ? e.title : `Cancel ${e.title}?`} onClose={onClose}>
      {answer ? <Notice>{answer}</Notice> : (
        <div className="space-y-5">
          <p>Nobody can buy a ticket any more. You cannot undo this. {sold > 0 && <b>{sold === 1 ? "1 ticket is" : `${sold} tickets are`} sold. Everybody who paid gets all the money back on their card.</b>}</p>
          <Field label="Why? The buyers can read this." hint="You can leave this empty.">{(p) => <textarea {...p} rows={2} maxLength={300} value={reason} onChange={(ev) => setReason(ev.target.value)} />}</Field>
          {error && <Notice bad>{error}</Notice>}
          <button className="btn btn-ink" disabled={busy} onClick={stop}>{busy ? "One moment" : "Cancel the event"}</button>
        </div>
      )}
    </Dialog>
  );
}
