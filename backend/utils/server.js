import mongoose from "mongoose";
import { mailStatus } from "./mail.js";
import app from "./app.js";
import { startEventScheduler } from "./eventScheduler.js";
import { connectDB } from "../db.js";

// Use the PORT environment variable set by Render.com, default to 3000 for local development
const PORT = process.env.PORT || 3000;

// Add graceful shutdown handling for production
let running;
const gracefulShutdown = async (signal) => {
  console.log(`🛑 Received ${signal}, shutting down gracefully...`);
  // Finish the requests that are running, for example a payment, but wait 10 seconds at most
  setTimeout(() => process.exit(0), 10000).unref();
  await new Promise((done) => (running ? running.close(done) : done()));
  await mongoose.disconnect().catch(() => {});
  process.exit(0);
};

// Handle shutdown signals
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

// Initialize database and start server
const startServer = async () => {
  // 🛡️ Validate critical environment variables
  const requiredEnvVars = [
    "JWT_SECRET",
    "JWT_REFRESH_SECRET",
    "MONGODB_URL",
    "STRIPE_SECRET_KEY",
    "CLOUDINARY_CLOUD_NAME",
    "CLOUDINARY_API_KEY",
    "CLOUDINARY_API_SECRET"
  ];
  
  const missingEnvVars = requiredEnvVars.filter(key => !process.env[key]);
  
  if (missingEnvVars.length > 0) {
    console.error("❌ CRITICAL ERROR: Missing required environment variables:");
    missingEnvVars.forEach(key => console.error(`   - ${key}`));
    console.error("The server will not start without these variables.");
    process.exit(1);
  }

  // Start listening immediately
  console.log(`📧 ${mailStatus()}`);
  running = app.listen(PORT, () => {
    console.log(`🚀 EventifyX Backend Server running on port ${PORT}`);
    console.log(`🌐 Environment: ${process.env.NODE_ENV || 'development'}`);
    console.log(`📊 Health check available at /health`);
    
    // Start the event scheduler
    startEventScheduler();
  });

  // Connect to the database in the background, and try again until it works
  const connect = () =>
    connectDB().catch((error) => {
      console.error("❌ MongoDB Connection Error:", error.message);
      console.warn("⚠️ Trying the database again in 15 seconds.");
      setTimeout(connect, 15000);
    });
  connect();
  
  return running;
};

const server = startServer();

// Handle uncaught exceptions
process.on('uncaughtException', (error) => {
  console.error('❌ Uncaught Exception:', error);
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('❌ Unhandled Rejection at:', promise, 'reason:', reason);
  process.exit(1);
});

export default server;
