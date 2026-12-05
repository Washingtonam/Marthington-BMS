import express from "express";
import protect from "../../middlewares/auth.middleware.js";
import requireActivePartner from "./activePartner.middleware.js";
import {
  archivePartnerResource,
  createPartnerInvitation,
  createPartnerResource,
  getPartnerApplicationStatus,
  getPartnerClickHistory,
  listPartnerApplications,
  listPartnerInvitations,
  listPartnerResourcesForAdmin,
  listPublishedPartnerResources,
  reviewPartnerApplication,
  revokePartnerInvitation,
  updatePartnerResource
} from "./partner.controller.js";

const router = express.Router();
const asyncRoute = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);

const onlySuperAdmin = (req, res, next) => {
  if (req.user?.role !== "super_admin") return res.status(403).json({ message: "Super Admin access is required." });
  return next();
};

router.get("/affiliates/status", protect, asyncRoute(getPartnerApplicationStatus));
router.get("/partners/click-history", protect, requireActivePartner, asyncRoute(getPartnerClickHistory));
router.get("/partners/resources", protect, requireActivePartner, asyncRoute(listPublishedPartnerResources));

router.get("/super-admin/partners/applications", protect, onlySuperAdmin, asyncRoute(listPartnerApplications));
router.patch("/super-admin/partners/:userId/status", protect, onlySuperAdmin, asyncRoute(reviewPartnerApplication));
router.get("/super-admin/partners/invitations", protect, onlySuperAdmin, asyncRoute(listPartnerInvitations));
router.post("/super-admin/partners/invitations", protect, onlySuperAdmin, asyncRoute(createPartnerInvitation));
router.delete("/super-admin/partners/invitations/:id", protect, onlySuperAdmin, asyncRoute(revokePartnerInvitation));
router.get("/super-admin/partners/resources", protect, onlySuperAdmin, asyncRoute(listPartnerResourcesForAdmin));
router.post("/super-admin/partners/resources", protect, onlySuperAdmin, asyncRoute(createPartnerResource));
router.put("/super-admin/partners/resources/:id", protect, onlySuperAdmin, asyncRoute(updatePartnerResource));
router.delete("/super-admin/partners/resources/:id", protect, onlySuperAdmin, asyncRoute(archivePartnerResource));

export default router;
