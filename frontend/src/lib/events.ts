import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getAllEvents, getEventById, type Event } from "../services/eventService";
import sampleData from "../data/sample-events.json";

export type { Event };

/* ---------- words and numbers ---------- */

export const TYPE_NAME: Record<string, string> = { early_bird: "Early bird", regular: "Regular", premium: "Premium", vip: "VIP" };
export const typeName = (t: string) => TYPE_NAME[t] ?? t;

export const rupees = (n: number) => (n > 0 ? `₹${n.toLocaleString("en-IN")}` : "Free");
export const rupeeSum = (n: number) => `₹${n.toLocaleString("en-IN")}`;

const fmt = (o: Intl.DateTimeFormatOptions) => (d: string | Date) => new Date(d).toLocaleDateString("en-GB", o);
export const weekday = fmt({ weekday: "long" });
export const shortDate = fmt({ day: "numeric", month: "short" });
export const longDate = fmt({ weekday: "long", day: "numeric", month: "long" });
export const fullDate = fmt({ day: "numeric", month: "short", year: "numeric" });

export const dayKey = (d: string | Date) => {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
};

export const leftOf = (t: { quantity: number; sold?: number }) => Math.max(0, t.quantity - (t.sold ?? 0));
export const isSoldOut = (e: Event) => e.ticketPricing.length > 0 && e.ticketPricing.every((t) => leftOf(t) === 0);
export const lowestPrice = (e: Event) => {
  const open = e.ticketPricing.filter((t) => leftOf(t) > 0);
  const list = open.length ? open : e.ticketPricing;
  return list.length ? Math.min(...list.map((t) => t.price)) : 0;
};
export const photoOf = (e: { images?: string[] }) => e.images?.[0] ?? "";
export const categoryOf = (e: Event) => e.category?.name ?? "Other";
export const eventPath = (e: Pick<Event, "slug" | "_id">) => `/events/${e.slug || e._id}`;

/* ---------- example events: only for when the server is not answering ---------- */

const at = (inDays: number) => {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + inDays);
  return d.toISOString();
};

export const sampleEvents: Event[] = sampleData.map((s) => ({
  _id: s.slug,
  slug: s.slug,
  title: s.title,
  description: s.description,
  category: { _id: s.category, name: s.category },
  startDate: at(s.inDays),
  endDate: at(s.inDays),
  startTime: s.startTime,
  endTime: s.endTime,
  venue: s.venue,
  ticketPricing: s.ticketPricing.map((t) => ({ ...t, sold: 0 })),
  images: [s.photo],
  spoken: s.spoken,
  minAge: s.minAge,
  goodToKnow: s.goodToKnow,
  eventManager: { _id: "sample", name: "EventifyX", email: "" },
  status: "upcoming",
  isPublic: true,
  totalBookings: 0,
  totalRevenue: 0,
  tags: [],
  createdAt: at(-10),
  updatedAt: at(-10),
}));

/** A free server needs up to a minute to wake up. After five seconds we show the examples. */
function useSlow(waiting: boolean) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const t = setTimeout(() => setSlow(true), 5000);
    return () => clearTimeout(t);
  }, [waiting]);
  return slow;
}

export function useEvents() {
  const q = useQuery({
    queryKey: ["events"],
    queryFn: async () => (await getAllEvents({ limit: 100, sortBy: "startDate", sortOrder: "asc" })).data.events as Event[],
  });
  const slow = useSlow(q.isPending);
  const sample = !q.data && (q.isError || slow);
  return { events: q.data ?? (sample ? sampleEvents : []), sample, loading: q.isPending && !slow };
}

export function useEvent(id: string) {
  const q = useQuery({
    queryKey: ["event", id],
    enabled: !!id,
    queryFn: async () => (await getEventById(id)).data as Event,
    retry: (n, err) => (err as { response?: { status?: number } }).response?.status !== 404 && n < 1,
  });
  const slow = useSlow(q.isPending && !!id);
  const status = (q.error as { response?: { status?: number } } | null)?.response?.status;
  const example = !q.data && (q.isError || slow) && status !== 404 ? sampleEvents.find((e) => e.slug === id) : undefined;
  return {
    event: q.data ?? example,
    sample: !!example,
    loading: q.isPending && !slow,
    missing: !q.data && !example && (q.isError || slow),
  };
}
