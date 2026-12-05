import express from "express";
import protect from "../../middlewares/auth.middleware.js";
import payoutController from "./payout.controller.js";
import requireActivePartner from "../partners/activePartner.middleware.js";

const router = express.Router();

router.post("/", protect, requireActivePartner, payoutController.createPayoutRequest);
router.get("/", protect, requireActivePartner, payoutController.getPayoutRequests);

export default router;
