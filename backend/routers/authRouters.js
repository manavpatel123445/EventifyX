import express from "express";
import { 
  register, 
  login, 
  refresh, 
  getMe, 
  forgotPassword, 
  resetPassword 
} from "../controllers/authController.js";
import { protect } from "../middlewares/authMiddleware.js";
import { authLimiter, mailLimiter, registerLimiter } from "../middlewares/rateLimiter.js";

const router = express.Router();

// Public routes with rate limiting
router.post("/register", registerLimiter, register);
router.post("/login", authLimiter, login);
router.post("/refresh", refresh);
router.post("/forgot-password", mailLimiter, forgotPassword);
router.put("/reset-password/:resettoken", authLimiter, resetPassword);

// Protected routes
router.get("/me", protect, getMe);

export default router;
