import mongoose from "mongoose";

const paymentSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: false,
    },
    event: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Event",
      required: true,
    },
    tickets: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Ticket",
      },
    ],
    stripeSessionId: {
      type: String,
      required: true,
      index: true,
    },
    stripePaymentIntentId: {
      type: String,
      index: true,
    },
    idempotencyKey: {
      type: String,
      unique: true,
      sparse: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    currency: {
      type: String,
      default: "inr",
    },
    status: {
      type: String,
      enum: ["pending", "reserved", "succeeded", "failed", "refunding", "refunded", "cancelled", "expired"],
      default: "pending",
    },
    reservedAt: Date,
    // Until this moment nobody else can buy these tickets
    holdUntil: Date,
    completedAt: Date,
    expiredAt: Date,
    refundId: String,
    refundedAt: Date,
    emailedAt: Date,
    remindedAt: Date,
    receiptUrl: {
      type: String,
    },
    metadata: {
      type: Object,
    },
  },
  { timestamps: true }
);

// Performance Indexes
paymentSchema.index({ user: 1, createdAt: -1 });
paymentSchema.index({ event: 1, status: 1, holdUntil: 1 });
paymentSchema.index({ "metadata.buyerDetails.email": 1 });
paymentSchema.index({ status: 1 });

export default mongoose.model("Payment", paymentSchema);
