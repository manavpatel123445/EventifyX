/**
 * The rules for tickets: keep them while somebody pays, make them after the payment,
 * and give the money back when an event is cancelled.
 */
import crypto from "crypto";
import mongoose from "mongoose";
import QRCode from "qrcode";
import { stripe } from "../config/stripe.js";
import { CACHE_PREFIX } from "../constants/cache.constants.js";
import Event from "../models/Event.js";
import Payment from "../models/payment.js";
import Ticket from "../models/Ticket.js";
import { newCode } from "../utils/code.js";
import { cancelLetter, siteUrl, ticketLetter, typeName } from "../utils/letters.js";
import { trySend } from "../utils/mail.js";
import { cacheService } from "./cache.service.js";

const MAX_TICKETS = 12;
const PAY_MINUTES = 30; // the shortest time that Stripe allows
const HOLD_MINUTES = PAY_MINUTES + 5; // a payment in the last second still has its tickets

// A payment can still be finished in these states. Stripe can tell us about a paid
// session after our own reservation has expired, and that buyer must get the tickets.
export const OPEN_STATES = ["reserved", "pending", "expired"];

export class BuyerError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

const minutes = (n) => new Date(Date.now() + n * 60_000);
export const clearEvents = () => cacheService.delByPattern(`app:*:v1:${CACHE_PREFIX.EVENTS}:*`);

/** Check what the buyer asks for. The price always comes from the event. */
const readOrder = (event, wanted, held = new Map()) => {
  const counts = new Map();
  for (const ticket of wanted) {
    const type = String(ticket?.type || "regular").toLowerCase();
    const quantity = Number(ticket?.quantity ?? 1);
    if (!Number.isInteger(quantity) || quantity < 1) throw new BuyerError("Choose at least one ticket");
    counts.set(type, (counts.get(type) || 0) + quantity);
  }
  if ([...counts.values()].reduce((a, b) => a + b, 0) > MAX_TICKETS) throw new BuyerError(`You can buy ${MAX_TICKETS} tickets at once`);

  return [...counts].map(([type, quantity]) => {
    const pricing = event.ticketPricing.find((t) => t.type === type);
    if (!pricing) throw new BuyerError("This event does not have these tickets");
    const left = Math.max(0, pricing.quantity - (pricing.sold || 0));
    const free = Math.max(0, left - (held.get(type) || 0));
    if (quantity > left) throw new BuyerError(left ? `Only ${left} ${typeName(type)} tickets are left` : `${typeName(type)} tickets are sold out`, 409);
    if (quantity > free) throw new BuyerError(`Somebody is paying for the last ${typeName(type)} tickets now. ${free ? `You can take ${free}, or try` : "Try"} again in some minutes.`, 409);
    return { type, quantity, price: pricing.price };
  });
};

/** Tickets that other people are paying for at this moment. */
const heldTickets = async (eventId, session) => {
  const rows = await Payment.aggregate([
    { $match: { event: eventId, status: "reserved", holdUntil: { $gt: new Date() } } },
    { $unwind: "$metadata.reservedTickets" },
    { $group: { _id: "$metadata.reservedTickets.type", n: { $sum: "$metadata.reservedTickets.quantity" } } },
  ]).session(session);
  return new Map(rows.map((r) => [r._id, r.n]));
};

/** Keep the tickets for this buyer. Two buyers can never keep the same last ticket. */
const holdTickets = async ({ eventId, wanted, buyer, userId }) => {
  let result;
  await mongoose.connection.transaction(async (session) => {
    // Writing to the event makes a second buyer at the same moment wait for us
    const event = await Event.findOneAndUpdate({ _id: eventId, isDeleted: false }, { $inc: { checkouts: 1 } }, { returnDocument: "after", session });
    if (!event) throw new BuyerError("Event not found", 404);
    if (!["upcoming", "ongoing"].includes(event.status)) throw new BuyerError("Tickets for this event are no longer sold");
    const order = readOrder(event, wanted, await heldTickets(event._id, session));
    const amount = order.reduce((sum, t) => sum + t.price * t.quantity, 0);
    const key = `${amount ? "hold" : "free"}_${crypto.randomUUID()}`;
    const [payment] = await Payment.create(
      [{ user: userId, event: event._id, stripeSessionId: key, idempotencyKey: key, amount, currency: "inr", status: "reserved", reservedAt: new Date(), holdUntil: minutes(HOLD_MINUTES), metadata: { buyerDetails: buyer, reservedTickets: order } }],
      { session }
    );
    result = { event, payment };
  });
  return result;
};

/** Start an order. Returns the address where the buyer goes next. */
export const startOrder = async ({ eventId, wanted, buyer, userId }) => {
  const { event, payment } = await holdTickets({ eventId, wanted, buyer, userId });
  if (!payment.amount) {
    // Stripe cannot take a payment of zero, so free tickets are given at once.
    await completePayment(payment.stripeSessionId);
    return { id: payment.stripeSessionId, url: `${siteUrl()}/checkout-success?session_id=${payment.stripeSessionId}` };
  }
  try {
    const session = await stripe.checkout.sessions.create(
      {
        payment_method_types: ["card"],
        line_items: payment.metadata.reservedTickets
          .filter((t) => t.price > 0)
          .map((t) => ({ price_data: { currency: "inr", product_data: { name: `${event.title}: ${typeName(t.type)} ticket` }, unit_amount: Math.round(t.price * 100) }, quantity: t.quantity })),
        mode: "payment",
        expires_at: Math.floor(minutes(PAY_MINUTES + 0.5).getTime() / 1000),
        success_url: `${siteUrl()}/checkout-success?session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${siteUrl()}/checkout-cancel`,
        customer_email: buyer.email,
        metadata: { eventId: String(event._id), paymentId: String(payment._id), buyerName: buyer.name, buyerEmail: buyer.email },
      },
      { idempotencyKey: payment.idempotencyKey }
    );
    await Payment.updateOne({ _id: payment._id }, { $set: { stripeSessionId: session.id } });
    return { id: session.id, url: session.url };
  } catch (error) {
    await Payment.updateOne({ _id: payment._id }, { $set: { status: "failed" }, $unset: { holdUntil: 1 } });
    throw error;
  }
};

/** The buyer changed their mind: other people can have the tickets again. A paid order stays. */
export const releaseOrder = async (sessionId) => {
  const payment = await Payment.findOne({ stripeSessionId: String(sessionId), status: "reserved" });
  if (!payment) return false;
  if (payment.stripeSessionId.startsWith("cs_")) {
    try {
      await stripe.checkout.sessions.expire(payment.stripeSessionId);
    } catch {
      // Paid already, or Stripe is not answering. Then the tickets stay with this buyer.
      return false;
    }
  }
  const { modifiedCount } = await Payment.updateOne({ _id: payment._id, status: "reserved" }, { $set: { status: "cancelled" }, $unset: { holdUntil: 1 } });
  return modifiedCount === 1;
};

/**
 * Finish a payment: count the sold tickets and make one ticket with a QR code for each.
 * All or nothing, and safe to call more than once for the same session.
 */
export const completePayment = async (sessionId, { paymentIntentId, receiptUrl } = {}) => {
  let state = "missing";
  let done;
  await mongoose.connection.transaction(async (session) => {
    state = "missing";
    const payment = await Payment.findOne({ stripeSessionId: sessionId }).session(session);
    if (!payment) return;
    if (!OPEN_STATES.includes(payment.status)) {
      state = "done";
      return;
    }
    const event = await Event.findById(payment.event).session(session);
    if (!event) throw new Error(`Event ${payment.event} of payment ${payment._id} is missing`);

    const list = [];
    for (const { type, quantity, price } of payment.metadata?.reservedTickets || []) {
      const pricing = event.ticketPricing.find((t) => t.type === type);
      if (pricing) pricing.sold = (pricing.sold || 0) + quantity;
      event.totalBookings += quantity;
      event.totalRevenue += price * quantity;
      for (let i = 1; i <= quantity; i++) {
        const code = newCode();
        list.push({ user: payment.user, event: payment.event, payment: payment._id, type, price, code, status: "active", qrCode: await QRCode.toDataURL(code, { width: 480, margin: 2, errorCorrectionLevel: "M" }), seatNumber: `${type}-${i}` });
      }
    }
    await event.save({ session });
    const tickets = await Ticket.create(list, { session, ordered: true });

    payment.set({ status: "succeeded", completedAt: new Date(), tickets: tickets.map((t) => t._id), holdUntil: undefined });
    if (paymentIntentId) payment.stripePaymentIntentId = paymentIntentId;
    if (receiptUrl) payment.receiptUrl = receiptUrl;
    await payment.save({ session });
    state = "completed";
    done = { payment, event, tickets };
  });
  if (state !== "completed") return state;

  await clearEvents();
  if (done.event.status === "cancelled") {
    // Paid in the same minute in which the host cancelled the event
    await refundEvent(done.event);
  } else {
    void trySend(ticketLetter(done.payment, done.event, done.tickets))
      .then((sent) => sent && Payment.updateOne({ _id: done.payment._id }, { $set: { emailedAt: new Date() } }))
      .catch((error) => console.error("Ticket email:", error.message));
  }
  return state;
};

const receiptOf = async (paymentIntentId) => {
  if (!paymentIntentId) return undefined;
  try {
    const intent = await stripe.paymentIntents.retrieve(paymentIntentId, { expand: ["latest_charge"] });
    return intent?.latest_charge?.receipt_url || undefined;
  } catch (error) {
    console.warn("Could not read the receipt:", error.message);
    return undefined;
  }
};

export const finishPaidSession = async (session) =>
  completePayment(session.id, { paymentIntentId: session.payment_intent || undefined, receiptUrl: await receiptOf(session.payment_intent) });

/** Give one buyer the money back. Stripe does it one time only, also when we ask again. */
const refund = async (payment, event) => {
  try {
    if (payment.amount > 0) {
      if (!payment.stripePaymentIntentId) throw new Error("the payment number of Stripe is missing");
      const { id } = await stripe.refunds.create({ payment_intent: payment.stripePaymentIntentId }, { idempotencyKey: `refund_${payment._id}` });
      payment.refundId = id;
    }
    // Only the first one who finishes this counts it and writes to the buyer
    const first = await Payment.findOneAndUpdate({ _id: payment._id, status: "refunding" }, { $set: { status: payment.amount ? "refunded" : "cancelled", refundId: payment.refundId, refundedAt: new Date() } });
    if (!first) return true;
    if (payment.amount) {
      await Ticket.updateMany({ payment: payment._id }, { $set: { status: "refunded" } });
      await Event.updateOne({ _id: event._id }, { $inc: { totalRevenue: -payment.amount } });
    }
    void trySend(cancelLetter(payment, event));
    return true;
  } catch (error) {
    console.error(`Could not give back payment ${payment._id}:`, error.message);
    return false;
  }
};

/** All buyers of a cancelled event get their money back. What fails is tried again by the scheduler. */
export const refundEvent = async (event) => {
  const open = await Payment.find({ event: event._id, status: "reserved" }).select("stripeSessionId");
  for (const p of open) await releaseOrder(p.stripeSessionId);

  const paid = await Payment.distinct("_id", { event: event._id, status: "succeeded" });
  await Ticket.updateMany({ payment: { $in: paid } }, { $set: { status: "cancelled" } });
  await Payment.updateMany({ _id: { $in: paid }, status: "succeeded" }, { $set: { status: "refunding" } });

  let refunded = 0;
  let waiting = 0;
  for (const payment of await Payment.find({ event: event._id, status: "refunding" })) (await refund(payment, event)) ? refunded++ : waiting++;
  await clearEvents();
  return { refunded, waiting };
};

/** Work for the scheduler: refunds that did not work the first time. */
export const retryRefunds = async () => {
  for (const id of await Payment.distinct("event", { status: "refunding" })) {
    const event = await Event.findById(id);
    if (event) await refundEvent(event);
  }
};

export const cleanupExpiredReservations = async () => {
  const now = new Date();
  const { modifiedCount } = await Payment.updateMany(
    { status: "reserved", $or: [{ holdUntil: { $lt: now } }, { holdUntil: { $exists: false }, reservedAt: { $lt: minutes(-HOLD_MINUTES) } }] },
    { $set: { status: "expired", expiredAt: now } }
  );
  if (modifiedCount) console.log(`🧹 ${modifiedCount} orders were not paid in time`);
  return modifiedCount;
};
