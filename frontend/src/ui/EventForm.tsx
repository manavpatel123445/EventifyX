import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getAllCategories } from "../services/categoryService";
import { uploadImage, type EventRequestData } from "../services/eventService";
import { rupees, shortDate, TYPE_NAME, weekday, dayKey } from "../lib/events";
import { errorText } from "../lib/session";
import { Ticket } from "../ticket/Ticket";
import { Field, Notice, Text } from "./kit";

type Row = { type: string; price: string; quantity: string };
type Form = { title: string; description: string; category: string; startDate: string; endDate: string; startTime: string; endTime: string; name: string; address: string; city: string; state: string; capacity: string; image: string; spoken: string; minAge: string; notes: string; rows: Row[] };

const EMPTY: Form = { title: "", description: "", category: "", startDate: "", endDate: "", startTime: "19:00", endTime: "22:00", name: "", address: "", city: "", state: "", capacity: "", image: "", spoken: "", minAge: "", notes: "", rows: [{ type: "regular", price: "", quantity: "" }] };

export type Start = Omit<Partial<EventRequestData>, "category"> & { category?: string };

const fromEvent = (e?: Start): Form =>
  !e ? EMPTY : {
    title: e.title ?? "", description: e.description ?? "", category: e.category ?? "",
    startDate: e.startDate ? dayKey(e.startDate) : "", endDate: e.endDate ? dayKey(e.endDate) : "", startTime: e.startTime ?? "", endTime: e.endTime ?? "",
    name: e.venue?.name ?? "", address: e.venue?.address ?? "", city: e.venue?.city ?? "", state: e.venue?.state ?? "", capacity: String(e.venue?.capacity ?? ""),
    image: e.images?.[0] ?? "", spoken: e.spoken ?? "", minAge: e.minAge ? String(e.minAge) : "", notes: e.goodToKnow?.join("\n") ?? "", rows: e.ticketPricing?.map((t) => ({ type: t.type, price: String(t.price), quantity: String(t.quantity) })) ?? EMPTY.rows,
  };

const notesOf = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);

function check(f: Form, isNew: boolean) {
  const bad: Partial<Record<keyof Form, string>> = {};
  if (f.title.trim().length < 3) bad.title = "Use 3 letters or more";
  if (f.description.trim().length < 10) bad.description = "Write one or two sentences";
  if (!f.category) bad.category = "Choose one";
  if (!f.startDate) bad.startDate = "Choose a day";
  else if (isNew && f.startDate < dayKey(new Date())) bad.startDate = "This day is over";
  if (f.endDate && f.endDate < f.startDate) bad.endDate = "This is before the first day";
  if (!f.startTime) bad.startTime = "Choose a time";
  if (!f.endTime || (f.endTime <= f.startTime && (!f.endDate || f.endDate === f.startDate))) bad.endTime = "This must be later than the start. After midnight? Then choose the next day as the last day.";
  for (const k of ["name", "address", "city", "state"] as const) if (!f[k].trim()) bad[k] = "Write this";
  if (f.minAge && !(Number(f.minAge) >= 0 && Number(f.minAge) <= 99)) bad.minAge = "Write a number from 0 to 99";
  const notes = notesOf(f.notes);
  if (notes.length > 8 || notes.some((n) => n.length > 140)) bad.notes = "Use 8 short lines or less";
  const seats = f.rows.reduce((n, r) => n + (Number(r.quantity) || 0), 0);
  if (!(Number(f.capacity) >= 1)) bad.capacity = "Write a number";
  else if (seats > Number(f.capacity)) bad.capacity = `You sell ${seats} tickets, but the place is smaller`;
  if (f.rows.some((r) => r.price === "" || Number(r.price) < 0 || !(Number(r.quantity) >= 1))) bad.rows = "Write a price (0 is free) and how many tickets";
  return bad;
}

export default function EventForm({ start, button, onSend }: { start?: Start; button: string; onSend: (d: EventRequestData) => Promise<void> }) {
  const isNew = !start;
  const [f, setF] = useState<Form>(() => fromEvent(start));
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const { data: cats = [], isError } = useQuery({ queryKey: ["categories"], queryFn: async () => (await getAllCategories()).data as { _id: string; name: string }[] });
  const set = <K extends keyof Form>(k: K) => (v: Form[K]) => setF((o) => ({ ...o, [k]: v }));
  const bad = check(f, isNew);
  const err = (k: keyof Form) => (tried ? bad[k] ?? "" : "");
  const free = Object.keys(TYPE_NAME).filter((t) => !f.rows.some((r) => r.type === t));
  const setRow = (i: number, r: Partial<Row>) => set("rows")(f.rows.map((o, k) => (k === i ? { ...o, ...r } : o)));
  const low = Math.min(...f.rows.map((r) => Number(r.price) || 0));

  const pick = async (file?: File) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return setError("This photo is too big. Use one below 5 MB.");
    setBusy("photo");
    setError("");
    try {
      set("image")(await uploadImage(file));
    } catch (e) {
      setError(errorText(e, "We could not save the photo. You can send the event without it."));
    }
    setBusy("");
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setTried(true);
    setError("");
    if (Object.keys(bad).length) {
      return;
    }
    setBusy("send");
    try {
      await onSend({
        title: f.title.trim(), description: f.description.trim(), category: f.category,
        startDate: f.startDate, endDate: f.endDate || f.startDate, startTime: f.startTime, endTime: f.endTime,
        venue: { name: f.name.trim(), address: f.address.trim(), city: f.city.trim(), state: f.state.trim(), capacity: Number(f.capacity) },
        spoken: f.spoken.trim(), minAge: Number(f.minAge) || 0, goodToKnow: notesOf(f.notes),
        ticketPricing: f.rows.map((r) => ({ type: r.type, price: Number(r.price), quantity: Number(r.quantity) })),
        images: f.image ? [f.image] : [],
      });
    } catch (x) {
      setError(errorText(x, "We could not send this. Please try again."));
    }
    setBusy("");
  };

  return (
    <form noValidate onSubmit={send} className="grid items-start gap-12 lg:grid-cols-[1fr_1.05fr] lg:gap-16">
      <div className="order-2 space-y-6 lg:order-1">
        <Text label="Name of the event" maxLength={100} value={f.title} onChange={set("title")} error={err("title")} />
        <Field label="What happens there" error={err("description")} hint="What do people see, bring and need to know?">
          {(p) => <textarea {...p} maxLength={2000} value={f.description} onChange={(e) => set("description")(e.target.value)} />}
        </Field>
        <Field label="Kind of event" error={err("category") || (isError ? "The server does not answer, so we cannot load the kinds." : "")}>
          {(p) => (
            <select {...p} value={f.category} onChange={(e) => set("category")(e.target.value)} disabled={!isNew}>
              <option value="">Choose</option>
              {cats.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
            </select>
          )}
        </Field>
        <div className="grid gap-x-4 gap-y-6 sm:grid-cols-2">
          <Text label="First day" type="date" value={f.startDate} onChange={set("startDate")} error={err("startDate")} />
          <Text label="Last day" type="date" min={f.startDate} value={f.endDate} onChange={set("endDate")} error={err("endDate")} hint="Leave empty for one day." />
          <Text label="Starts" type="time" value={f.startTime} onChange={set("startTime")} error={err("startTime")} />
          <Text label="Ends" type="time" value={f.endTime} onChange={set("endTime")} error={err("endTime")} />
          <Text label="Name of the place" value={f.name} onChange={set("name")} error={err("name")} />
          <Text label="People who fit in" type="number" min={1} inputMode="numeric" value={f.capacity} onChange={set("capacity")} error={err("capacity")} />
          <Text label="Street and number" wrapClass="sm:col-span-2" value={f.address} onChange={set("address")} error={err("address")} />
          <Text label="City" value={f.city} onChange={set("city")} error={err("city")} />
          <Text label="State" value={f.state} onChange={set("state")} error={err("state")} />
        </div>
        <fieldset className="field">
          <legend>Tickets</legend>
          {f.rows.map((r, i) => (
            <div key={r.type} className="mb-3 grid grid-cols-[1.3fr_1fr_1fr_auto] items-end gap-2 sm:gap-3">
              <select className="box" aria-label="Kind of ticket" value={r.type} onChange={(e) => setRow(i, { type: e.target.value })}>
                {[r.type, ...free].map((t) => <option key={t} value={t}>{TYPE_NAME[t] ?? t}</option>)}
              </select>
              <input className="box" type="number" min={0} inputMode="numeric" placeholder="Price ₹" aria-label="Price in rupees" value={r.price} onChange={(e) => setRow(i, { price: e.target.value })} />
              <input className="box" type="number" min={1} inputMode="numeric" placeholder="Number" aria-label="Number of tickets" value={r.quantity} onChange={(e) => setRow(i, { quantity: e.target.value })} />
              <button type="button" className="link min-h-[52px] px-1 disabled:opacity-30" disabled={f.rows.length === 1} onClick={() => set("rows")(f.rows.filter((_, k) => k !== i))}>Remove</button>
            </div>
          ))}
          {err("rows") && <small className="bad">{err("rows")}</small>}
          {free.length > 0 && <button type="button" className="btn btn-line btn-small mt-2" onClick={() => set("rows")([...f.rows, { type: free[0], price: "", quantity: "" }])}>Add a kind of ticket</button>}
        </fieldset>
        <div className="grid gap-6 sm:grid-cols-2">
          <Text label="Language" placeholder="Hindi, English" maxLength={40} value={f.spoken} onChange={set("spoken")} hint="You can leave this empty." />
          <Text label="Age from" type="number" min={0} max={99} inputMode="numeric" value={f.minAge} onChange={set("minAge")} error={err("minAge")} hint="Empty means everybody." />
        </div>
        <Field label="Good to know" error={err("notes")} hint="One thing on each line, like: Doors open at 18:00">
          {(p) => <textarea {...p} rows={3} value={f.notes} onChange={(e) => set("notes")(e.target.value)} />}
        </Field>
        <Field label="Photo" hint={busy === "photo" ? "Saving the photo" : "JPG, PNG or WebP, below 5 MB. You can leave this out."}>
          {(p) => <input {...p} type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => pick(e.target.files?.[0])} />}
        </Field>
        {tried && Object.keys(bad).length > 0 ? <Notice bad>Some answers are missing. Look for the red words.</Notice> : error && <Notice bad>{error}</Notice>}
        <button className="btn w-full sm:w-auto" disabled={!!busy}>{busy === "send" ? "One moment" : button}</button>
      </div>
      <div className="order-1 lg:sticky lg:top-24 lg:order-2">
        <div className="drop-shadow-xl">
          <Ticket face={{
            title: f.title || "Your event", photo: f.image || undefined, day: f.startDate ? weekday(`${f.startDate}T12:00`) : "Day", date: f.startDate ? shortDate(`${f.startDate}T12:00`) : "Date",
            time: f.startTime || "00:00", place: "City", hall: f.city || "Your city", price: f.rows.some((r) => r.price !== "") ? rupees(low) : "₹", note: f.rows.length > 1 ? "and up" : "One person",
            qr: window.location.origin, tone: "red",
          }} />
        </div>
      </div>
    </form>
  );
}
