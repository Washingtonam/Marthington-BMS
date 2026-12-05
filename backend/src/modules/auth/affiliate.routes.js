import express from "express";
import affiliateController from "./affiliate.controller.js";

const router = express.Router();

router.post("/register", affiliateController.registerAffiliate);
router.get("/invitations/:token", affiliateController.getAffiliateInvitation);
router.post("/invitations/:token/accept", affiliateController.acceptAffiliateInvitation);

export default router;
