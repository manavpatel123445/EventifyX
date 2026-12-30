import mongoose from "mongoose";
import Event from "../models/Event.js";
import Ticket from "../models/Ticket.js";
import { cleanCode } from "../utils/code.js";

/** The event, when this person may work at its door: its host, or an admin. */
const myEvent = async (req) => {
  const { eventId } = req.params;
  if (!mongoose.isValidObjectId(eventId)) return null;
  return Event.findOne({ _id: eventId, isDeleted: false, ...(req.user.role === "admin" ? {} : { eventManager: req.user._id }) }).select("title status startDate startTime venue");
};
const noEvent = (res) => res.status(404).json({ success: false, message: "This event is not yours, or it does not exist" });
const guest = (t) => ({ _id: t._id, code: t.code, type: t.type, status: t.status, usedAt: t.usedAt, name: t.payment?.metadata?.buyerDetails?.name || "Guest" });
const WITH_NAME = { path: "payment", select: "metadata.buyerDetails.name" };

/** Which ticket is in the QR code. Older tickets have a small JSON text in it. */
const readCode = (text) => {
  try {
    const { ticketId } = JSON.parse(text);
    if (typeof ticketId === "string") return { "metadata.ticketId": ticketId };
  } catch {
    /* Not JSON: a normal ticket number. */
  }
  const code = cleanCode(text);
  return code.length === 8 ? { code } : null;
};

/** Let a guest in. Each ticket works one time, also when two phones scan it at the same moment. */
export const checkIn = async (req, res) => {
  try {
    const event = await myEvent(req);
    if (!event) return noEvent(res);
    if (event.status === "cancelled") return res.status(400).json({ success: false, message: "This event is cancelled" });
    const which = typeof req.body?.code === "string" && req.body.code.length <= 300 ? readCode(req.body.code) : null;
    const answer = (result, ticket) => res.json({ success: true, data: { result, ticket: ticket ? guest(ticket) : null } });
    if (!which) return answer("unknown");

    const used = await Ticket.findOneAndUpdate({ ...which, event: event._id, status: "active" }, { $set: { status: "used", usedAt: new Date(), usedBy: req.user._id } }, { returnDocument: "after" }).populate(WITH_NAME);
    if (used) return answer("ok", used);
    const ticket = await Ticket.findOne(which).populate(WITH_NAME);
    if (!ticket) return answer("unknown");
    if (String(ticket.event) !== String(event._id)) return answer("other");
    return answer(ticket.status === "used" ? "used" : "cancelled", ticket);
  } catch (error) {
    console.error("Check-in error:", error);
    res.status(500).json({ success: false, message: "Server error" });
  }
};

/** A wrong press at the door. */
export const undoCheckIn = async (req, res) => {
  try {
    const event = await myEvent(req);
    if (!event) return noEvent(res);
    const ticket = mongoose.isValidObjectId(req.params.ticketId) && (await Ticket.findOneAndUpdate({ _id: req.params.ticketId, event: event._id, status: "used" }, { $set: { status: "active" }, $unset: { usedAt: 1, usedBy: 1 } }));
    if (!ticket) return res.status(404).json({ success: false, message: "This ticket is not checked in" });
    res.json({ success: true });
  } catch (error) {
    console.error("Undo check-in error:", error);
    res.status(500).json({ success: false, message: "Server error" });
  }
};

export const getGuests = async (req, res) => {
  try {
    const event = await myEvent(req);
    if (!event) return noEvent(res);
    const tickets = await Ticket.find({ event: event._id, status: { $in: ["active", "used"] } }).select("code type status usedAt payment").populate(WITH_NAME).sort({ createdAt: 1 }).lean();
    const guests = tickets.map(guest).sort((a, b) => a.name.localeCompare(b.name));
    res.json({ success: true, data: { event, guests, inside: guests.filter((g) => g.status === "used").length } });
  } catch (error) {
    console.error("Guest list error:", error);
    res.status(500).json({ success: false, message: "Server error" });
  }
};
