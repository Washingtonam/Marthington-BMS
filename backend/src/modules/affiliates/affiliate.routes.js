import express from "express";
import protect from "../../middlewares/auth.middleware.js";
import affiliateController from "./affiliate.controller.js";
import {
  agentClaimList,
  createAgentCpaClaim
} from "./commissionClaims.controller.js";
import requireActivePartner from "../partners/activePartner.middleware.js";

const router = express.Router();

router.post("/track-click", affiliateController.trackAffiliateClick);
router.post("/activate", protect, affiliateController.activateAgentMode);
router.get("/dashboard", protect, requireActivePartner, affiliateController.getAffiliateDashboard);
router.get("/profile", protect, requireActivePartner, affiliateController.getAffiliateProfile);
router.put("/profile", protect, requireActivePartner, affiliateController.updateAffiliateProfile);
router.get("/commission-claims", protect, requireActivePartner, agentClaimList);
router.post("/commission-claims", protect, requireActivePartner, createAgentCpaClaim);

export default router;
