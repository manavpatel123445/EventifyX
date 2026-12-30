import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { categoryOf, longDate, useEvents, type Event } from "../lib/events";
import { count, events_, find, PRICES, readWish, SORT, spokenIn, WHEN, type Wish } from "../lib/find";
import { city } from "../lib/store";
import DayStrip from "../ui/DayStrip";
import { Icon } from "../ui/Icon";
import { Deal, Dialog, Empty, useTitle } from "../ui/kit";
import { SampleNote } from "../ui/Layout";
import Poster, { PosterBlank } from "../ui/Poster";

const nameOf = (list: readonly (readonly [string, string])[], v: string) => list.find(([k]) => k === v)?.[1] ?? v;
type Set = (change: Partial<Wish>) => void;

/** Every choice shows how many events it has, so nobody presses a dead end. */
function Filters({ events, wish, here, set }: { events: Event[]; wish: Wish; here: string; set: Set }) {
  const n = (change: Partial<Wish>) => find(events, { ...wish, ...change }, here).length;
  const kinds = count(events, categoryOf).map(([k]) => k);
  const spoken = count(events, spokenIn).map(([k]) => k);
  const one = (key: "when" | "price" | "spoken", list: readonly (readonly [string, string])[]) =>
    list.map(([v, name]) => {
      const c = n({ [key]: v, ...(key === "when" ? { day: "" } : {}) });
      return <Choice key={v} on={wish[key] === v} name={name} n={c} press={() => set({ [key]: wish[key] === v ? "" : v, ...(key === "when" ? { day: "" } : {}) })} />;
    });
  return (
    <div className="space-y-5">
      <Group name="Kind">{kinds.map((k) => <Choice key={k} on={wish.kind.includes(k)} name={k} n={n({ kind: [k] })} press={() => set({ kind: wish.kind.includes(k) ? wish.kind.filter((x) => x !== k) : [...wish.kind, k] })} />)}</Group>
      <Group name="Price">{one("price", PRICES)}</Group>
      <Group name="When">{one("when", WHEN)}</Group>
      {spoken.length > 1 && <Group name="Language">{one("spoken", spoken.map((s) => [s, s] as const))}</Group>}
    </div>
  );
}
const Group = ({ name, children }: { name: string; children: React.ReactNode }) => (
  <fieldset><legend className="mb-1 font-extrabold">{name}</legend>{children}</fieldset>
);
const Choice = ({ on, name, n, press }: { on: boolean; name: string; n: number; press: () => void }) => (
  <button type="button" aria-pressed={on} disabled={!n && !on} onClick={press} className="group flex min-h-11 lg:min-h-[34px] w-full items-center gap-2.5 text-left disabled:text-soft/70">
    <span className={`grid size-[19px] shrink-0 place-items-center rounded-[3px] border-2 ${on ? "border-ink bg-ink text-white" : "border-ink/45 group-enabled:group-hover:border-ink"}`}>{on && <svg viewBox="0 0 12 12" width="14" aria-hidden="true"><path d="M2 6.500 5 9.500 10 3" fill="none" stroke="currentColor" strokeWidth="2.200" /></svg>}</span>
    <span className={on ? "font-bold" : ""}>{name}</span><span className="ml-auto text-[14px] text-soft">{n}</span>
  </button>
);

export default function Events() {
  const { events, sample, loading } = useEvents();
  const [p, setP] = useSearchParams();
  const here = city.use();
  const [open, setOpen] = useState(false);
  const wish = useMemo(() => readWish(p), [p]);
  useTitle(here ? `Events in ${here}` : "Events");

  /* A link can name a city. Then this becomes the chosen city. */
  const linked = p.get("city");
  useEffect(() => {
    if (linked === null) return;
    city.set(linked);
    setP((o) => (o.delete("city"), o), { replace: true });
  }, [linked, setP]);

  const set: Set = (change) => {
    const n = new URLSearchParams(p);
    for (const [k, v] of Object.entries(change)) {
      const text = Array.isArray(v) ? v.join("|") : v;
      if (text) n.set(k, text);
      else n.delete(k);
    }
    setP(n, { replace: true, preventScrollReset: true });
  };
  const found = find(events, wish, here);
  const tags: [string, Partial<Wish>][] = [
    ...(wish.q ? [[`“${wish.q}”`, { q: "" }] as [string, Partial<Wish>]] : []),
    ...(wish.day ? [[longDate(`${wish.day}T12:00`), { day: "" }] as [string, Partial<Wish>]] : []),
    ...(wish.when ? [[nameOf(WHEN, wish.when), { when: "" }] as [string, Partial<Wish>]] : []),
    ...wish.kind.map((k) => [k, { kind: wish.kind.filter((x) => x !== k) }] as [string, Partial<Wish>]),
    ...(wish.price ? [[nameOf(PRICES, wish.price), { price: "" }] as [string, Partial<Wish>]] : []),
    ...(wish.spoken ? [[wish.spoken, { spoken: "" }] as [string, Partial<Wish>]] : []),
  ];
  const clear = () => setP(wish.sort ? { sort: wish.sort } : {}, { replace: true, preventScrollReset: true });
  const panel = <Filters events={events} wish={wish} here={here} set={set} />;

  return (
    <>
      {sample && <SampleNote />}
      <div className="wrap pb-16 pt-5 md:pt-7">
        <h1 className="t-big">{here ? `Events in ${here}` : "All events"}</h1>
        <div className="mt-4">{loading ? <div className="h-[72px] animate-pulse bg-table" /> : <DayStrip events={find(events, { ...wish, day: "", when: "" }, here)} day={wish.day} onPick={(day) => set({ day, when: "" })} onLater={() => set({ when: "later", day: "" })} />}</div>
        <div className="mt-6 grid gap-10 lg:grid-cols-[200px_1fr]">
          <aside className="hidden lg:block" aria-label="Filters">{!loading && panel}</aside>
          <div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5">
              <p className="mr-auto text-[17px] font-bold max-sm:w-full" aria-live="polite">{!loading && events_(found.length)}</p>
              <button type="button" className="btn btn-line btn-small gap-2 lg:!hidden" onClick={() => setOpen(true)}><Icon name="filter" />Filters{tags.length > 0 && ` (${tags.length})`}</button>
              <select aria-label="Sort" className="box !min-h-10 !w-auto max-sm:flex-1 !py-1.5 font-semibold" value={wish.sort} onChange={(e) => set({ sort: e.target.value })}>
                {SORT.map(([v, name]) => <option key={v} value={v}>{name}</option>)}
              </select>
            </div>
            {tags.length > 0 && (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {tags.map(([name, off]) => <button key={name} type="button" className="chip flex items-center gap-2 !border-ink" aria-label={`Remove ${name}`} onClick={() => set(off)}>{name}<Icon name="close" size={15} /></button>)}
                <button type="button" className="link ml-2 min-h-11" onClick={clear}>Clear all</button>
              </div>
            )}
            <div className="mt-6">
              {loading ? <PosterBlank /> : found.length ? (
                <Deal key={p.toString() + here} className="posters">{found.map((e, i) => <Poster key={e._id} event={e} i={i} />)}</Deal>
              ) : (
                <Empty title={tags.length ? "No event fits this" : "No events are planned here yet"}>
                  <div className="flex flex-wrap gap-3">
                    {tags.length > 0 && <button type="button" className="btn" onClick={clear}>Clear the filters</button>}
                    {here && <button type="button" className="btn btn-line" onClick={() => city.set("")}>Look in all cities</button>}
                  </div>
                </Empty>
              )}
            </div>
          </div>
        </div>
      </div>
      {open && (
        <Dialog title="Filters" onClose={() => setOpen(false)}>
          {panel}
          <div className="sticky bottom-0 -mx-5 -mb-5 mt-6 sm:-mx-7 sm:-mb-7 flex gap-3 border-t border-line bg-white p-4">
            <button type="button" className="btn flex-1" onClick={(e) => e.currentTarget.closest("dialog")?.close()}>Show {events_(found.length)}</button>
            {tags.length > 0 && <button type="button" className="link min-h-11 px-3" onClick={clear}>Clear</button>}
          </div>
        </Dialog>
      )}
    </>
  );
}
