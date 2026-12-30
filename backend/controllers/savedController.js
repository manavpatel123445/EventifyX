import mongoose from "mongoose";
import Event from "../models/Event.js";
import User from "../models/User.js";

/** The ids of the events that this person keeps for later. */
export const getSaved = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select("savedEvents");
    res.json({ success: true, data: user?.savedEvents ?? [] });
  } catch (error) {
    console.error("Get saved events error:", error);
    res.status(500).json({ success: false, message: "Could not read your saved events" });
  }
};

/** Save or remove. The number on the event changes only when something really changed. */
const change = (add) => async (req, res) => {
  try {
    const { eventId } = req.params;
    if (!mongoose.isValidObjectId(eventId) || (add && !(await Event.exists({ _id: eventId, isDeleted: false })))) {
      return res.status(404).json({ success: false, message: "Event not found" });
    }
    const done = await User.updateOne(
      { _id: req.user._id, savedEvents: add ? { $ne: eventId } : eventId },
      add ? { $push: { savedEvents: eventId } } : { $pull: { savedEvents: eventId } }
    );
    if (done.modifiedCount) {
      await Event.updateOne({ _id: eventId, ...(add ? {} : { saves: { $gt: 0 } }) }, { $inc: { saves: add ? 1 : -1 } });
    }
    res.json({ success: true });
  } catch (error) {
    console.error("Save event error:", error);
    res.status(500).json({ success: false, message: "Could not save the event" });
  }
};
export const saveEvent = change(true);
export const unsaveEvent = change(false);
