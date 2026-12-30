import mongoose from "mongoose";

// Event Request Schema - for events pending admin approval
const eventRequestSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, "Event title is required"],
      trim: true,
      minlength: [3, "Title must be at least 3 characters long"],
      maxlength: [100, "Title must not exceed 100 characters"]
    },
    description: {
      type: String,
      required: [true, "Event description is required"],
      minlength: [10, "Description must be at least 10 characters long"],
      maxlength: [2000, "Description must not exceed 2000 characters"]
    },
    category: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Category",
      required: [true, "Category is required"]
    },
    startDate: {
      type: Date,
      required: [true, "Event start date is required"],
      validate: {
        validator: function(v) {
          if (this.isNew) {
            const today = new Date();
            today.setHours(0, 0, 0, 0);
            return v >= today;
          }
          return true;
        },
        message: "Start date cannot be in the past"
      }
    },
    endDate: {
      type: Date,
      required: [true, "Event end date is required"],
      validate: {
        validator: function(v) {
          if (this.isNew) {
            const today = new Date();
            today.setHours(0, 0, 0, 0);
            return v >= today;
          }
          return true;
        },
        message: "End date cannot be in the past"
      }
    },
    startTime: {
      type: String,
      required: [true, "Start time is required"],
      match: [/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/, "Please enter time in HH:MM format"]
    },
    endTime: {
      type: String,
      required: [true, "End time is required"],
      match: [/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/, "Please enter time in HH:MM format"]
    },
    venue: {
      name: {
        type: String,
        required: [true, "Venue name is required"]
      },
      address: {
        type: String,
        required: [true, "Venue address is required"]
      },
      city: {
        type: String,
        required: [true, "City is required"]
      },
      state: {
        type: String,
        required: [true, "State is required"],
        trim: true
      },
      capacity: {
        type: Number,
        required: [true, "Venue capacity is required"],
        min: [1, "Capacity must be at least 1"]
      }
    },
    ticketPricing: [{
      type: {
        type: String,
        required: true,
        enum: ["early_bird", "regular", "vip", "premium"]
      },
      price: {
        type: Number,
        required: true,
        min: [0, "Price cannot be negative"]
      },
      quantity: {
        type: Number,
        required: true,
        min: [1, "Quantity must be at least 1"]
      }
    }],
    images: [{
      type: String,
      validate: {
        validator: function(v) {
          return /^https?:\/\/.+/.test(v);
        },
        message: "Please provide a valid image URL"
      }
    }],
    tags: [{
      type: String,
      trim: true,
      lowercase: true
    }],
    
    // What a guest wants to know before buying.
    // Not named "language": the text index of MongoDB reads that name in its own way.
    spoken: {
      type: String,
      trim: true,
      maxlength: [40, "Language must not exceed 40 characters"]
    },
    minAge: {
      type: Number,
      min: [0, "Age cannot be negative"],
      max: [99, "Age must be below 100"]
    },
    goodToKnow: {
      type: [{ type: String, trim: true, maxlength: [140, "Each note must not exceed 140 characters"] }],
      validate: { validator: (v) => v.length <= 8, message: "Write 8 notes or less" }
    },

    // Request specific fields
    requestedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending"
    },
    adminNotes: {
      type: String,
      maxlength: [500, "Admin notes must not exceed 500 characters"]
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User"
    },
    reviewedAt: {
      type: Date
    },
    
    // If approved, reference to the created event
    approvedEvent: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Event"
    }
  },
  { timestamps: true }
);

// Index for better query performance
eventRequestSchema.index({ status: 1, createdAt: -1 });
eventRequestSchema.index({ requestedBy: 1 });

// Middleware to validate end time is after start time
eventRequestSchema.pre('save', function () {
  // An event may go past midnight, but then it needs the next day as its last day
  const minutes = (t) => t.split(":").reduce((h, m) => h * 60 + Number(m), 0);
  const day = (d) => new Date(d).toISOString().slice(0, 10);
  if (this.startTime && this.endTime && this.startDate && this.endDate) {
    if (day(this.endDate) < day(this.startDate)) throw new Error("End time must be after start time: the last day is before the first day");
    if (day(this.endDate) === day(this.startDate) && minutes(this.endTime) <= minutes(this.startTime)) throw new Error("End time must be after start time");
  }
});

export default mongoose.model("EventRequest", eventRequestSchema);
