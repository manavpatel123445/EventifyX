import express from "express";
import { protect } from "../middlewares/authMiddleware.js";
import { getSaved, saveEvent, unsaveEvent } from "../controllers/savedController.js";
import { getProfile, updateProfile, changePassword, deleteAccount } from "../controllers/userController.js";

const router = express.Router();


router.use(protect);


router.get("/me", getProfile);

router.put("/me", updateProfile);

router.get("/me/saved", getSaved);

router.put("/me/saved/:eventId", saveEvent);

router.delete("/me/saved/:eventId", unsaveEvent);

router.patch("/me/change-password", changePassword);

router.delete("/me", deleteAccount);

export default router;




