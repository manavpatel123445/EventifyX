import express from "express";
import cors from "cors";
import helmet from "helmet";
import dotenv from "dotenv";
import compression from "compression";
import mongoose from "mongoose";
import { siteUrl } from "./letters.js";
import { mailWay } from "./mail.js";

import categoryRouter from "../routers/categoryRouters.js";
import authRouter from "../routers/authRouters.js";
import eventRouter from "../routers/eventRouters.js";
import adminRouter from "../routers/adminRoutes.js";
import userRouter from "../routers/userRouters.js";
import eventManagerRequestRouter from "../routers/eventManagerRequestRoutes.js";
import paymentRouter from "../routers/paymentRoutes.js";
import { apiLimiter } from "../middlewares/rateLimiter.js";
import uploadRouter from "../routers/uploadRoutes.js";
import { stripeWebhook } from "../controllers/paymentController.js";
// Load environment variables
dotenv.config();

const app = express();
app.set("trust proxy", 1); // 🛡️ Trust the reverse proxy to get correct client IPs for rate limiter
app.use(helmet());
app.use(compression()); // 📦 Compress all API responses

// CORS with credentials support
const configuredOrigins = [
  process.env.CLIENT_URL,
  process.env.FRONTEND_URL,
  process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null,
  ...(process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(",").map((origin) => origin.trim())
    : []),
].filter(Boolean);

const allowedOrigins = Array.from(
  new Set(["http://localhost:5173", ...configuredOrigins])
);

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow server-to-server and tools without Origin header
      if (!origin) {
        return callback(null, true);
      }

      // Only the previews of this project, not every website on Vercel
      const isVercelOrigin = /^https:\/\/eventify-?x[a-z0-9-]*\.vercel\.app$/.test(origin);
      const isLocalhost = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
      const isExplicitlyAllowed = allowedOrigins.includes(origin);

      // Allow if explicitly configured, is a Vercel deployment preview, or localhost
      if (isExplicitlyAllowed || isVercelOrigin || isLocalhost) {
        return callback(null, true);
      }

      console.warn(`CORS blocked for origin: ${origin}`);
      return callback(null, false);
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With", "Accept"],
  })
);

// Stripe webhook must use raw body AND be registered before express.json()
app.post("/api/payments/webhook", express.raw({ type: "application/json" }), stripeWebhook);

app.use("/api", apiLimiter);
app.use(express.json({ limit: "100kb" }));

// Auth routes
app.use("/api/auth", authRouter);

app.get("/", (req, res) => {
  res.send("EventifyX API is running...");
});

// Health check endpoint for Render.com monitoring
app.get("/health", (req, res) => {
  // Always 200, so that the host does not restart us in a circle when only the database is away
  const database = mongoose.connection.readyState === 1 ? "up" : "down";
  res.status(200).json({
    status: database === "up" ? "healthy" : "degraded",
    database,
    timestamp: new Date().toISOString(),
    // Which parts are set up. Never the keys themselves.
    setup: {
      payments: process.env.STRIPE_SECRET_KEY?.match(/^[rs]k_(test|live)_/)?.[1] || "missing",
      paymentMessages: Boolean(process.env.STRIPE_WEBHOOK_SECRET),
      emails: mailWay() || "missing",
      website: siteUrl(),
    },
    environment: process.env.NODE_ENV || "development",
    version: "1.0.0"
  });
});



app.use("/api/events", eventRouter);
app.use("/api/admin", adminRouter);
app.use("/api/categories", categoryRouter);
app.use("/api/users", userRouter);
app.use("/api/manager-requests", eventManagerRequestRouter);
app.use("/api/payments", paymentRouter);
app.use("/api/uploads", uploadRouter);

app.use("/api", (req, res) => res.status(404).json({ success: false, message: "There is nothing at this address" }));

// 🚨 Global Error Handler
app.use((err, req, res, next) => {
  const status = err.status || 500;
  if (status >= 500) console.error("❌ Server Error:", err);
  // Details of our own mistakes stay in the log
  res.status(status).json({ success: false, message: status < 500 ? err.message : "Server error" });
});

export default app;

