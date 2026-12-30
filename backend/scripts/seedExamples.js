/**
 * Put the example events from events.json into the database.
 *   SITE_URL=https://your-site.vercel.app npm run seed-events
 * SITE_URL is the address of the website, because the photos are there (/events/...webp).
 * Run create-admin first: the example events belong to an admin. Events that exist already are left alone.
 */
import { readFile } from "fs/promises";
import mongoose from "mongoose";
import dotenv from "dotenv";
import { fileURLToPath } from "url";
import Category from "../models/Category.js";
import Event from "../models/Event.js";
import User from "../models/User.js";

dotenv.config({ path: fileURLToPath(new URL("../.env", import.meta.url)) });

const site = (process.env.SITE_URL || process.env.CLIENT_URL || "").replace(/\/$/, "");
if (!site || !process.env.MONGODB_URL) {
  console.error("Set SITE_URL and MONGODB_URL first.");
  process.exit(1);
}

const day = (inDays) => {
  const d = new Date();
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate() + inDays));
};

try {
  await mongoose.connect(process.env.MONGODB_URL, { serverSelectionTimeoutMS: 8000 });
  const admin = await User.findOne({ role: "admin" });
  if (!admin) throw new Error("There is no admin yet. Run create-admin first.");

  const list = JSON.parse(await readFile(new URL("./events.json", import.meta.url), "utf8"));
  let added = 0;
  for (const { slug, category, inDays, photo, ...rest } of list) {
    if (await Event.exists({ slug })) continue;
    const kind = await Category.findOneAndUpdate({ name: category }, { $setOnInsert: { name: category } }, { upsert: true, returnDocument: "after", setDefaultsOnInsert: true });
    await Event.create({ ...rest, slug, category: kind._id, startDate: day(inDays), endDate: day(inDays), images: [`${site}${photo}`], eventManager: admin._id, approvedBy: admin._id });
    added++;
  }
  console.log(`${added} events added, ${list.length - added} were there already.`);
} catch (error) {
  console.error("Could not add the events:", error.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
