/**
 * Make an admin, or give an existing account the admin role and a new password.
 *   ADMIN_EMAIL=you@example.com ADMIN_PASSWORD=... npm run create-admin
 * Without ADMIN_PASSWORD, the script makes one and shows it once.
 */
import crypto from "crypto";
import mongoose from "mongoose";
import dotenv from "dotenv";
import { fileURLToPath } from "url";
import User from "../models/User.js";

dotenv.config({ path: fileURLToPath(new URL("../.env", import.meta.url)) });

const email = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD || crypto.randomBytes(9).toString("base64url");

if (!email || !process.env.MONGODB_URL) {
  console.error("Set ADMIN_EMAIL and MONGODB_URL first.");
  process.exit(1);
}

try {
  await mongoose.connect(process.env.MONGODB_URL, { serverSelectionTimeoutMS: 8000 });
  const user = (await User.findOne({ email })) || new User({ name: process.env.ADMIN_NAME || "Admin", email });
  // The User model hashes the password when it is saved. Do not hash it here too.
  user.set({ password, role: "admin", status: "active" });
  await user.save();
  console.log(`${email} is an admin now.`);
  if (!process.env.ADMIN_PASSWORD) console.log(`Password: ${password}\nChange it after the first login.`);
} catch (error) {
  console.error("Could not make the admin:", error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
