import express from "express";
import {
  getPublicConfig,
  getRemoteJobAccess,
  initializeRemoteJobPayment,
  verifyRemoteJobPayment
} from "./remoteJob.controller.js";

const router = express.Router();

router.get("/public-config", getPublicConfig);
router.post("/initialize-payment", initializeRemoteJobPayment);
router.post("/verify-payment", verifyRemoteJobPayment);
router.get("/access/:reference", getRemoteJobAccess);

export default router;

