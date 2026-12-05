import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { sendWebinarFollowUpEmail } from "../../utils/emailService.js";
import Webinar from "./webinar.model.js";
import WebinarAttendee from "./webinarAttendee.model.js";
import WebinarFollowUpDelivery from "./webinarFollowUpDelivery.model.js";
import WebinarFollowUpSequence from "./webinarFollowUpSequence.model.js";
import WebinarEmailSuppression from "./webinarEmailSuppression.model.js";
import {
  FOLLOW_UP_SEGMENTS,
  FOLLOW_UP_SEGMENT_LABELS,
  interpolateFollowUpTemplate,
  validateFollowUpConfig,
} from "./webinarFollowUp.utils.js";
import {
  stopPromotionalFollowUps,
  stopFollowUpSequence,
} from "./webinarFollowUp.service.js";

const escapeHtml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#039;");

const attendeeSegmentExpression = {
  $switch: {
    branches: [
      { case: { $eq: ["$paymentStatus", "paid"] }, then: "paid" },
      {
        case: {
          $and: [
            { $ne: [{ $ifNull: ["$checkoutStartedAt", null] }, null] },
            { $ne: ["$paymentStatus", "paid"] },
          ],
        },
        then: "checkout_started_unpaid",
      },
      {
        case: {
          $and: [
            { $ne: [{ $ifNull: ["$sessionCompletedAt", null] }, null] },
            { $ne: ["$paymentStatus", "paid"] },
          ],
        },
        then: "completed_unpaid",
      },
      {
        case: { $ne: [{ $ifNull: ["$sessionStartedAt", null] }, null] },
        then: "started_not_completed",
      },
    ],
    default: "registered_not_started",
  },
};

const validAdminWebinar = async (webinarId, res) => {
  if (!mongoose.isValidObjectId(webinarId)) {
    res.status(400).json({ message: "Invalid webinar ID." });
    return null;
  }
  const webinar = await Webinar.findById(webinarId).lean();
  if (!webinar) res.status(404).json({ message: "Webinar not found." });
  return webinar || null;
};

export const getFollowUpOverview = async (req, res) => {
  const webinar = await validAdminWebinar(req.params.id, res);
  if (!webinar) return;
  const [sequences, segmentCounts, deliveryCounts] = await Promise.all([
    WebinarFollowUpSequence.find({ webinarId: webinar._id }).lean(),
    WebinarAttendee.aggregate([
      { $match: { webinarId: webinar._id } },
      { $project: { segment: attendeeSegmentExpression } },
      { $group: { _id: "$segment", count: { $sum: 1 } } },
    ]),
    WebinarFollowUpDelivery.aggregate([
      { $match: { webinarId: webinar._id } },
      { $group: { _id: { sequenceId: "$sequenceId", status: "$status" }, count: { $sum: 1 } } },
    ]),
  ]);
  const sequenceBySegment = new Map(sequences.map((sequence) => [sequence.segment, sequence]));
  const attendeesBySegment = new Map(segmentCounts.map((item) => [item._id, item.count]));
  const deliveriesBySequence = new Map();
  deliveryCounts.forEach((item) => {
    const key = String(item._id.sequenceId);
    const group = deliveriesBySequence.get(key) || { sent: 0, failed: 0, skipped: 0, pending: 0, sending: 0 };
    group[item._id.status] = item.count;
    deliveriesBySequence.set(key, group);
  });
  return res.json({
    segments: FOLLOW_UP_SEGMENTS.map((segment) => {
      const sequence = sequenceBySegment.get(segment) || {
        webinarId: webinar._id,
        segment,
        enabled: false,
        purpose: segment === "paid" ? "operational" : "promotional",
        delayMinutes: 60,
        subject: "",
        messageTemplate: "",
      };
      return {
        segment,
        label: FOLLOW_UP_SEGMENT_LABELS[segment],
        attendeeCount: attendeesBySegment.get(segment) || 0,
        sequence,
        deliveries: deliveriesBySequence.get(String(sequence._id)) || {
          sent: 0, failed: 0, skipped: 0, pending: 0, sending: 0,
        },
      };
    }),
  });
};

export const saveFollowUpSequence = async (req, res) => {
  const webinar = await validAdminWebinar(req.params.id, res);
  if (!webinar) return;
  const validated = validateFollowUpConfig(req.body || {}, req.params.segment);
  if (validated.error) return res.status(400).json({ message: validated.error });
  const previous = await WebinarFollowUpSequence.findOne({
    webinarId: webinar._id,
    segment: req.params.segment,
  });
  const sequence = await WebinarFollowUpSequence.findOneAndUpdate(
    { webinarId: webinar._id, segment: req.params.segment },
    {
      $set: { ...validated.value, updatedBy: req.user.id },
      $setOnInsert: { webinarId: webinar._id, segment: req.params.segment, createdBy: req.user.id },
    },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
  );
  if (previous && (
    !sequence.enabled
    || previous.purpose !== sequence.purpose
  )) {
    await stopFollowUpSequence(sequence._id, "sequence_disabled");
  }
  return res.json({ sequence });
};

export const sendFollowUpTest = async (req, res) => {
  const webinar = await validAdminWebinar(req.params.id, res);
  if (!webinar) return;
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return res.status(400).json({ message: "Enter a valid test email address." });
  }
  const sequence = await WebinarFollowUpSequence.findOne({
    webinarId: webinar._id,
    segment: req.params.segment,
  }).lean();
  if (!sequence) return res.status(404).json({ message: "Save this follow-up sequence before sending a test." });

  const frontendUrl = String(process.env.FRONTEND_URL || "https://bms.marthington.com.ng").replace(/\/+$/, "");
  const link = `${frontendUrl}/#/live/${encodeURIComponent(webinar.slug)}`;
  const variables = {
    attendeeName: "Test attendee",
    webinarTitle: webinar.title,
    presenterName: webinar.presenterName || "Marthington",
    shareLink: link,
    resumeLink: link,
  };
  await sendWebinarFollowUpEmail({
    recipientEmail: email,
    recipientName: "Test attendee",
    subject: `[TEST] ${interpolateFollowUpTemplate(sequence.subject, variables)}`.replace(/[\r\n]+/g, " ").slice(0, 200),
    bodyText: interpolateFollowUpTemplate(sequence.messageTemplate, variables),
    purpose: sequence.purpose,
    preview: true,
  });
  return res.json({ message: "Test email sent." });
};

const readUnsubscribeToken = (token) => {
  const decoded = jwt.verify(token, process.env.JWT_SECRET);
  if (
    decoded.purpose !== "webinar-unsubscribe"
    || !mongoose.isValidObjectId(decoded.attendeeId)
    || !mongoose.isValidObjectId(decoded.webinarId)
  ) {
    throw new Error("Invalid unsubscribe token.");
  }
  return decoded;
};

export const showWebinarUnsubscribe = async (req, res) => {
  let decoded;
  try {
    decoded = readUnsubscribeToken(String(req.query.token || ""));
  } catch {
    return res.status(400).send("This unsubscribe link is invalid or expired.");
  }
  const attendee = await WebinarAttendee.findOne({
    _id: decoded.attendeeId,
    webinarId: decoded.webinarId,
  }).select("_id fullName promotionalUnsubscribedAt");
  if (!attendee) return res.status(400).send("This unsubscribe link is invalid or expired.");
  if (attendee.promotionalUnsubscribedAt) {
    return res.type("html").send("<main><h1>You are unsubscribed</h1><p>You will not receive webinar promotional follow-ups.</p></main>");
  }
  return res.type("html").send(`
      <!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
      <title>Unsubscribe from webinar emails</title>
      <main style="font:16px Arial,sans-serif;max-width:560px;margin:12vh auto;padding:24px;color:#0f172a">
        <h1>Unsubscribe from webinar emails</h1>
        <p>Confirm that you no longer want promotional follow-up emails about this webinar.</p>
        <form method="post" action="/api/webinars/unsubscribe">
          <input type="hidden" name="token" value="${escapeHtml(req.query.token)}">
          <button style="padding:12px 18px;font-weight:bold" type="submit">Confirm unsubscribe</button>
        </form>
      </main></html>
    `);
};

export const unsubscribeWebinarAttendee = async (req, res) => {
  let decoded;
  try {
    decoded = readUnsubscribeToken(String(req.body?.token || ""));
  } catch {
    return res.status(400).send("This unsubscribe link is invalid or expired.");
  }
  const attendee = await WebinarAttendee.findOneAndUpdate(
    { _id: decoded.attendeeId, webinarId: decoded.webinarId, promotionalUnsubscribedAt: null },
    { $set: { promotionalUnsubscribedAt: new Date() } },
    { new: true }
  ).select("_id email");
  const existing = attendee || await WebinarAttendee.findOne({
    _id: decoded.attendeeId,
    webinarId: decoded.webinarId,
  }).select("_id email");
  if (!existing) return res.status(400).send("This unsubscribe link is invalid or expired.");
  await WebinarEmailSuppression.findOneAndUpdate(
    { email: existing.email },
    {
      $setOnInsert: {
        email: existing.email,
        unsubscribedAt: new Date(),
        source: "webinar_unsubscribe",
        attendeeId: existing._id,
      },
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  await stopPromotionalFollowUps({
    attendeeId: existing._id,
    email: existing.email,
    reason: "unsubscribed",
  });
  return res.type("html").send("<main><h1>You are unsubscribed</h1><p>You will not receive webinar promotional follow-ups.</p></main>");
};


