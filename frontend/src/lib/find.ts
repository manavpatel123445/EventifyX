import { categoryOf, dayKey, lowestPrice, type Event } from "./events";

export const PRICES = [["free", "Free"], ["500", "Up to ₹500"], ["1000", "₹501 to ₹1,000"], ["more", "Over ₹1,000"]] as const;
export const WHEN = [["today", "Today"], ["weekend", "This weekend"], ["week", "Next 7 days"], ["later", "After 14 days"]] as const;
export const SORT = [["", "Soonest first"], ["cheap", "Lowest price first"], ["dear", "Highest price first"]] as const;

export type Wish = { q: string; day: string; when: string; kind: string[]; price: string; spoken: string; sort: string };
export const readWish = (p: URLSearchParams): Wish => ({
  q: p.get("q") ?? "", day: p.get("day") ?? "", when: p.get("when") ?? "", kind: (p.get("kind") ?? "").split("|").filter(Boolean),
  price: p.get("price") ?? "", spoken: p.get("spoken") ?? "", sort: p.get("sort") ?? "",
});

export const plusDays = (n: number) => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
};
export const isOn = (e: Event, day: string) => dayKey(e.startDate) <= day && dayKey(e.endDate) >= day;

function inTime(e: Event, when: string) {
  const [start, end, key] = [dayKey(e.startDate), dayKey(e.endDate), (n: number) => dayKey(plusDays(n))];
  if (when === "today") return isOn(e, key(0));
  if (when === "week") return start <= key(7) && end >= key(0);
  if (when === "later") return end >= key(14);
  if (when !== "weekend") return true;
  const d = new Date().getDay();
  const sat = d === 0 ? -1 : 6 - d;
  return start <= key(sat + 1) && end >= key(Math.max(0, sat));
}
function inPrice(e: Event, price: string) {
  const p = lowestPrice(e);
  return !price || (price === "free" ? p === 0 : price === "500" ? p <= 500 : price === "1000" ? p > 500 && p <= 1000 : p > 1000);
}
export const spokenIn = (e: Event) => (e.spoken ?? "").split(",").map((s) => s.trim()).filter(Boolean);
export const hasWords = (e: Event, q: string) => {
  const all = `${e.title} ${e.venue.name} ${e.venue.city} ${categoryOf(e)} ${e.description}`.toLowerCase();
  return q.toLowerCase().split(/\s+/).every((w) => all.includes(w));
};

export function find(events: Event[], w: Partial<Wish>, city = "") {
  const list = events.filter(
    (e) => (!city || e.venue.city === city) && (!w.q || hasWords(e, w.q)) && (!w.day || isOn(e, w.day)) && (!w.when || inTime(e, w.when)) &&
      (!w.kind?.length || w.kind.includes(categoryOf(e))) && inPrice(e, w.price ?? "") && (!w.spoken || spokenIn(e).includes(w.spoken)),
  );
  if (w.sort) list.sort((a, b) => (lowestPrice(a) - lowestPrice(b)) * (w.sort === "cheap" ? 1 : -1));
  return list;
}

/** Names with their number, biggest first. */
export function count(events: Event[], of: (e: Event) => string | string[]) {
  const m = new Map<string, number>();
  events.forEach((e) => [of(e)].flat().forEach((k) => m.set(k, (m.get(k) ?? 0) + 1)));
  return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
export const events_ = (n: number) => `${n} ${n === 1 ? "event" : "events"}`;
