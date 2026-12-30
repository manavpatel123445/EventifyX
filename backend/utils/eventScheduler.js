import Event from "../models/Event.js";
import cron from 'node-cron';
import Payment from "../models/payment.js";
import { cleanupExpiredReservations, clearEvents, retryRefunds } from "../services/booking.js";
import { reminderLetter } from "./letters.js";
import { canSendMail, trySend } from "./mail.js";

// Event times are local times. The server clock is mostly UTC, so we turn "now" into the time of the events.
const TIME_ZONE = process.env.EVENT_TIME_ZONE || "Asia/Kolkata";
const localNow = (now) => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(now)
      .map((x) => [x.type, x.value])
  );
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
};
const moment = (date, time) => `${date.toISOString().slice(0, 10)} ${time.padStart(5, "0")}`;

// Which state an event has at this time
export const statusAt = (event, now = new Date()) => {
  const at = localNow(now);
  if (at >= moment(event.endDate, event.endTime || "23:59")) return "completed";
  if (at >= moment(event.startDate, event.startTime)) return "ongoing";
  return "upcoming";
};

export const updateEventStatuses = async () => {
  try {
    const events = await Event.find({ status: { $in: ["upcoming", "ongoing"] }, isDeleted: false }).select("title status startDate endDate startTime endTime");
    let changed = false;
    for (const event of events) {
      const status = statusAt(event);
      if (status !== event.status) {
        await Event.updateOne({ _id: event._id, status: event.status }, { $set: { status } });
        console.log(`Event "${event.title}" is ${status} now`);
        changed = true;
      }
    }
    if (changed) await clearEvents();
  } catch (error) {
    console.error("Error updating event statuses:", error);
  }
};

/** One email on the day before the event. Late buyers just got their tickets, so they do not need it. */
export const sendReminders = async (now = new Date()) => {
  if (!canSendMail()) return 0;
  const tomorrow = localNow(new Date(now.getTime() + 864e5)).slice(0, 10);
  const events = await Event.find({ status: "upcoming", isDeleted: false, startDate: { $gte: new Date(`${tomorrow}T00:00:00Z`), $lt: new Date(new Date(`${tomorrow}T00:00:00Z`).getTime() + 864e5) } });
  let sent = 0;
  for (const event of events) {
    const filter = { event: event._id, status: "succeeded", remindedAt: null, completedAt: { $lt: new Date(now.getTime() - 864e5) } };
    // Mark it first: two servers must not write to the same buyer
    for (let p; (p = await Payment.findOneAndUpdate(filter, { $set: { remindedAt: now } })); ) if (await trySend(reminderLetter(p, event))) sent++;
  }
  return sent;
};

// Function to auto soft delete old completed events (30 days after completion)
export const autoSoftDeleteOldCompletedEvents = async () => {
  try {
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    
    const eventsToDelete = await Event.find({
      status: 'completed',
      endDate: { $lt: thirtyDaysAgo },
      isDeleted: false
    });
    
    let deletedCount = 0;
    for (const event of eventsToDelete) {
      event.isDeleted = true;
      await event.save();
      deletedCount++;
      console.log(`Auto soft deleted completed event: "${event.title}"`);
    }
    
    if (deletedCount > 0) {
      console.log(`Auto soft deleted ${deletedCount} old completed events`);
    }
  } catch (error) {
    console.error('Error auto soft deleting completed events:', error);
  }
};

// Start scheduled jobs
export const startEventScheduler = () => {
  const safely = (name, work) => work().catch((error) => console.error(`${name}:`, error.message));

  cron.schedule('*/10 * * * *', () => {
    updateEventStatuses();
    safely("Old orders", cleanupExpiredReservations);
    safely("Refunds", retryRefunds);
  });

  // Every hour in the daytime, so that a sleeping server does not miss it
  cron.schedule('0 9-20 * * *', () => safely("Reminders", sendReminders), { timezone: TIME_ZONE });
  
  // Run daily at 2 AM to clean up old completed events
  cron.schedule('0 2 * * *', () => {
    console.log('Running scheduled cleanup of old completed events...');
    autoSoftDeleteOldCompletedEvents();
  });
  
  console.log('Event scheduler started successfully');
};

// Export individual functions for manual triggers
export { updateEventStatuses as manualUpdateEventStatuses };
export { autoSoftDeleteOldCompletedEvents as manualAutoSoftDeleteOldCompletedEvents };
