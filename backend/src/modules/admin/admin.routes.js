import express from "express";
import protect from "../../middlewares/auth.middleware.js";
import adminController from "./admin.controller.js";
import {
  createWildThought,
  deleteWildThought,
  getWildThoughts,
  updateWildThought
} from "./wildThought.controller.js";
import {
  listAdminCommissionClaims,
  processAdminCommissionClaim
} from "../affiliates/commissionClaims.controller.js";
import {
  approveAdminRemoteJobSubscriber,
  getAdminRemoteJobConfig,
  listAdminRemoteJobSubscribers,
  resetAdminRemoteJobSlots,
  updateAdminRemoteJobConfig
} from "../remoteJobs/remoteJob.controller.js";

const router = express.Router();

// 🔒 SUPER ADMIN ONLY
const onlyAdmin = (req, res, next) => {
  if (req.user.role !== "super_admin") {
    return res.status(403).json({
      message: "Access denied"
    });
  }
  next();
};

router.get("/remote-jobs/config", protect, onlyAdmin, getAdminRemoteJobConfig);
router.put("/remote-jobs/config", protect, onlyAdmin, updateAdminRemoteJobConfig);
router.get("/remote-jobs/subscribers", protect, onlyAdmin, listAdminRemoteJobSubscribers);
router.post("/remote-jobs/subscribers/:id/approve", protect, onlyAdmin, approveAdminRemoteJobSubscriber);
router.post("/remote-jobs/reset-slots", protect, onlyAdmin, resetAdminRemoteJobSlots);

// ================= OVERVIEW =================
router.get("/wild-thoughts", protect, onlyAdmin, getWildThoughts);
router.post("/wild-thoughts", protect, onlyAdmin, createWildThought);
router.patch("/wild-thoughts/:id", protect, onlyAdmin, updateWildThought);
router.delete("/wild-thoughts/:id", protect, onlyAdmin, deleteWildThought);

router.get(
  "/overview",
  protect,
  onlyAdmin,
  adminController.getOverview
);

router.get(
  "/revenue",
  protect,
  onlyAdmin,
  adminController.getRevenue
);

router.get(
  "/businesses",
  protect,
  onlyAdmin,
  adminController.listBusinesses
);

router.get("/users", protect, onlyAdmin, adminController.listUsers);
router.patch("/users/:userId/role", protect, onlyAdmin, adminController.updateUserRole);

router.get(
  "/subscriptions",
  protect,
  onlyAdmin,
  adminController.listSubscriptions
);

router.get(
  "/subscriptions/email-audience",
  protect,
  onlyAdmin,
  adminController.getSubscriptionEmailAudience
);

router.get(
  "/subscriptions/email-drafts",
  protect,
  onlyAdmin,
  adminController.listSubscriptionEmailDrafts
);

router.put(
  "/subscriptions/email-drafts",
  protect,
  onlyAdmin,
  adminController.saveSubscriptionEmailDraft
);

router.post(
  "/subscriptions/email-drafts/:id/send",
  protect,
  onlyAdmin,
  adminController.sendSubscriptionEmailDraft
);

router.get(
  "/subscriptions/email-campaigns/:id",
  protect,
  onlyAdmin,
  adminController.getSubscriptionEmailCampaign
);

// ================= BUSINESS DETAILS =================
router.get(
  "/business/:id",
  protect,
  onlyAdmin,
  adminController.getBusinessDetails
);

router.put(
  "/business/:id/owner-password",
  protect,
  onlyAdmin,
  adminController.updateBusinessOwnerPassword
);

router.put(
  "/business/:id/users/:userId/password",
  protect,
  onlyAdmin,
  adminController.updateBusinessUserPassword
);

// ================= SUBSCRIPTION CONTROL =================
router.put(
  "/business/:id/subscription",
  protect,
  onlyAdmin,
  adminController.updateSubscription
);

// ================= BUSINESS CONTROL =================
router.put(
  "/business/:id/suspend",
  protect,
  onlyAdmin,
  adminController.suspendBusiness
);

router.put(
  "/business/:id/unsuspend",
  protect,
  onlyAdmin,
  adminController.unsuspendBusiness
);

router.delete(
  "/business/:id",
  protect,
  onlyAdmin,
  adminController.deleteBusiness
);

router.put(
  "/business/:id/archive",
  protect,
  onlyAdmin,
  adminController.archiveBusiness
);

router.put(
  "/business/:id/unarchive",
  protect,
  onlyAdmin,
  adminController.unarchiveBusiness
);

// ================= AFFILIATE SETTINGS =================
router.get(
  "/affiliate-settings",
  protect,
  onlyAdmin,
  adminController.getAffiliateSettings
);

router.put(
  "/affiliate-settings",
  protect,
  onlyAdmin,
  adminController.updateAffiliateSettings
);

router.get(
  "/plan-access",
  protect,
  onlyAdmin,
  adminController.getPlanAccessSettings
);

router.put(
  "/plan-access",
  protect,
  onlyAdmin,
  adminController.updatePlanAccessSettings
);

router.put(
  "/settings/admin-contact",
  protect,
  onlyAdmin,
  adminController.updateAdminContact
);

// ================= REPORT COMMUNICATIONS =================
router.get(
  "/report-subscriptions",
  protect,
  onlyAdmin,
  adminController.listReportSubscriptions
);

router.post(
  "/report-subscriptions",
  protect,
  onlyAdmin,
  adminController.createReportSubscription
);

router.patch(
  "/report-subscriptions/:id",
  protect,
  onlyAdmin,
  adminController.updateReportSubscription
);

router.delete(
  "/report-subscriptions/:id",
  protect,
  onlyAdmin,
  adminController.removeReportSubscription
);

router.post(
  "/report-subscriptions/:id/test",
  protect,
  onlyAdmin,
  adminController.sendReportSubscriptionTest
);

router.get(
  "/report-subscriptions/:id/history",
  protect,
  onlyAdmin,
  adminController.listReportDeliveryHistory
);

router.get(
  "/email-health",
  protect,
  onlyAdmin,
  adminController.getEmailHealth
);

router.get("/communications/messages", protect, onlyAdmin, adminController.listCommunicationDeliveries);
router.post("/communications/messages", protect, onlyAdmin, adminController.sendCommunicationMessage);
router.get("/communications/drafts", protect, onlyAdmin, adminController.listCommunicationDrafts);
router.post("/communications/drafts", protect, onlyAdmin, adminController.createCommunicationDraft);
router.patch("/communications/drafts/:id", protect, onlyAdmin, adminController.updateCommunicationDraft);
router.delete("/communications/drafts/:id", protect, onlyAdmin, adminController.removeCommunicationDraft);

// ================= OUTREACH CAMPAIGNS =================
router.get("/email-campaigns", protect, onlyAdmin, adminController.listEmailCampaigns);
router.get("/email-campaigns/audience-count", protect, onlyAdmin, adminController.getEmailAudienceCount);
router.get("/email-registry", protect, onlyAdmin, adminController.listEmailRegistry);
router.patch("/email-registry/:userId/preference", protect, onlyAdmin, adminController.updateEmailPreference);
router.post("/email-campaigns", protect, onlyAdmin, adminController.createEmailCampaign);
router.patch("/email-campaigns/:id", protect, onlyAdmin, adminController.updateEmailCampaign);
router.post("/email-campaigns/:id/cancel", protect, onlyAdmin, adminController.cancelEmailCampaign);
router.post("/email-campaigns/:id/test", protect, onlyAdmin, adminController.sendCampaignTestEmail);
router.post("/email-campaigns/:id/retry", protect, onlyAdmin, adminController.retryEmailCampaign);

// ================= AFFILIATE MANAGEMENT =================
router.get(
  "/affiliates",
  protect,
  onlyAdmin,
  adminController.listAffiliates
);
router.get("/commission-claims", protect, onlyAdmin, listAdminCommissionClaims);
router.post(
  "/commission-claims/:id/:decision",
  protect,
  onlyAdmin,
  processAdminCommissionClaim
);

// Operation logs (imports)
router.get(
  "/operation-logs",
  protect,
  onlyAdmin,
  adminController.listOperationLogs
);

router.post(
  "/operation-logs/:id/retry",
  protect,
  onlyAdmin,
  adminController.retryOperationLog
);

router.get(
  "/operation-logs/:id",
  protect,
  onlyAdmin,
  adminController.getOperationLog
);

router.post(
  "/affiliates/:id/payout",
  protect,
  onlyAdmin,
  adminController.processAffiliatePayout
);

// =============== PAYOUTS ================
router.get(
  "/payout-requests",
  protect,
  onlyAdmin,
  adminController.listPayoutRequests
);

router.post(
  "/payouts/:id/settle",
  protect,
  onlyAdmin,
  adminController.settlePayoutRequest
);

router.put(
  "/payout-requests/:id/approve",
  protect,
  onlyAdmin,
  adminController.approvePayoutRequest
);

router.put(
  "/payout-requests/:id/reject",
  protect,
  onlyAdmin,
  adminController.rejectPayoutRequest
);

// =============== PARTNERS LEDGER ================
router.get(
  "/partners-ledger",
  protect,
  onlyAdmin,
  adminController.getPartnersLedger
);

// =============== SETTLE BALANCE ================
router.post(
  "/settle-payout",
  protect,
  onlyAdmin,
  adminController.settleBalance
);

router.get(
  "/affiliates/:id/payout-history",
  protect,
  onlyAdmin,
  adminController.getPartnerPayoutHistory
);

router.get(
  "/withdrawal-history",
  protect,
  onlyAdmin,
  adminController.getWithdrawalHistory
);

export default router;