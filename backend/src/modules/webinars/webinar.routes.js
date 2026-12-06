import express from "express";
import protect from "../../middlewares/auth.middleware.js";
import Webinar from "./webinar.model.js";
import {
  createWebinar,
  deleteWebinar,
  getPublicPresence,
  getPublicWebinar,
  heartbeat,
  initializeWebinarPayment,
  listAttendees,
  listWebinars,
  postMessage,
  recordAttendeeActivity,
  registerAttendee,
  updateWebinar,
  uploadCoverImage,
  uploadVideo,
  verifyAccess,
} from "./webinar.controller.js";
import { uploadWebinarVideo } from "./webinar.upload.js";
import { uploadWebinarCover } from "./webinar.image.upload.js";
import {
  getFollowUpOverview,
  listFollowUpContacts,
  listFollowUpReviewQueue,
  listFollowUpTemplates,
  approveFollowUpDeliveries,
  deleteFollowUpTemplate,
  saveFollowUpSequence,
  saveFollowUpTemplate,
  sendManualFollowUp,
  sendFollowUpTest,
  showWebinarUnsubscribe,
  unsubscribeWebinarAttendee,
} from "./webinarFollowUp.controller.js";

const router = express.Router();
const asyncRoute = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);

const onlySuperAdmin = (req, res, next) => {
  if (req.user?.role !== "super_admin") {
    return res.status(403).json({ message: "Access denied." });
  }
  return next();
};

const withUploadError = (req, res, next) => {
  uploadWebinarVideo(req, res, (error) => {
    if (error) {
      const status = error.code === "LIMIT_FILE_SIZE" ? 413 : error.status || 400;
      return res.status(status).json({ message: error.message || "Video upload failed." });
    }
    return next();
  });
};

const withImageUploadError = (req, res, next) => {
  uploadWebinarCover(req, res, (error) => {
    if (error) {
      const status = error.code === "LIMIT_FILE_SIZE" ? 413 : error.status || 400;
      return res.status(status).json({ message: error.message || "Cover image upload failed." });
    }
    return next();
  });
};

router.post("/super-admin/webinars/upload-video", protect, onlySuperAdmin, withUploadError, uploadVideo);
router.post("/super-admin/webinars/upload-cover", protect, onlySuperAdmin, withImageUploadError, uploadCoverImage);
router.get("/super-admin/webinars", protect, onlySuperAdmin, asyncRoute(listWebinars));
router.post("/super-admin/webinars", protect, onlySuperAdmin, asyncRoute(createWebinar));
router.get("/super-admin/webinars/:id/follow-ups", protect, onlySuperAdmin, asyncRoute(getFollowUpOverview));
router.put("/super-admin/webinars/:id/follow-ups/:segment", protect, onlySuperAdmin, asyncRoute(saveFollowUpSequence));
router.post("/super-admin/webinars/:id/follow-ups/:segment/test", protect, onlySuperAdmin, asyncRoute(sendFollowUpTest));
router.get("/super-admin/webinars/:id/follow-ups/:segment/contacts", protect, onlySuperAdmin, asyncRoute(listFollowUpContacts));
router.get("/super-admin/webinars/:id/follow-ups/:segment/review", protect, onlySuperAdmin, asyncRoute(listFollowUpReviewQueue));
router.post("/super-admin/webinars/:id/follow-ups/:segment/review/approve", protect, onlySuperAdmin, asyncRoute(approveFollowUpDeliveries));
router.post("/super-admin/webinars/:id/follow-ups/:segment/manual", protect, onlySuperAdmin, asyncRoute(sendManualFollowUp));
router.get("/super-admin/webinar-follow-up-templates", protect, onlySuperAdmin, asyncRoute(listFollowUpTemplates));
router.post("/super-admin/webinar-follow-up-templates", protect, onlySuperAdmin, asyncRoute(saveFollowUpTemplate));
router.put("/super-admin/webinar-follow-up-templates/:templateId", protect, onlySuperAdmin, asyncRoute(saveFollowUpTemplate));
router.delete("/super-admin/webinar-follow-up-templates/:templateId", protect, onlySuperAdmin, asyncRoute(deleteFollowUpTemplate));
router.get("/super-admin/webinars/:id/attendees", protect, onlySuperAdmin, asyncRoute(listAttendees));
router.put("/super-admin/webinars/:id", protect, onlySuperAdmin, asyncRoute(updateWebinar));
router.delete("/super-admin/webinars/:id", protect, onlySuperAdmin, asyncRoute(deleteWebinar));

router.get("/webinars/public/:slug", asyncRoute(getPublicWebinar));
router.post("/webinars/public/:slug/register", asyncRoute(registerAttendee));
router.post("/webinars/public/:slug/activity", asyncRoute(recordAttendeeActivity));
router.post("/webinars/public/:slug/message", asyncRoute(postMessage));
router.post("/webinars/public/:slug/heartbeat", asyncRoute(heartbeat));
router.get("/webinars/public/:slug/presence", asyncRoute(getPublicPresence));
router.post("/webinars/public/:slug/initialize-payment", asyncRoute(initializeWebinarPayment));
router.get("/webinars/public/:slug/verify-access/:attendeeId", asyncRoute(verifyAccess));
router.get("/webinars/unsubscribe", asyncRoute(showWebinarUnsubscribe));
router.post("/webinars/unsubscribe", express.urlencoded({ extended: false, limit: "4kb" }), asyncRoute(unsubscribeWebinarAttendee));

export default router;
