import dotenv from "dotenv";
dotenv.config();
import Stripe from "stripe";
import QRCode from "qrcode";
import crypto from "crypto";
import mongoose from "mongoose";
import Payment from "../models/payment.js";
import Ticket from "../models/Ticket.js";
import Event from "../models/Event.js";
import StripeWebhookEvent from "../models/stripeWebhookEvent.js";
import { cacheService } from "../services/cache.service.js";
import { CACHE_PREFIX } from "../constants/cache.constants.js";

if (!process.env.STRIPE_SECRET_KEY) {
  console.error("Missing STRIPE_SECRET_KEY in environment");
}
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "missing");

const MAX_TICKETS = 12;
const TYPE_NAMES = { early_bird: "Early bird", regular: "Regular", premium: "Premium", vip: "VIP" };
const EVENT_FIELDS = "title slug startDate endDate startTime endTime venue images status";
// A payment can still be finished in these states. Stripe can tell us about a paid
// session after our own reservation has expired, and that buyer must get the tickets.
const OPEN_STATES = ["reserved", "pending", "expired"];

class BuyerError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

/** Check what the buyer asks for against the database. The price always comes from the event. */
const readOrder = (event, wanted) => {
  const counts = new Map();
  for (const ticket of wanted) {
    const type = String(ticket?.type || "regular").toLowerCase();
    const quantity = Number(ticket?.quantity ?? 1);
    if (!Number.isInteger(quantity) || quantity < 1) throw new BuyerError("Choose at least one ticket");
    counts.set(type, (counts.get(type) || 0) + quantity);
  }
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  if (total > MAX_TICKETS) throw new BuyerError(`You can buy ${MAX_TICKETS} tickets at once`);

  return [...counts].map(([type, quantity]) => {
    const pricing = event.ticketPricing.find((t) => t.type === type);
    if (!pricing) throw new BuyerError(`Invalid ticket type: ${type}`);
    const left = pricing.quantity - (pricing.sold || 0);
    if (quantity > left) throw new BuyerError(`Only ${Math.max(0, left)} ${type} tickets available`, 409);
    return { type, quantity, price: pricing.price };
  });
};

/**
 * Finish a payment: count the sold tickets and make one ticket with a QR code for each.
 * All or nothing, and safe to call more than once for the same session.
 */
const completePayment = async (sessionId, { paymentIntentId, receiptUrl, checkStock = false } = {}) => {
  const dbSession = await mongoose.startSession();
  try {
    let state = "missing";
    await dbSession.withTransaction(async () => {
      const payment = await Payment.findOne({ stripeSessionId: sessionId }).session(dbSession);
      if (!payment) {
        state = "missing";
        return;
      }
      if (!OPEN_STATES.includes(payment.status)) {
        state = "done";
        return;
      }
      const event = await Event.findById(payment.event).session(dbSession);
      if (!event) throw new Error(`Event ${payment.event} of payment ${payment._id} is missing`);

      const reserved = payment.metadata?.reservedTickets || [];
      if (checkStock) readOrder(event, reserved);

      const tickets = [];
      for (const { type, quantity, price } of reserved) {
        const pricing = event.ticketPricing.find((t) => t.type === type);
        if (pricing) pricing.sold = (pricing.sold || 0) + quantity;
        event.totalBookings += quantity;
        event.totalRevenue += price * quantity;

        for (let i = 1; i <= quantity; i++) {
          const ticketId = `${payment._id}_${type}_${i}`;
          const qrData = { ticketId, eventId: String(payment.event), type };
          tickets.push({
            user: payment.user,
            event: payment.event,
            payment: payment._id,
            type,
            price,
            status: "active",
            qrCode: await QRCode.toDataURL(JSON.stringify(qrData), { width: 480, margin: 2 }),
            seatNumber: `${type}-${i}`,
            metadata: { ticketId, qrData, purchaseDate: new Date().toISOString() },
          });
        }
      }
      await event.save({ session: dbSession });
      const made = await Ticket.create(tickets, { session: dbSession, ordered: true });

      payment.status = "succeeded";
      payment.completedAt = new Date();
      if (paymentIntentId) payment.stripePaymentIntentId = paymentIntentId;
      if (receiptUrl) payment.receiptUrl = receiptUrl;
      payment.tickets = made.map((t) => t._id);
      await payment.save({ session: dbSession });
      state = "completed";
    });
    if (state === "completed") await cacheService.delByPattern(`app:*:v1:${CACHE_PREFIX.EVENTS}:*`);
    return state;
  } finally {
    await dbSession.endSession();
  }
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

const finishPaidSession = async (session) =>
  completePayment(session.id, {
    paymentIntentId: session.payment_intent || undefined,
    receiptUrl: await receiptOf(session.payment_intent),
  });

export const createCheckoutSession = async (req, res) => {
  try {
    const { eventId, tickets, buyerDetails } = req.body || {};
    if (!mongoose.isValidObjectId(eventId) || !Array.isArray(tickets) || tickets.length === 0) {
      throw new BuyerError("Invalid payload");
    }
    const name = String(buyerDetails?.name || "").trim().slice(0, 100);
    const email = String(buyerDetails?.email || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BuyerError("A valid email is required");

    const event = await Event.findOne({ _id: eventId, isDeleted: false });
    if (!event) throw new BuyerError("Event not found", 404);
    if (!["upcoming", "ongoing"].includes(event.status)) throw new BuyerError("Tickets for this event are no longer sold");

    const order = readOrder(event, tickets);
    const amount = order.reduce((sum, t) => sum + t.price * t.quantity, 0);
    const clientUrl = (process.env.CLIENT_URL || "http://localhost:5173").replace(/\/$/, "");

    let session;
    if (amount === 0) {
      // Stripe cannot take a payment of zero, so free tickets are given at once.
      const id = `free_${crypto.randomUUID()}`;
      session = { id, url: `${clientUrl}/checkout-success?session_id=${id}` };
    } else {
      session = await stripe.checkout.sessions.create(
        {
          payment_method_types: ["card"],
          line_items: order
            .filter((t) => t.price > 0)
            .map((t) => ({
              price_data: {
                currency: "inr",
                product_data: { name: `${event.title}: ${TYPE_NAMES[t.type] || t.type} ticket` },
                unit_amount: Math.round(t.price * 100),
              },
              quantity: t.quantity,
            })),
          mode: "payment",
          success_url: `${clientUrl}/checkout-success?session_id={CHECKOUT_SESSION_ID}`,
          cancel_url: `${clientUrl}/checkout-cancel`,
          customer_email: email,
          metadata: { eventId: String(event._id), buyerName: name, buyerEmail: email },
        },
        { idempotencyKey: crypto.randomUUID() }
      );
    }

    await Payment.create({
      user: req.user?._id,
      event: event._id,
      tickets: [],
      stripeSessionId: session.id,
      idempotencyKey: session.id,
      amount,
      currency: "inr",
      status: "reserved",
      reservedAt: new Date(),
      metadata: { buyerDetails: { name, email }, reservedTickets: order },
    });
    if (amount === 0) await completePayment(session.id, { checkStock: true });

    return res.json({ id: session.id, url: session.url });
  } catch (error) {
    if (error instanceof BuyerError) return res.status(error.status).json({ message: error.message });
    console.error("Checkout error:", error);
    return res.status(500).json({ message: "The payment could not be started" });
  }
};

// Stripe tells us here that a checkout is paid
export const stripeWebhook = async (req, res) => {
  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, req.headers["stripe-signature"], process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.error("Webhook signature verification failed.", err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  if (event.type !== "checkout.session.completed" || event.data.object.payment_status !== "paid") {
    return res.json({ received: true });
  }

  try {
    await StripeWebhookEvent.create({ stripeEventId: event.id, eventType: event.type });
  } catch (error) {
    if (error.code === 11000) return res.json({ received: true });
    console.error("Webhook lock failed", error);
    return res.status(500).send("Internal Server Error");
  }

  try {
    const state = await finishPaidSession(event.data.object);
    if (state === "missing") throw new Error(`No payment for session ${event.data.object.id}`);
    return res.json({ received: true });
  } catch (err) {
    console.error("Webhook handler failed:", err);
    // Give the lock back, so that the next try of Stripe is not ignored.
    await StripeWebhookEvent.deleteOne({ stripeEventId: event.id }).catch(() => {});
    return res.status(500).send("Webhook handler failed");
  }
};

// Get user tickets
export const getUserTickets = async (req, res) => {
  try {
    const userId = req.user?._id;
    if (!userId) {
      return res.status(401).json({ message: "Authentication required" });
    }

    // Attempt to claim orphaned tickets/payments that match the user's email
    try {
      if (req.user?.email) {
        const orphanPayments = await Payment.find({
          user: { $in: [null, undefined] },
          $or: [
            { "metadata.buyerDetails.email": req.user.email },
            { "metadata.buyerEmail": req.user.email },
          ],
        });

        for (const pay of orphanPayments) {
          // Attach payment to user
          pay.user = userId;
          await pay.save();

          // Attach tickets to user
          await Ticket.updateMany(
            { payment: pay._id, $or: [{ user: null }, { user: { $exists: false } }] },
            { $set: { user: userId } }
          );
        }
      }
    } catch (claimErr) {
      console.warn("Orphan ticket claim skipped:", claimErr?.message || claimErr);
    }

    const tickets = await Ticket.find({ user: userId })
      .populate('event', EVENT_FIELDS)
      .populate('payment', 'amount currency status')
      .sort({ createdAt: -1 });

    res.json(tickets);
  } catch (error) {
    console.error("Error fetching user tickets:", error);
    res.status(500).json({ message: "Failed to fetch tickets" });
  }
};

// Get tickets by payment ID (for success page)
export const getTicketsByPayment = async (req, res) => {
  try {
    const { paymentId } = req.params;
    
    const tickets = await Ticket.find({ payment: paymentId })
      .populate('event', EVENT_FIELDS)
      .populate('payment', 'amount currency status user')
      .populate('user', 'name email');

    if (tickets.length === 0) {
      return res.status(404).json({ message: "No tickets found" });
    }

    // 🛡️ Verify that the logged-in user is either the owner of the ticket or an admin
    const ticketUserId = tickets[0].user?._id?.toString() || tickets[0].user?.toString();
    if (ticketUserId !== req.user._id.toString() && req.user.role !== "admin") {
      return res.status(403).json({ message: "Access denied. You do not own this ticket." });
    }

    res.json(tickets);
  } catch (error) {
    console.error("Error fetching tickets by payment:", error);
    res.status(500).json({ message: "Failed to fetch tickets" });
  }
};

// Get tickets by session ID (for success page)
export const getTicketsBySession = async (req, res) => {
  try {
    const { sessionId } = req.params;
    
    // Find payment by session ID
    const payment = await Payment.findOne({ stripeSessionId: sessionId });
    if (!payment) {
      return res.status(404).json({ message: "Payment not found" });
    }

    // The message from Stripe can be late or get lost. Then we ask Stripe ourselves.
    if (OPEN_STATES.includes(payment.status) && sessionId.startsWith("cs_")) {
      try {
        const session = await stripe.checkout.sessions.retrieve(sessionId);
        if (session.payment_status === "paid") await finishPaidSession(session);
      } catch (error) {
        console.warn("Could not check the session with Stripe:", error.message);
      }
    }

    // If authenticated user exists and payment has no user, claim it
    try {
      if (req.user?._id && (!payment.user || String(payment.user) === '')) {
        payment.user = req.user._id;
        await Payment.updateOne({ _id: payment._id }, { $set: { user: req.user._id } });
        await Ticket.updateMany({ payment: payment._id }, { $set: { user: req.user._id } });
      }
    } catch (claimErr) {
      console.warn("Could not claim session payment to user:", claimErr?.message || claimErr);
    }

    // 🛡️ Verify that the logged-in user is the owner of the payment, or that the payment is anonymous
    if (payment.user && req.user && payment.user.toString() !== req.user._id.toString() && req.user.role !== "admin") {
      return res.status(403).json({ message: "Access denied. This checkout session belongs to another user." });
    }

    // Get tickets for this payment
    const tickets = await Ticket.find({ payment: payment._id })
      .populate('event', EVENT_FIELDS)
      .populate('payment', 'amount currency status')
      .populate('user', 'name email');

    if (tickets.length === 0) {
      // If no tickets yet, the webhook might still be processing. Do not generate them here.
      // Doing so creates a massive race condition.
      return res.status(404).json({ message: "No tickets found yet. Please wait while your payment processes." });
    }

    res.json(tickets);
  } catch (error) {
    console.error("Error fetching tickets by session:", error);
    res.status(500).json({ message: "Failed to fetch tickets" });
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

export const cleanupExpiredReservations = async () => {
  try {
    const expiredTime = new Date(Date.now() - 30 * 60 * 1000);

    const expiredPayments = await Payment.find({
      status: "reserved",
      reservedAt: { $lt: expiredTime },
    });

    for (const payment of expiredPayments) {
      payment.status = "expired";
      payment.expiredAt = new Date();
      await payment.save();
      console.log(`🧹 Cleaned up expired reservation: ${payment._id}`);
    }

    console.log(`🧹 Cleaned up ${expiredPayments.length} expired reservations`);
    return expiredPayments.length;
  } catch (error) {
    console.error("Error cleaning up expired reservations:", error);
    throw error;
  }
};