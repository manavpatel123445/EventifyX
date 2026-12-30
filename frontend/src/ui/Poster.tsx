import { Link } from "react-router-dom";
import { categoryOf, eventPath, isSoldOut, leftOf, longDate, lowestPrice, photoOf, rupees, type Event } from "../lib/events";
import { toggleSaved, useSaved } from "../lib/saved";
import { useUser } from "../lib/session";
import { Icon } from "./Icon";
import { nth } from "./kit";
import Photo from "./Photo";

const part = (d: string, o: Intl.DateTimeFormatOptions) => new Date(d).toLocaleDateString("en-GB", o);

/** True words about how many tickets are left, or nothing when there are plenty. */
export function hurry(e: Event) {
  if (isSoldOut(e)) return "Sold out";
  const all = e.ticketPricing.reduce((n, t) => n + t.quantity, 0);
  const left = e.ticketPricing.reduce((n, t) => n + leftOf(t), 0);
  return left <= 20 ? `Only ${left} left` : left / all < 0.25 ? "Selling fast" : "";
}
export const manyPrices = (e: Event) => new Set(e.ticketPricing.map((t) => t.price)).size > 1;

export function Heart({ event: e, words }: { event: Event; words?: boolean }) {
  const on = useSaved().includes(e._id);
  const user = useUser();
  return (
    <button type="button" aria-pressed={on} aria-label={words ? undefined : `Save ${e.title}`} onClick={() => toggleSaved(e._id, !!user)}
      className={words ? "btn btn-line btn-small gap-2" : "heart"}>
      <Icon name="heart" full={on} />{words && (on ? "Saved" : "Save")}
    </button>
  );
}

/** An event as a tall ticket: the photo on top, the part with the facts below. */
export default function Poster({ event: e, i = 0 }: { event: Event; i?: number }) {
  const low = lowestPrice(e);
  const note = hurry(e);
  return (
    <article className="poster" style={nth(i)}>
      <Link to={eventPath(e)} aria-label={`${e.title}, ${longDate(e.startDate)}, ${e.startTime}, ${e.venue.city}, ${rupees(low)}${note ? `, ${note}` : ""}`}>
        <div className="poster-photo">
          {photoOf(e) ? <Photo src={photoOf(e)} sizes="(min-width: 1024px) 300px, (min-width: 640px) 33vw, 50vw" first={i < 2} className={isSoldOut(e) ? "grayscale" : ""} /> : <span className="t-print">{categoryOf(e)}</span>}
          {note && <em>{note}</em>}
        </div>
        <div className="poster-stub">
          <p className="poster-day">{part(e.startDate, { weekday: "short" })}<b>{part(e.startDate, { day: "numeric" })}</b>{part(e.startDate, { month: "short" })}</p>
          <div className="min-w-0">
            <h3>{e.title}</h3>
            <p className="poster-where">{e.startTime}, {e.venue.city}</p>
            <p className="poster-price"><b>{rupees(low)}</b>{low > 0 && manyPrices(e) ? " and up" : ""}</p>
          </div>
        </div>
      </Link>
      <Heart event={e} />
    </article>
  );
}

export function PosterBlank({ n = 8 }: { n?: number }) {
  return (
    <div className="posters" role="status" aria-label="Loading">
      {Array.from({ length: n }, (_, i) => <div key={i} className="aspect-[4/6.300] animate-pulse rounded-sm bg-table" />)}
    </div>
  );
}
