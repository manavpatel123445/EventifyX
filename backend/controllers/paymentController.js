import mongoose from "mongoose";
import { stripe } from "../config/stripe.js";
import Event from "../models/Event.js";
import Payment from "../models/payment.js";
import StripeWebhookEvent from "../models/stripeWebhookEvent.js";
import Ticket from "../models/Ticket.js";
import { BuyerError, finishPaidSession, OPEN_STATES, releaseOrder, startOrder } from "../services/booking.js";
import { findLetter } from "../utils/letters.js";
import { canSendMail, trySend } from "../utils/mail.js";

const EVENT_FIELDS = "title slug startDate endDate startTime endTime venue images status";
const isMail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

export const createCheckoutSession = async (req, res) => {
  try {
    const { eventId, tickets, buyerDetails, instead } = req.body || {};
    if (!mongoose.isValidObjectId(eventId) || !Array.isArray(tickets) || tickets.length === 0) throw new BuyerError("Choose at least one ticket");
    const name = String(buyerDetails?.name || "").trim().slice(0, 100);
    const email = String(buyerDetails?.email || "").trim().toLowerCase();
    if (!isMail(email)) throw new BuyerError("A valid email is required");

    // The buyer came back from the payment page: their first order must not block their second one
    if (typeof instead === "string") await releaseOrder(instead);

    return res.json(await startOrder({ eventId: String(eventId), wanted: tickets, buyer: { name, email }, userId: req.user?._id }));
  } catch (error) {
    if (error instanceof BuyerError) return res.status(error.status).json({ message: error.message });
    console.error("Checkout error:", error);
    return res.status(500).json({ message: "The payment could not be started. Nothing was paid." });
  }
};

/** The buyer stopped the payment, so other people can have the tickets again. */
/** The payment can have worked in another tab, before the buyer pressed stop here. */
const isPaid = async (sessionId) => {
  const payment = await Payment.findOne({ stripeSessionId: sessionId }).select("status stripeSessionId");
  if (payment?.status !== "reserved") return payment?.status === "succeeded";
  const session = await stripe.checkout.sessions.retrieve(sessionId).catch(() => null);
  return session?.payment_status === "paid";
};

export const releaseCheckout = async (req, res) => {
  try {
    const released = await releaseOrder(req.params.sessionId);
    res.json({ success: true, released, paid: !released && (await isPaid(req.params.sessionId)) });
  } catch (error) {
    console.error("Release error:", error);
    res.status(500).json({ success: false, message: "Server error" });
  }
};

// Stripe tells us here that a checkout is paid, or that its time is over
export const stripeWebhook = async (req, res) => {
  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, req.headers["stripe-signature"], process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.error("Webhook signature verification failed.", err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }
  const session = event.data.object;
  const paid = event.type === "checkout.session.completed" && session.payment_status === "paid";
  if (!paid && event.type !== "checkout.session.expired") return res.json({ received: true });

  try {
    await StripeWebhookEvent.create({ stripeEventId: event.id, eventType: event.type });
  } catch (error) {
    if (error.code === 11000) return res.json({ received: true });
    console.error("Webhook lock failed", error);
    return res.status(500).send("Internal Server Error");
  }

  try {
    if (!paid) await Payment.updateOne({ stripeSessionId: session.id, status: "reserved" }, { $set: { status: "expired", expiredAt: new Date() }, $unset: { holdUntil: 1 } });
    else if ((await finishPaidSession(session)) === "missing") throw new Error(`No payment for session ${session.id}`);
    return res.json({ received: true });
  } catch (err) {
    console.error("Webhook handler failed:", err);
    // Give the lock back, so that the next try of Stripe is not ignored.
    await StripeWebhookEvent.deleteOne({ stripeEventId: event.id }).catch(() => {});
    return res.status(500).send("Webhook handler failed");
  }
};

const readTickets = (filter) =>
  Ticket.find(filter).select("-metadata -usedBy").populate("event", EVENT_FIELDS).populate("payment", "amount currency status emailedAt stripeSessionId").sort({ createdAt: -1 });

export const getUserTickets = async (req, res) => {
  try {
    res.json(await readTickets({ user: req.user._id }));
  } catch (error) {
    console.error("Error fetching user tickets:", error);
    res.status(500).json({ message: "Failed to fetch tickets" });
  }
};

/** The number of the session is long and secret. Who has it, for example from the email, may see the tickets. */
export const getTicketsBySession = async (req, res) => {
  try {
    const payment = await Payment.findOne({ stripeSessionId: req.params.sessionId });
    if (!payment) return res.status(404).json({ message: "Payment not found" });

    // The message from Stripe can be late or get lost. Then we ask Stripe ourselves.
    if (OPEN_STATES.includes(payment.status) && payment.stripeSessionId.startsWith("cs_")) {
      try {
        const session = await stripe.checkout.sessions.retrieve(payment.stripeSessionId);
        if (session.payment_status === "paid") await finishPaidSession(session);
      } catch (error) {
        console.warn("Could not check the session with Stripe:", error.message);
      }
    }
    const tickets = await readTickets({ payment: payment._id });
    if (!tickets.length) return res.status(404).json({ message: "No tickets found yet. Please wait while your payment processes." });
    res.json(tickets);
  } catch (error) {
    console.error("Error fetching tickets by session:", error);
    res.status(500).json({ message: "Failed to fetch tickets" });
  }
};

/** Put the tickets of a guest into an account. Only with the secret number, never only with an email. */
export const claimSession = async (req, res) => {
  try {
    const payment = await Payment.findOneAndUpdate({ stripeSessionId: req.params.sessionId, status: "succeeded", user: null }, { $set: { user: req.user._id } });
    if (!payment) return res.status(404).json({ success: false, message: "These tickets are in an account already" });
    await Ticket.updateMany({ payment: payment._id }, { $set: { user: req.user._id } });
    res.json({ success: true });
  } catch (error) {
    console.error("Claim error:", error);
    res.status(500).json({ success: false, message: "Server error" });
  }
};

/** Send the links to all coming tickets to the email that bought them. The answer never says if there are any. */
export const sendMyTickets = async (req, res) => {
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    if (!isMail(email)) return res.status(400).json({ success: false, message: "Write an email like name@example.com" });
    if (!canSendMail()) return res.status(503).json({ success: false, message: "This server cannot send emails yet. Please write to us, and we help you." });
    const payments = await Payment.find({ "metadata.buyerDetails.email": email, status: "succeeded" }).populate({ path: "event", match: { status: { $in: ["upcoming", "ongoing"] } }, select: EVENT_FIELDS }).sort({ createdAt: -1 }).limit(20);
    const open = payments.filter((p) => p.event);
    if (open.length) void trySend(findLetter(email, open));
    res.json({ success: true, message: "If there are tickets for this email, they are on the way." });
  } catch (error) {
    console.error("Send tickets error:", error);
    res.status(500).json({ success: false, message: "Server error" });
  }
};

// Admin/Manager: Get payment logs (Optimized: uses database data only)
export const getPaymentLogs = async (req, res, next) => {
  try {
    const {
      page = 1,
      limit = 10,
      eventId,
      userId,
      transactionId,
      userName,
      eventName,
      status,
      sortBy = "createdAt",
      sortOrder = "desc",
    } = req.query;

    const filters = {};
    // $match does not turn text into ids by itself
    if (mongoose.isValidObjectId(eventId)) filters.event = new mongoose.Types.ObjectId(String(eventId));
    if (mongoose.isValidObjectId(userId)) filters.user = new mongoose.Types.ObjectId(String(userId));
    if (status) filters.status = status;
    if (transactionId) {
      const text = new RegExp(String(transactionId).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      filters.$or = [{ stripePaymentIntentId: text }, { stripeSessionId: text }];
    }
    // A host sees only the payments of their own events
    if (req.user.role !== "admin") {
      const own = await Event.distinct("_id", { eventManager: req.user._id });
      filters.$and = [{ event: { $in: own } }];
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.max(1, Math.min(100, parseInt(limit, 10) || 10));
    const skip = (pageNum - 1) * limitNum;

    // Search by User Name or Event Name using aggregation for efficiency
    let matchStage = { ...filters };
    
    const pipeline = [
      { $match: matchStage },
      {
        $lookup: {
          from: "users",
          localField: "user",
          foreignField: "_id",
          as: "userDetails",
        },
      },
      { $unwind: { path: "$userDetails", preserveNullAndEmptyArrays: true } },
      {
        $lookup: {
          from: "events",
          localField: "event",
          foreignField: "_id",
          as: "eventDetails",
        },
      },
      { $unwind: { path: "$eventDetails", preserveNullAndEmptyArrays: true } },
    ];

    if (userName) {
      const escapedUserName = userName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      pipeline.push({
        $match: { "userDetails.name": new RegExp(escapedUserName, "i") },
      });
    }

    if (eventName) {
      const escapedEventName = eventName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      pipeline.push({
        $match: { "eventDetails.title": new RegExp(escapedEventName, "i") },
      });
    }

    const totalPipeline = [...pipeline, { $count: "total" }];
    const totalResult = await Payment.aggregate(totalPipeline);
    const totalItems = totalResult[0]?.total || 0;

    const sortField = ["createdAt", "amount", "status"].includes(sortBy) ? sortBy : "createdAt";
    pipeline.push({ $sort: { [sortField]: sortOrder === "asc" ? 1 : -1 } });
    pipeline.push({ $skip: skip });
    pipeline.push({ $limit: limitNum });

    const payments = await Payment.aggregate(pipeline);

    res.json({
      // Only these fields: userDetails has the password hash in it
      data: payments.map(p => ({
        _id: p._id,
        amount: p.amount,
        currency: p.currency,
        status: p.status,
        tickets: p.tickets,
        receiptUrl: p.receiptUrl,
        createdAt: p.createdAt,
        user: p.userDetails ? { _id: p.userDetails._id, name: p.userDetails.name, email: p.userDetails.email } : null,
        event: p.eventDetails ? { _id: p.eventDetails._id, title: p.eventDetails.title } : null,
        transactionId: p.stripePaymentIntentId || p.stripeSessionId
      })),
      pagination: {
        totalPages: Math.ceil(totalItems / limitNum),
        currentPage: pageNum,
        totalItems,
        pageSize: limitNum,
      },
    });
  } catch (err) {
    console.error("Error in getPaymentLogs:", err);
    next(err);
  }
};
