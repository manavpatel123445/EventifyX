import { useId, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { categoryOf, eventPath, shortDate, useEvents } from "../lib/events";
import { count, events_, hasWords } from "../lib/find";
import { city } from "../lib/store";
import { Icon } from "./Icon";

/** The answers appear while you type. Arrow keys and Enter work too. */
export default function Search() {
  const { events } = useEvents();
  const go = useNavigate();
  const id = useId();
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [on, setOn] = useState(-1);
  const q = text.trim();

  const found = useMemo(() => {
    if (!q) return [];
    const like = (s: string) => s.toLowerCase().startsWith(q.toLowerCase());
    return [
      ...events.filter((e) => hasWords(e, q)).slice(0, 5).map((e) => ({ name: e.title, note: `${shortDate(e.startDate)}, ${e.venue.city}`, act: () => go(eventPath(e)) })),
      ...count(events, categoryOf).filter(([k]) => like(k)).map(([k, n]) => ({ name: k, note: events_(n), act: () => go(`/events?kind=${encodeURIComponent(k)}`) })),
      ...count(events, (e) => e.venue.city).filter(([c]) => like(c)).map(([c, n]) => ({ name: `Events in ${c}`, note: events_(n), act: () => (city.set(c), go("/events")) })),
    ];
  }, [events, q, go]);

  const pick = (act: () => void) => {
    act();
    setText("");
    setOpen(false);
    setOn(-1);
    (document.activeElement as HTMLElement | null)?.blur();
  };
  const all = () => go(q ? `/events?q=${encodeURIComponent(q)}` : "/events");
  const show = open && !!q;

  return (
    <form role="search" className="relative w-full" onSubmit={(e) => { e.preventDefault(); pick(found[on]?.act ?? all); }} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"><Icon name="search" size={19} /></span>
      <input className="box !min-h-11 !pl-11" type="search" role="combobox" aria-label="Search events" placeholder="Search events, places, cities" autoComplete="off" value={text}
        aria-expanded={show} aria-controls={id} aria-activedescendant={on >= 0 ? `${id}-${on}` : undefined}
        onFocus={() => setOpen(true)} onChange={(e) => { setText(e.target.value); setOpen(true); setOn(-1); }}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
          if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
          e.preventDefault();
          setOn((o) => Math.max(-1, Math.min(found.length - 1, o + (e.key === "ArrowDown" ? 1 : -1))));
        }} />
      {show && (
        <ul id={id} role="listbox" aria-label="Answers" className="absolute inset-x-0 top-[calc(100%+6px)] z-50 max-h-[60svh] overflow-auto rounded-sm border-2 border-ink bg-white py-1.5 shadow-xl">
          {found.map((f, i) => (
            <li key={f.name + i} id={`${id}-${i}`} role="option" aria-selected={on === i} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(f.act)}
              className={`flex min-h-12 cursor-pointer items-center justify-between gap-4 px-4 py-2 hover:bg-table ${on === i ? "bg-table" : ""}`}>
              <b>{f.name}</b><span className="shrink-0 text-[14px] text-soft">{f.note}</span>
            </li>
          ))}
          {!found.length && <li className="px-4 py-3">Nothing found for “{q}”. Try a city, or a word like music.</li>}
        </ul>
      )}
    </form>
  );
}
