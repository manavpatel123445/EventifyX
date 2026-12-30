/* eslint-disable @typescript-eslint/no-explicit-any */
import axiosInstance from "./axiosInstance";

// Use the shared instance from axiosInstance.ts
const eventAPI = axiosInstance;

/**
 * Uploads an event image to Cloudinary
 * @param file The image file to upload
 * @returns A promise that resolves to the Cloudinary URL of the uploaded image
 */
export const uploadImage = async (file: File): Promise<string> => {
  const formData = new FormData();
  formData.append("file", file);

  try {
    const response = await eventAPI.post("/uploads/image", formData, {
      headers: {
        "Content-Type": "multipart/form-data",
      },
    });
    // The backend returns { success: true, url: "..." } or similar
    return response.data.url || response.data.data?.url || response.data.secure_url;
  } catch (error) {
    console.error("Image upload error:", error);
    throw error;
  }
};

export const createEventRequest = async (eventData: EventRequestData) => {
  const { data } = await eventAPI.post("/events/request", eventData);
  return data;
};

export const getMyEventRequests = async (params?: {
  status?: string;
  page?: number;
  limit?: number;
}) => {
  const { data } = await eventAPI.get("/events/my-requests", { params });
  return data;
};

// Public Event Services
export const getAllEvents = async (params?: {
  category?: string;
  city?: string;
  date?: string;
  status?: string;
  search?: string;
  page?: number;
  limit?: number;
  sortBy?: string;
  sortOrder?: string;
}) => {
  const { data } = await eventAPI.get("/events/", { params });
  return data;
};

export const getEventById = async (identifier: string) => {
  const { data } = await eventAPI.get(`/events/${identifier}`);
  return data;
};

// Event Manager Services
export const getMyManagedEvents = async (params?: {
  status?: string;
  page?: number;
  limit?: number;
}) => {
  const { data } = await eventAPI.get("/events/managed", { params });
  return data;
};

export const getRequestsForManagedEvents = async (params?: { status?: string; page?: number; limit?: number }) => {
  const { data } = await eventAPI.get("/events/managed/requests", { params });
  return data;
};

export const updateEvent = async (eventId: string, updates: Partial<EventRequestData>) => {
  const { data } = await eventAPI.put(`/events/${eventId}`, updates);
  return data;
};

export const cancelEvent = async (eventId: string, reason?: string) => {
  const { data } = await eventAPI.patch(`/events/${eventId}/cancel`, { reason });
  return data;
};

// Admin: Soft delete an event
export const softDeleteEventAdmin = async (eventId: string) => {
  const { data } = await eventAPI.patch(`/events/admin/${eventId}/soft-delete?force=true`);
  return data;
};

export const requestEventCancellation = async (eventId: string, reason: string) => {
  const { data } = await eventAPI.post(`/events/${eventId}/request-cancellation`, { reason });
  return data;
};

export const getEventStats = async (eventId: string) => {
  const { data } = await eventAPI.get(`/events/${eventId}/stats`);
  return data;
};

export const getAllEventRequests = async (params?: {
  status?: string;
  page?: number;
  limit?: number;
}) => {
  const queryString = params ? new URLSearchParams(params as any).toString() : "";
  const { data } = await eventAPI.get(`/events/admin/requests${queryString ? `?${queryString}` : ""}`);
  return data;
};

export const approveEventRequest = async (requestId: string, adminNotes?: string) => {
  const { data } = await eventAPI.post(`/events/admin/requests/${requestId}/approve`, { adminNotes: adminNotes || "" });
  return data;
};

export const rejectEventRequest = async (requestId: string, reason?: string) => {
  const { data } = await eventAPI.post(`/events/admin/requests/${requestId}/reject`, { adminNotes: reason });
  return data;
};

// TypeScript interfaces
export interface EventRequestData {
  title: string;
  description: string;
  category: string;
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  venue: {
    name: string;
    address: string;
    city: string;
    state: string;
    capacity: number;
  };
  ticketPricing: {
    type: string;
    price: number;
    quantity: number;
  }[];
  images?: string[];
  tags?: string[];
  spoken?: string;
  minAge?: number;
  goodToKnow?: string[];
}

export interface Event {
  _id: string;
  title: string;
  description: string;
  category: {
    _id: string;
    name: string;
  };
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  venue: {
    name: string;
    address: string;
    city: string;
    state: string;
    capacity?: number;
  };
  ticketPricing: {
    type: string;
    price: number;
    quantity: number;
    sold: number;
  }[];
  images: string[];
  eventManager: {
    profileImage?: string;
    _id: string;
    name: string;
    email: string;
  };
  status: "upcoming" | "ongoing" | "completed" | "cancelled";
  isPublic: boolean;
  spoken?: string;
  minAge?: number;
  goodToKnow?: string[];
  saves?: number;
  totalBookings: number;
  totalRevenue: number;
  slug: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface EventRequest {
  _id: string;
  title: string;
  description: string;
  category: {
    _id: string;
    name: string;
  };
  startDate: string;
  endDate: string;
  startTime: string;
  endTime: string;
  venue: {
        name: string;
    address: string;
    city: string;
    state: string;
    capacity: number;
  };
  ticketPricing: {
    type: string;
    price: number;
    quantity: number;
  }[];
  images: string[];
  requestedBy: {
    _id: string;
    name: string;
    email: string;
  };
  status: "pending" | "approved" | "rejected";
  adminNotes?: string;
  reviewedBy?: {
    _id: string;
    name: string;
  };
  reviewedAt?: string;
  approvedEvent?: string;
  createdAt: string;
  updatedAt: string;
}

export const getTicketsBySessionId = async (sessionId: string) => {
  const { data } = await eventAPI.get(`/events/tickets/session/${sessionId}`);
  return data;
};
