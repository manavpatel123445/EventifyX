import { Link } from "react-router-dom";
import { useEvents } from "../lib/events";
import { useSaved } from "../lib/saved";
import { useUser } from "../lib/session";
import { Deal, Empty, useTitle } from "../ui/kit";
import { SampleNote } from "../ui/Layout";
import Poster, { PosterBlank } from "../ui/Poster";

export default function Saved() {
  useTitle("Saved events");
  const { events, sample, loading } = useEvents();
  const ids = useSaved();
  const user = useUser();
  const list = events.filter((e) => ids.includes(e._id));
  return (
    <>
      {sample && <SampleNote />}
      <div className="wrap pb-16 pt-6 md:pt-8">
        <h1 className="t-huge">Saved events</h1>
        {loading ? <div className="mt-10"><PosterBlank n={4} /></div> : list.length ? (
          <>
            {!user && <p className="mt-5">Your hearts are in this browser only. <Link className="link" to="/login">Log in</Link> to see them on your phone too.</p>}
            <Deal className="posters mt-10">{list.map((e, i) => <Poster key={e._id} event={e} i={i} />)}</Deal>
          </>
        ) : (
          <Empty title="Nothing here yet">Press the heart on an event to keep it here. <Link className="link" to="/events">See all events</Link></Empty>
        )}
      </div>
    </>
  );
}
