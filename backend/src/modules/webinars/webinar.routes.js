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
  uploadVideo,
  verifyAccess,
} from "./webinar.controller.js";
import { uploadWebinarVideo } from "./webinar.upload.js";
import {
  getFollowUpOverview,
  saveFollowUpSequence,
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

router.post("/super-admin/webinars/upload-video", protect, onlySuperAdmin, withUploadError, uploadVideo);
router.get("/super-admin/webinars", protect, onlySuperAdmin, asyncRoute(listWebinars));
router.post("/super-admin/webinars", protect, onlySuperAdmin, asyncRoute(createWebinar));
router.get("/super-admin/webinars/:id/follow-ups", protect, onlySuperAdmin, asyncRoute(getFollowUpOverview));
router.put("/super-admin/webinars/:id/follow-ups/:segment", protect, onlySuperAdmin, asyncRoute(saveFollowUpSequence));
router.post("/super-admin/webinars/:id/follow-ups/:segment/test", protect, onlySuperAdmin, asyncRoute(sendFollowUpTest));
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
