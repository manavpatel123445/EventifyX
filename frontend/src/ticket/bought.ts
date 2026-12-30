import axiosInstance from "../services/axiosInstance";
import { rupees, shortDate, typeName, weekday } from "../lib/events";
import type { TicketFace } from "./print";

export type Bought = {
  _id: string;
  type: string;
  price: number;
  status: "active" | "used" | "cancelled" | "refunded";
  /** The number on the ticket. Tickets from before it have none. */
  code?: string;
  user?: string | null;
  payment?: { amount: number; status: string; emailedAt?: string };
  qrCode: string;
  seatNumber?: string;
  createdAt: string;
  event: { _id: string; title: string; startDate: string; endDate: string; startTime?: string; endTime?: string; venue: { name: string; address: string; city: string }; images: string[] } | null;
};

export const mine = async () => (await axiosInstance.get<Bought[]>("/payments/tickets")).data;
export const bySession = async (id: string) => (await axiosInstance.get<Bought[]>(`/payments/tickets/session/${encodeURIComponent(id)}`)).data;

export const showCode = (c: string) => `${c.slice(0, 4)}-${c.slice(4)}`;
export const numberOf = (t: Bought) => (t.code ? showCode(t.code) : t._id.slice(-6).toUpperCase());

export function boughtFace(t: Bought): TicketFace {
  const e = t.event;
  return {
    title: e?.title ?? "Event",
    photo: e?.images?.[0],
    day: e ? weekday(e.startDate) : "",
    date: e ? shortDate(e.startDate) : "",
    time: e?.startTime ?? "",
    place: "City",
    hall: e?.venue?.city ?? "",
    price: typeName(t.type),
    note: `${rupees(t.price)}, ${numberOf(t)}`,
    qr: t.qrCode,
    tone: t.type === "vip" || t.type === "premium" ? "paper" : "red",
  };
}

export const isOver = (t: Bought) => !!t.event && new Date(t.event.endDate).getTime() + 864e5 < Date.now();
export const fileName = (t: Bought) => `ticket-${(t.event?.title ?? "event").toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${numberOf(t).toLowerCase()}`;
