import axiosInstance from "./axiosInstance";

const session = (id: string) => encodeURIComponent(id);

/** The buyer stopped the payment: other people can have the tickets. True when it was paid already. */
export const stopOrder = async (id: string) => (await axiosInstance.post<{ paid: boolean }>(`/payments/session/${session(id)}/release`)).data.paid;
export const claimOrder = (id: string) => axiosInstance.post(`/payments/tickets/session/${session(id)}/claim`);
export const mailTickets = async (email: string) => (await axiosInstance.post<{ message: string }>("/payments/tickets/send", { email })).data.message;

export type Guest = { _id: string; code?: string; type: string; status: "active" | "used" | "cancelled" | "refunded"; usedAt?: string; name: string };
export type Scan = { result: "ok" | "used" | "cancelled" | "other" | "unknown"; ticket: Guest | null };
export type DoorList = { event: { _id: string; title: string; status: string; startDate: string; startTime: string }; guests: Guest[]; inside: number };

export const getDoor = async (id: string) => (await axiosInstance.get<{ data: DoorList }>(`/events/${id}/guests`)).data.data;
export const checkIn = async (id: string, code: string) => (await axiosInstance.post<{ data: Scan }>(`/events/${id}/check-in`, { code })).data.data;
export const undoCheckIn = (id: string, ticket: string) => axiosInstance.delete(`/events/${id}/check-in/${ticket}`);
