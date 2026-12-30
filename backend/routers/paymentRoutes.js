import express from "express";
import {
  createCheckoutSession,
  getUserTickets,
  getTicketsBySession,
  claimSession,
  releaseCheckout,
  sendMyTickets,
  getPaymentLogs,
} from "../controllers/paymentController.js";
import { cleanupExpiredReservations } from "../services/booking.js";
import { optionalAuth, protect, authorize } from "../middlewares/authMiddleware.js";
import { mailLimiter, paymentLimiter } from "../middlewares/rateLimiter.js";

const router = express.Router();

// Create Stripe Checkout Session
router.post("/create-checkout-session", optionalAuth, paymentLimiter, createCheckoutSession);

// Get user's tickets (requires authentication)
router.get("/tickets", protect, getUserTickets);

// Send all tickets to the email that bought them
router.post("/tickets/send", mailLimiter, sendMyTickets);

// Get tickets by session ID (for success page and for the link in the email)
router.get("/tickets/session/:sessionId", getTicketsBySession);

// Put the tickets of a guest into the account of this user
router.post("/tickets/session/:sessionId/claim", protect, claimSession);

// The buyer stopped the payment
router.post("/session/:sessionId/release", releaseCheckout);

// Payment logs (manager/admin)
router.get("/logs", protect, authorize("event_manager", "admin"), getPaymentLogs);

// Cleanup expired reservations (admin only)
router.post(
  "/cleanup-reservations",
  protect,
  authorize("admin"),
  async (req, res) => {
    try {
      const cleanedCount = await cleanupExpiredReservations();
      res.json({
        success: true,
        message: `Cleaned up ${cleanedCount} expired reservations`,
      });
    } catch (error) {
      res.status(500).json({
        success: false,
        message: "Failed to cleanup reservations",
      });
    }
  }
);

export default router;
