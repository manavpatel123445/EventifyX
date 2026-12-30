import dotenv from "dotenv";
import Stripe from "stripe";
dotenv.config();

if (!process.env.STRIPE_SECRET_KEY) console.error("Missing STRIPE_SECRET_KEY in environment");
export const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "missing");
