import Event from "../models/Event.js";
import cron from 'node-cron';
import { cleanupExpiredReservations } from "../controllers/paymentController.js";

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
    for (const event of events) {
      const status = statusAt(event);
      if (status !== event.status) {
        await Event.updateOne({ _id: event._id, status: event.status }, { $set: { status } });
        console.log(`Event "${event.title}" is ${status} now`);
      }
    }
  } catch (error) {
    console.error("Error updating event statuses:", error);
  }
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
  // Run every 30 minutes to update event statuses
  cron.schedule('*/30 * * * *', () => {
    updateEventStatuses();
    cleanupExpiredReservations().catch(() => {});
  });
  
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
