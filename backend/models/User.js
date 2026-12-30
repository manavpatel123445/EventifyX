import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import crypto from "crypto";

// Define schema
const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Name is required"],
      trim: true,
      minlength: [3, "Name must be at least 3 characters long"],
    },
    email: {
      type: String,
      required: [true, "Email is required"],
      unique: true,
      lowercase: true,
      match: [/^\S+@\S+\.\S+$/, "Please enter a valid email"],
    },
    password: {
      type: String,
      required: [true, "Password is required"],
      minlength: [6, "Password must be at least 6 characters long"],
      select: false, 
    },
    phone: {
      type: String,
      match: [/^\+?[1-9]\d{1,14}$/, "Invalid phone number"],
    },
    dateOfBirth: {
      type: Date,
    },
    profileImage: {
      type: String,
      default: ""
    },
    description: {
      type: String,
      default: ""
    },
    role: {
      type: String,
      enum: ["user", "event_manager", "admin"],
      default: "user",
    },
    managedEvents: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: "Event"
    }],
    savedEvents: [{
      type: mongoose.Schema.Types.ObjectId,
      ref: "Event"
    }],
    becameManagerAt: {
      type: Date
    },
    // Events this user manages (if they are event_manager)
    status: {
      type: String,
      enum: ["active", "blocked"],
      default: "active",
    },
    // Logins from before this moment do not work any more
    passwordChangedAt: {
      type: Date,
    },
    lastLogin: {
      type: Date,
    },
    resetPasswordToken: {
      type: String,
    },
    resetPasswordExpire: {
      type: Date,
    },
  },
  { timestamps: true }
);

// 🔑 Hash password before saving
userSchema.pre("save", async function () {
  if (!this.isModified("password")) return; // only hash if changed
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  // The time in a login token has no milliseconds, so go down to the full second
  if (!this.isNew) this.passwordChangedAt = new Date(Math.floor(Date.now() / 1000) * 1000);
});

// A login token from before the last password change is not good any more
userSchema.methods.isOldToken = function (issuedAt) {
  return Boolean(this.passwordChangedAt) && issuedAt * 1000 < this.passwordChangedAt.getTime();
};

// 🔑 Method to compare passwords
userSchema.methods.matchPassword = async function (enteredPassword) {
  return await bcrypt.compare(enteredPassword, this.password);
};

// 🔑 Generate password reset token
userSchema.methods.getResetPasswordToken = function () {
  // Generate token
  const resetToken = crypto.randomBytes(20).toString("hex");

  // Hash token and set to resetPasswordToken field
  this.resetPasswordToken = crypto
    .createHash("sha256")
    .update(resetToken)
    .digest("hex");

  // Set expire (10 minutes)
  this.resetPasswordExpire = Date.now() + 10 * 60 * 1000;

  return resetToken;
};

// Export model
export default mongoose.model("User", userSchema);
