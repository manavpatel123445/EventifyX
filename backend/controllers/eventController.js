import Event from "../models/Event.js";
import EventRequest from "../models/EventRequest.js";
import User from "../models/User.js"; 
import Category from "../models/Category.js"; 
import mongoose from "mongoose";
import Payment from "../models/payment.js";
import { refundEvent } from "../services/booking.js";
import { answerLetter, changeLetter } from "../utils/letters.js";
import { canSendMail, trySend } from "../utils/mail.js";
import { cacheService } from "../services/cache.service.js";
import { CACHE_PREFIX } from "../constants/cache.constants.js";

/** Tell all buyers when the day, the time or the place is new. */
const whenAndWhere = (e) => JSON.stringify([e.startDate, e.endDate, e.startTime, e.endTime, e.venue.name, e.venue.address, e.venue.city]);
const writeToBuyers = async (event) => {
  if (!canSendMail()) return;
  for (const payment of await Payment.find({ event: event._id, status: "succeeded" })) await trySend(changeLetter(payment, event));
};

// 📝 Create Event Request (User submits request to admin)
export const createEventRequest = async (req, res) => {
  try {
    const {
      title,
      description,
      category,
      startDate,
      endDate,
      startTime,
      endTime,
      venue,
      ticketPricing,
      images,
      tags,
      spoken,
      minAge,
      goodToKnow
    } = req.body;

    // Validate category exists
    const categoryExists = await Category.findById(category);
    if (!categoryExists) {
      return res.status(400).json({
        success: false,
        message: "Invalid category selected"
      });
    }

    // Create event request
    const eventRequest = new EventRequest({
      title,
      description,
      category,
      startDate: new Date(startDate),
      endDate: new Date(endDate),
      startTime,
      endTime,
      venue,
      ticketPricing,
      images: images || [],
      requestedBy: req.user._id,
      tags: tags || [],
      spoken,
      minAge,
      goodToKnow: goodToKnow || []
    });

    await eventRequest.save();
    await eventRequest.populate([
      { path: "requestedBy", select: "name email" },
      { path: "category", select: "name" }
    ]);

    res.status(201).json({
      success: true,
      message: "Event request submitted successfully! Waiting for admin approval.",
      data: eventRequest
    });

  } catch (error) {
    console.error("Create event request error:", error);
    
    // Check if it's a Mongoose validation error
    if (error.name === "ValidationError") {
      return res.status(400).json({
        success: false,
        message: Object.values(error.errors).map(val => val.message).join(", ")
      });
    }

    res.status(/End time/.test(error.message) ? 400 : 500).json({
      success: false,
      message: error.message || "Failed to submit event request"
    });
  }
};

// 📋 Get All Event Requests (Admin only)
export const getAllEventRequests = async (req, res) => {
  try {
    const { status, page = 1, limit = 10 } = req.query;
    
    const filter = {};
    if (status) filter.status = status;

    const eventRequests = await EventRequest.find(filter)
      .populate("requestedBy", "name email")
      .populate("category", "name")
      .populate("reviewedBy", "name")
      .populate("approvedEvent", "title slug _id")
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await EventRequest.countDocuments(filter);

    res.status(200).json({
      success: true,
      data: {
        requests: eventRequests,
        pagination: {
          current: page,
          pages: Math.ceil(total / limit),
          total
        }
      }
    });

  } catch (error) {
    console.error("Get event requests error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch event requests"
    });
  }
};

// ✅ Approve Event Request (Admin only)
export const approveEventRequest = async (req, res) => {
  try {
    const { requestId } = req.params;
    const { adminNotes } = req.body;

    // Find the event request
    const eventRequest = await EventRequest.findById(requestId);
    
    if (!eventRequest) {
      return res.status(404).json({
        success: false,
        message: "Event request not found"
      });
    }

    if (eventRequest.status !== "pending") {
      return res.status(400).json({
        success: false,
        message: "Event request has already been reviewed"
      });
    }

    // Calculate total capacity from ticket pricing if venue capacity is missing
    const venue = eventRequest.venue.toObject();
    if (!venue.capacity || venue.capacity <= 0) {
      venue.capacity = eventRequest.ticketPricing.reduce((sum, ticket) => sum + (ticket.quantity || 0), 0) || 1;
    }

    // Create the approved event
    const approvedEvent = new Event({
      title: eventRequest.title,
      description: eventRequest.description,
      category: eventRequest.category,
      startDate: eventRequest.startDate,
      endDate: eventRequest.endDate,
      startTime: eventRequest.startTime,
      endTime: eventRequest.endTime,
      venue: venue,
      ticketPricing: eventRequest.ticketPricing,
      images: eventRequest.images,
      eventManager: eventRequest.requestedBy,
      originalRequest: eventRequest._id,
      approvedBy: req.user._id,
      tags: eventRequest.tags || [],
      spoken: eventRequest.spoken,
      minAge: eventRequest.minAge,
      goodToKnow: eventRequest.goodToKnow
    });

    await approvedEvent.save();

    // Update the user role to event_manager and add managed event
    const user = await User.findById(eventRequest.requestedBy);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User who made the request not found"
      });
    }
    
    // If user is not already an event manager, update their role
    if (user.role === "user") {
      user.role = "event_manager";
      user.becameManagerAt = new Date();
    }
    
    // Add this event to their managed events
    if (!user.managedEvents.some(id => id.toString() === approvedEvent._id.toString())) {
      user.managedEvents.push(approvedEvent._id);
    }
    
    await user.save();

    // Update event request status
    eventRequest.status = "approved";
    eventRequest.adminNotes = adminNotes || "";
    eventRequest.reviewedBy = req.user._id;
    eventRequest.reviewedAt = new Date();
    eventRequest.approvedEvent = approvedEvent._id;
    
    // Backfill capacity if missing so that it passes validation when saved
    if (!eventRequest.venue.capacity) {
      eventRequest.venue.capacity = venue.capacity;
    }

    await eventRequest.save();

    void trySend(answerLetter({ title: eventRequest.title, adminNotes: eventRequest.adminNotes, requestedBy: user }, true, approvedEvent.slug));

    // Populate response data
    await approvedEvent.populate([
      { path: "eventManager", select: "name email" },
      { path: "category", select: "name" },
      { path: "approvedBy", select: "name" }
    ]);
    
    // Invalidate events cache
    await cacheService.delByPattern(`app:*:v1:${CACHE_PREFIX.EVENTS}:*`);

    res.status(200).json({
      success: true,
      message: "Event request approved successfully! User is now an Event Manager.",
      data: {
        event: approvedEvent,
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          role: user.role,
          managedEvents: user.managedEvents
        }
      }
    });

  } catch (error) {
    console.error("Approve event request error:", error);
    
    if (error.name === "ValidationError") {
      return res.status(400).json({
        success: false,
        message: Object.values(error.errors).map(val => val.message).join(", ")
      });
    }

    if (error.name === "CastError") {
      return res.status(400).json({
        success: false,
        message: "Invalid ID format"
      });
    }

    res.status(500).json({
      success: false,
      message: error.message || "Failed to approve event request"
    });
  }
};

// ❌ Reject Event Request (Admin only)
export const rejectEventRequest = async (req, res) => {
  try {
    const { requestId } = req.params;
    const { adminNotes } = req.body;

    const eventRequest = await EventRequest.findById(requestId);
    
    if (!eventRequest) {
      return res.status(404).json({
        success: false,
        message: "Event request not found"
      });
    }

    if (eventRequest.status !== "pending") {
      return res.status(400).json({
        success: false,
        message: "Event request has already been reviewed"
      });
    }

    // Update event request status
    eventRequest.status = "rejected";
    eventRequest.adminNotes = adminNotes || "No specific reason provided";
    eventRequest.reviewedBy = req.user._id;
    eventRequest.reviewedAt = new Date();
    
    await eventRequest.save();
    await eventRequest.populate([
      { path: "requestedBy", select: "name email" },
      { path: "reviewedBy", select: "name" }
    ]);
    void trySend(answerLetter(eventRequest, false));

    res.status(200).json({
      success: true,
      message: "Event request rejected",
      data: eventRequest
    });

  } catch (error) {
    console.error("Reject event request error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to reject event request"
    });
  }
};

// 📊 Get User's Event Requests
export const getMyEventRequests = async (req, res) => {
  try {
    const { status, page = 1, limit = 10 } = req.query;
    
    const filter = { requestedBy: req.user._id };
    if (status) filter.status = status;

    const eventRequests = await EventRequest.find(filter)
      .populate("category", "name")
      .populate("reviewedBy", "name")
      .populate("approvedEvent", "title slug")
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await EventRequest.countDocuments(filter);

    res.status(200).json({
      success: true,
      data: {
        requests: eventRequests,
        pagination: {
          current: page,
          pages: Math.ceil(total / limit),
          total
        }
      }
    });

  } catch (error) {
    console.error("Get my event requests error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch your event requests"
    });
  }
};

// 📅 Get All Approved Events (Public)
export const getAllEvents = async (req, res) => {
  try {
    const { 
      category, 
      city, 
      date, 
      status, 
      search,
      sortBy = "startDate",
      sortOrder = "asc"
    } = req.query;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 12));
    
    const filter = { isPublic: true, isDeleted: false };
    
    // Status filtering
    // - If status === 'all', include upcoming + ongoing + completed
    // - If a valid status is provided, use it as-is (e.g., 'upcoming', 'ongoing', 'completed', 'cancelled')
    // - If no status is provided, default to active statuses only (upcoming + ongoing)
    if (status === 'all') {
      filter.status = { $in: ["upcoming", "ongoing", "completed"] };
    } else if (status) {
      filter.status = status;
    } else {
      filter.status = { $in: ["upcoming", "ongoing"] };
    }
    
    // Add filters
    if (category) filter.category = category;
    if (city) filter["venue.city"] = new RegExp(String(city).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    if (date) {
      const searchDate = new Date(date);
      const nextDay = new Date(searchDate);
      nextDay.setDate(nextDay.getDate() + 1);
      filter.startDate = { $gte: searchDate, $lt: nextDay };
    }
    
    // 🔎 Search Functionality (Optimized with Text Index)
    if (search) {
      filter.$text = { $search: search };
    }

    // Sorting - use valid field names
    const sortOptions = {};
    const validSortFields = ['startDate', 'endDate', 'title', 'createdAt', 'updatedAt'];
    const sortField = validSortFields.includes(sortBy) ? sortBy : 'startDate';
    sortOptions[sortField] = sortOrder === "desc" ? -1 : 1;

    const events = await Event.find(filter)
      .populate("eventManager", "name")
      .populate("category", "name")
      .sort(sortOptions)
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await Event.countDocuments(filter);
    
    res.status(200).json({
      success: true,
      data: {
        events,
        pagination: {
          current: parseInt(page),
          pages: Math.ceil(total / limit),
          total
        }
      }
    });

  } catch (error) {
    console.error("Get events error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch events"
    });
  }
};

// 🎯 Get Single Event by ID or Slug
export const getEventById = async (req, res) => {
  try {
    const { identifier } = req.params; // Can be ID or slug
    
    let query = mongoose.isValidObjectId(identifier) 
      ? { _id: identifier }
      : { slug: identifier };

    // Everybody can read this page, so the email and phone of the host stay private
    const event = await Event.findOne({ ...query, isDeleted: false })
      .populate("eventManager", "name profileImage")
      .populate("category", "name description")
      .select("-approvedBy -originalRequest");

    if (!event) {
      return res.status(404).json({
        success: false,
        message: "Event not found"
      });
    }

    res.status(200).json({
      success: true,
      data: event
    });

  } catch (error) {
    console.error("Get event error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch event"
    });
  }
};

// 🏠 Get Events Managed by Current User (Event Manager only)
export const getMyManagedEvents = async (req, res) => {
  try {
    const { status, page = 1, limit = 10 } = req.query;
    
    const filter = { eventManager: req.user._id, isDeleted: false };
    if (status) filter.status = status;

    const events = await Event.find(filter)
      .populate("category", "name")
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const total = await Event.countDocuments(filter);

    // Calculate stats
    const stats = await Event.aggregate([
      { $match: { eventManager: req.user._id } },
      {
        $group: {
          _id: null,
          totalEvents: { $sum: 1 },
          totalRevenue: { $sum: "$totalRevenue" },
          totalBookings: { $sum: "$totalBookings" },
          upcomingEvents: {
            $sum: { $cond: [{ $eq: ["$status", "upcoming"] }, 1, 0] }
          },
          completedEvents: {
            $sum: { $cond: [{ $eq: ["$status", "completed"] }, 1, 0] }
          }
        }
      }
    ]);

    res.status(200).json({
      success: true,
      data: {
        events,
        stats: stats[0] || {
          totalEvents: 0,
          totalRevenue: 0,
          totalBookings: 0,
          upcomingEvents: 0,
          completedEvents: 0
        },
        pagination: {
          current: page,
          pages: Math.ceil(total / limit),
          total
        }
      }
    });

  } catch (error) {
    console.error("Get managed events error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch your managed events"
    });
  }
};

// ✏️ Update Event (Event Manager only - their own events)
export const updateEvent = async (req, res) => {
  try {
    const { eventId } = req.params;
    
    const event = await Event.findOne({ 
      _id: eventId, 
      eventManager: req.user._id 
    });

    if (!event) {
      return res.status(404).json({
        success: false,
        message: "Event not found or you don't have permission to edit this event"
      });
    }

    // Don't allow updates to completed or cancelled events
    if (event.status === "completed" || event.status === "cancelled") {
      return res.status(400).json({
        success: false,
        message: "Cannot update completed or cancelled events"
      });
    }

    // Update allowed fields
    const allowedUpdates = [
      "title", "description", "venue", "images", 
      "registrationDeadline", "tags", "isPublic",
      // allow scheduling and pricing updates
      "startDate", "endDate", "startTime", "endTime", "ticketPricing",
      "spoken", "minAge", "goodToKnow"
    ];
    
    const updates = {};
    Object.keys(req.body).forEach(key => {
      if (allowedUpdates.includes(key)) {
        updates[key] = req.body[key];
      }
    });

    // How many tickets are sold comes from the payments, never from the form
    if (Array.isArray(updates.ticketPricing)) {
      const soldOf = (type) => event.ticketPricing.find((t) => t.type === type)?.sold || 0;
      const next = updates.ticketPricing.map((t) => ({ type: t.type, price: t.price, quantity: t.quantity, sold: soldOf(t.type) }));
      const tooFew = next.find((t) => t.quantity < t.sold);
      const lost = event.ticketPricing.find((t) => t.sold > 0 && !next.some((n) => n.type === t.type));
      if (tooFew || lost) {
        const { type, sold } = tooFew || lost;
        return res.status(400).json({ success: false, message: `${sold} ${type.replace("_", " ")} tickets are sold already, so there must be at least ${sold}` });
      }
      updates.ticketPricing = next;
    }

    const before = whenAndWhere(event);
    // save() also checks the start and end time; findByIdAndUpdate does not
    event.set(updates);
    await event.save();
    if (whenAndWhere(event) !== before) writeToBuyers(event).catch((e) => console.error("Change email:", e.message));
    const updatedEvent = await event.populate([
      { path: "eventManager", select: "name email" },
      { path: "category", select: "name" }
    ]);
    
    // Invalidate events cache
    await cacheService.delByPattern(`app:*:v1:${CACHE_PREFIX.EVENTS}:*`);

    res.status(200).json({
      success: true,
      message: "Event updated successfully",
      data: updatedEvent
    });

  } catch (error) {
    console.error("Update event error:", error);
    res.status(error.name === "ValidationError" || /End time/.test(error.message) ? 400 : 500).json({
      success: false,
      message: error.message || "Failed to update event"
    });
  }
};

// 🗑️ Cancel Event (its host, or an admin). All buyers get their money back.
export const cancelEvent = async (req, res) => {
  try {
    const { eventId } = req.params;
    const reason = String(req.body?.reason || "").trim().slice(0, 300);
    if (!mongoose.isValidObjectId(eventId)) return res.status(404).json({ success: false, message: "Event not found" });

    const event = await Event.findOneAndUpdate(
      { _id: eventId, isDeleted: false, status: "upcoming", ...(req.user.role === "admin" ? {} : { eventManager: req.user._id }) },
      { $set: { status: "cancelled", ...(reason ? { cancelReason: reason } : {}) } },
      { returnDocument: "after" }
    );
    if (!event) return res.status(400).json({ success: false, message: "You can only cancel your own events, before they start" });

    const { refunded, waiting } = await refundEvent(event);
    res.status(200).json({
      success: true,
      message: waiting ? `Event cancelled. ${refunded} orders are paid back, and we try ${waiting} more again soon.` : "Event cancelled successfully",
      data: { event, refunded, waiting },
    });
  } catch (error) {
    console.error("Cancel event error:", error);
    res.status(500).json({ success: false, message: "Failed to cancel event" });
  }
};

// 📈 Get Event Statistics (Event Manager - their own events)
export const getEventStats = async (req, res) => {
  try {
    const { eventId } = req.params;
    
    const event = await Event.findOne({ 
      _id: eventId, 
      eventManager: req.user._id 
    });

    if (!event) {
      return res.status(404).json({
        success: false,
        message: "Event not found or you don't have permission to view stats"
      });
    }

    // Calculate detailed statistics
    const stats = {
      basicInfo: {
        title: event.title,
        status: event.status,
        date: event.date,
        totalCapacity: event.venue.capacity
      },
      tickets: {
        totalSold: event.totalBookings,
        totalRevenue: event.totalRevenue,
        availableTickets: event.getTotalAvailableTickets(),
        ticketTypes: event.ticketPricing.map(ticket => ({
          type: ticket.type,
          price: ticket.price,
          total: ticket.quantity,
          sold: ticket.sold,
          available: ticket.quantity - ticket.sold,
          revenue: ticket.sold * ticket.price
        }))
      },
      occupancy: {
        percentage: ((event.totalBookings / event.venue.capacity) * 100).toFixed(2),
        remaining: event.venue.capacity - event.totalBookings
      }
    };

    res.status(200).json({
      success: true,
      data: stats
    });

  } catch (error) {
    console.error("Get event stats error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch event statistics"
    });
  }
};

// 📋 Get Event Requests For Events Managed By Current User (Event Manager)
export const getRequestsForManagedEvents = async (req, res) => {
  try {
    // Find events managed by the current user
    const managedEvents = await Event.find({ eventManager: req.user._id }, '_id');
    const managedEventIds = managedEvents.map(e => e._id);

    // Find event requests that have been approved and linked to these events
    const requests = await EventRequest.find({ approvedEvent: { $in: managedEventIds } })
      .populate('requestedBy', 'name email')
      .populate('category', 'name')
      .populate('reviewedBy', 'name')
      .populate('approvedEvent', 'title slug')
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      data: {
        requests
      }
    });
  } catch (error) {
    console.error('Get requests for managed events error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch requests for managed events'
    });
  }
};

// SOFT DELETE EVENT (Admin only, for completed or cancelled events)
export const softDeleteEvent = async (req, res) => {
  try {
    const { eventId } = req.params;
    const { force } = req.query; // when 'true', allow admin to delete regardless of status
    const event = await Event.findById(eventId);
    if (!event) {
      return res.status(404).json({
        success: false,
        message: 'Event not found',
      });
    }
    if (force !== 'true' && event.status !== 'cancelled' && event.status !== 'completed') {
      return res.status(400).json({
        success: false,
        message: 'Only completed or cancelled events can be deleted. Pass force=true to override.',
      });
    }
    if (["upcoming", "ongoing"].includes(event.status) && event.ticketPricing.some((t) => t.sold > 0)) {
      return res.status(400).json({
        success: false,
        message: 'People have tickets for this event. Cancel it first, so that they get their money back.',
      });
    }
    if (event.isDeleted) {
      return res.status(400).json({
        success: false,
        message: 'Event is already deleted',
      });
    }
    event.isDeleted = true;
    await event.save();
    
    // Invalidate events cache
    await cacheService.delByPattern(`app:*:v1:${CACHE_PREFIX.EVENTS}:*`);
    
    res.status(200).json({
      success: true,
      message: 'Event soft deleted successfully',
      data: event,
    });
  } catch (error) {
    console.error('Soft delete event error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to soft delete event',
    });
  }
};

// AUTO SOFT DELETE COMPLETED EVENTS (Scheduled job or manual trigger)
export const autoSoftDeleteCompletedEvents = async (req, res) => {
  try {
    // Find all completed events that are older than 30 days and not already deleted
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
    }
    
    // Invalidate events cache
    if (deletedCount > 0) {
      await cacheService.delByPattern(`app:*:v1:${CACHE_PREFIX.EVENTS}:*`);
    }
    
    res.status(200).json({
      success: true,
      message: `${deletedCount} completed events have been soft deleted`,
      deletedCount,
      eventsDeleted: eventsToDelete.map(e => ({ id: e._id, title: e.title, endDate: e.endDate }))
    });
  } catch (error) {
    console.error('Auto soft delete completed events error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to auto soft delete completed events',
    });
  }
};