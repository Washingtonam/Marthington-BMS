import jwt from "jsonwebtoken";
import crypto from "node:crypto";
import mongoose from "mongoose";
import { sendWebinarFollowUpEmail } from "../../utils/emailService.js";
import Webinar from "./webinar.model.js";
import WebinarAttendee from "./webinarAttendee.model.js";
import WebinarFollowUpDelivery from "./webinarFollowUpDelivery.model.js";
import WebinarFollowUpSequence from "./webinarFollowUpSequence.model.js";
import WebinarFollowUpTemplate from "./webinarFollowUpTemplate.model.js";
import WebinarManualEmailCampaign from "./webinarManualEmailCampaign.model.js";
import WebinarEmailSuppression from "./webinarEmailSuppression.model.js";
import EmailPreference from "../admin/emailPreference.model.js";
import User from "../users/user.model.js";
import {
  FOLLOW_UP_SEGMENTS,
  FOLLOW_UP_SEGMENT_LABELS,
  getSequenceSteps,
  interpolateFollowUpTemplate,
  validateFollowUpConfig,
} from "./webinarFollowUp.utils.js";
import {
  hasBmsUserMarketingOptOut,
  isFollowUpEligible,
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
      { $group: { _id: { segment: "$segment", status: "$status" }, count: { $sum: 1 } } },
    ]),
  ]);
  const sequenceBySegment = new Map(sequences.map((sequence) => [sequence.segment, sequence]));
  const attendeesBySegment = new Map(segmentCounts.map((item) => [item._id, item.count]));
  const deliveriesBySequence = new Map();
  deliveryCounts.forEach((item) => {
    const key = String(item._id.segment);
    const group = deliveriesBySequence.get(key) || {
      sent: 0, failed: 0, skipped: 0, pending: 0, pending_review: 0, sending: 0,
    };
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
        deliveryMode: "automatic",
        delayMinutes: 60,
        subject: "",
        messageTemplate: "",
        steps: [],
      };
      return {
        segment,
        label: FOLLOW_UP_SEGMENT_LABELS[segment],
        attendeeCount: attendeesBySegment.get(segment) || 0,
        sequence: { ...sequence, steps: getSequenceSteps(sequence) },
        deliveries: deliveriesBySequence.get(segment) || {
          sent: 0, failed: 0, skipped: 0, pending: 0, pending_review: 0, sending: 0,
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
  if (previous && previous.deliveryMode !== sequence.deliveryMode) {
    await WebinarFollowUpDelivery.updateMany(
      {
        sequenceId: sequence._id,
        status: sequence.deliveryMode === "manual_review" ? "pending" : "pending_review",
      },
      {
        $set: {
          status: sequence.deliveryMode === "manual_review" ? "pending_review" : "pending",
          approvedAt: null,
          approvedBy: null,
        },
      }
    );
  }
  const activeStepIds = sequence.steps.map((step) => step.stepId);
  await WebinarFollowUpDelivery.updateMany(
    {
      sequenceId: sequence._id,
      stepId: { $nin: activeStepIds },
      status: { $in: ["pending", "pending_review", "failed"] },
    },
    { $set: { status: "skipped", lockedAt: null, skipReason: "step_removed" } }
  );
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
  const step = getSequenceSteps(sequence).find((item) => item.stepId === req.body?.stepId)
    || getSequenceSteps(sequence)[0];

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
    subject: `[TEST] ${interpolateFollowUpTemplate(step.subject, variables)}`.replace(/[\r\n]+/g, " ").slice(0, 200),
    bodyText: interpolateFollowUpTemplate(step.messageTemplate, variables),
    purpose: sequence.purpose,
    preview: true,
  });
  return res.json({ message: "Test email sent." });
};

export const listFollowUpContacts = async (req, res) => {
  const webinar = await validAdminWebinar(req.params.id, res);
  if (!webinar) return;
  const segment = req.params.segment;
  if (!FOLLOW_UP_SEGMENTS.includes(segment)) {
    return res.status(400).json({ message: "Choose a valid attendee segment." });
  }
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const pageSize = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));
  const requestedIds = String(req.query.attendeeIds || "")
    .split(",")
    .filter(Boolean);
  if (requestedIds.length > 50 || requestedIds.some((id) => !mongoose.isValidObjectId(id))) {
    return res.status(400).json({ message: "Invalid attendee selection." });
  }
  const selectionMatch = requestedIds.length
    ? { _id: { $in: requestedIds.map((id) => new mongoose.Types.ObjectId(id)) } }
    : null;
  const [results] = await WebinarAttendee.aggregate([
    { $match: { webinarId: webinar._id } },
    {
      $project: {
        fullName: 1,
        email: 1,
        whatsapp: 1,
        paymentStatus: 1,
        promotionalConsent: 1,
        promotionalConsentAt: 1,
        promotionalUnsubscribedAt: 1,
        sessionStartedAt: 1,
        sessionCompletedAt: 1,
        checkoutStartedAt: 1,
        paidAt: 1,
        createdAt: 1,
        currentSegment: attendeeSegmentExpression,
      },
    },
    { $match: { currentSegment: segment, ...(selectionMatch || {}) } },
    { $sort: { createdAt: -1, _id: -1 } },
    {
      $facet: {
        attendees: [{ $skip: (page - 1) * pageSize }, { $limit: pageSize }],
        total: [{ $count: "count" }],
      },
    },
  ]);
  const attendees = results?.attendees || [];
  const emails = attendees.map((attendee) => attendee.email);
  const [suppressed, users] = await Promise.all([
    WebinarEmailSuppression.find({ email: { $in: emails } }).select("email").lean(),
    User.find({ email: { $in: emails } }).select("_id email").lean(),
  ]);
  const userIds = users.map((user) => user._id);
  const optedOutUsers = await EmailPreference.find({
    user: { $in: userIds },
    marketingOptOut: true,
  }).select("user").lean();
  const suppressedEmails = new Set(suppressed.map((item) => item.email));
  const optedOutUserIds = new Set(optedOutUsers.map((item) => String(item.user)));
  const userIdByEmail = new Map(users.map((user) => [user.email, String(user._id)]));

  return res.json({
    attendees: attendees.map((attendee) => {
      let eligibilityReason = "";
      if (segment === "paid") eligibilityReason = "Paid attendees use operational follow-ups.";
      else if (!attendee.promotionalConsent || !attendee.promotionalConsentAt) eligibilityReason = "No promotional consent.";
      else if (attendee.promotionalUnsubscribedAt || suppressedEmails.has(attendee.email)) eligibilityReason = "Unsubscribed or suppressed.";
      else if (optedOutUserIds.has(userIdByEmail.get(attendee.email))) eligibilityReason = "BMS user opted out of marketing.";
      else if (!webinar.isActive) eligibilityReason = "Webinar is inactive.";
      return {
        ...attendee,
        currentSegment: segment,
        sendEligible: !eligibilityReason,
        eligibilityReason,
      };
    }),
    total: results?.total?.[0]?.count || 0,
    page,
    pageSize,
  });
};

export const listFollowUpReviewQueue = async (req, res) => {
  const webinar = await validAdminWebinar(req.params.id, res);
  if (!webinar) return;
  const segment = req.params.segment;
  if (!FOLLOW_UP_SEGMENTS.includes(segment)) {
    return res.status(400).json({ message: "Choose a valid attendee segment." });
  }
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));
  const now = new Date();
  const query = {
    webinarId: webinar._id,
    segment,
    source: "sequence",
    status: "pending_review",
    nextAttemptAt: { $lte: now },
  };
  const [deliveries, total] = await Promise.all([
    WebinarFollowUpDelivery.find(query)
      .sort({ nextAttemptAt: 1, createdAt: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    WebinarFollowUpDelivery.countDocuments(query),
  ]);
  const sequenceIds = [...new Set(deliveries.map((item) => String(item.sequenceId)))];
  const attendeeIds = [...new Set(deliveries.map((item) => String(item.attendeeId)))];
  const [sequences, attendees] = await Promise.all([
    WebinarFollowUpSequence.find({ _id: { $in: sequenceIds } }).lean(),
    WebinarAttendee.find({ _id: { $in: attendeeIds } })
      .select("fullName email promotionalConsent promotionalConsentAt promotionalUnsubscribedAt paymentStatus")
      .lean(),
  ]);
  const sequenceById = new Map(sequences.map((item) => [String(item._id), item]));
  const attendeeById = new Map(attendees.map((item) => [String(item._id), item]));

  return res.json({
    deliveries: deliveries.map((delivery) => {
      const sequence = sequenceById.get(String(delivery.sequenceId));
      const attendee = attendeeById.get(String(delivery.attendeeId));
      const step = sequence && getSequenceSteps(sequence).find((item) => item.stepId === delivery.stepId);
      return {
        _id: delivery._id,
        attendeeId: delivery.attendeeId,
        stepId: delivery.stepId || "legacy",
        recipientName: attendee?.fullName || delivery.recipientName,
        recipientEmail: attendee?.email || delivery.recipientEmail,
        subject: step?.subject || sequence?.subject || "",
        messageTemplate: step?.messageTemplate || sequence?.messageTemplate || "",
        nextAttemptAt: delivery.nextAttemptAt,
      };
    }),
    total,
    page,
    pageSize: limit,
  });
};

export const approveFollowUpDeliveries = async (req, res) => {
  const webinar = await validAdminWebinar(req.params.id, res);
  if (!webinar) return;
  const segment = req.params.segment;
  const deliveryIds = Array.isArray(req.body?.deliveryIds) ? [...new Set(req.body.deliveryIds)] : [];
  if (!FOLLOW_UP_SEGMENTS.includes(segment) || !deliveryIds.length || deliveryIds.length > 50) {
    return res.status(400).json({ message: "Select between 1 and 50 valid queued emails." });
  }
  if (deliveryIds.some((id) => !mongoose.isValidObjectId(id))) {
    return res.status(400).json({ message: "One or more delivery IDs are invalid." });
  }
  const selected = await WebinarFollowUpDelivery.find({
    _id: { $in: deliveryIds },
    webinarId: webinar._id,
    segment,
    source: "sequence",
    status: "pending_review",
    nextAttemptAt: { $lte: new Date() },
  }).limit(50).lean();
  let approved = 0;
  let skipped = 0;
  const reasons = [];
  for (const delivery of selected) {
    const [sequence, attendee] = await Promise.all([
      WebinarFollowUpSequence.findById(delivery.sequenceId).lean(),
      WebinarAttendee.findById(delivery.attendeeId).lean(),
    ]);
    const userOptedOut = attendee && delivery.purpose === "promotional"
      ? await hasBmsUserMarketingOptOut(attendee?.email, {
          WebinarEmailSuppression,
          User,
          EmailPreference,
        })
      : false;
    const eligibility = sequence && attendee
      ? isFollowUpEligible({ sequence, delivery, attendee, webinar, userOptedOut })
      : { eligible: false, reason: "record_missing" };
    const update = eligibility.eligible
      ? {
          status: "pending",
          approvedAt: new Date(),
          approvedBy: req.user.id,
          skipReason: "",
        }
      : {
          status: "skipped",
          lockedAt: null,
          skipReason: eligibility.reason,
        };
    const result = await WebinarFollowUpDelivery.updateOne(
      { _id: delivery._id, status: "pending_review", nextAttemptAt: { $lte: new Date() } },
      { $set: update }
    );
    if (!result.modifiedCount) continue;
    if (eligibility.eligible) approved += 1;
    else {
      skipped += 1;
      reasons.push({ deliveryId: String(delivery._id), reason: eligibility.reason });
    }
  }
  return res.json({ approved, skipped, reasons });
};

export const sendManualFollowUp = async (req, res) => {
  const webinar = await validAdminWebinar(req.params.id, res);
  if (!webinar) return;
  const segment = req.params.segment;
  const subject = typeof req.body?.subject === "string" ? req.body.subject.trim() : "";
  const messageTemplate = typeof req.body?.messageTemplate === "string"
    ? req.body.messageTemplate.trim()
    : "";
  const attendeeIds = Array.isArray(req.body?.attendeeIds) ? [...new Set(req.body.attendeeIds)] : [];
  const idempotencyKey = String(req.headers["x-idempotency-key"] || "").trim();
  if (!FOLLOW_UP_SEGMENTS.includes(segment) || segment === "paid") {
    return res.status(400).json({ message: "Manual promotional emails are available only for unpaid attendee segments." });
  }
  if (!subject || subject.length > 200 || !messageTemplate || messageTemplate.length > 10000) {
    return res.status(400).json({ message: "Enter a subject and message (up to 10,000 characters)." });
  }
  if (!attendeeIds.length || attendeeIds.length > 50 || attendeeIds.some((id) => !mongoose.isValidObjectId(id))) {
    return res.status(400).json({ message: "Select between 1 and 50 valid attendees." });
  }
  if (!/^[a-zA-Z0-9._:-]{16,100}$/.test(idempotencyKey)) {
    return res.status(400).json({ message: "A valid idempotency key is required for manual email dispatch." });
  }
  const requestHash = crypto.createHash("sha256").update(JSON.stringify({
    webinarId: String(webinar._id),
    segment,
    attendeeIds: attendeeIds.map(String).sort(),
    subject,
    messageTemplate,
  })).digest("hex");
  const existingCampaign = await WebinarManualEmailCampaign.findOne({ idempotencyKey }).lean();
  if (existingCampaign) {
    if (existingCampaign.requestHash !== requestHash) {
      return res.status(409).json({ message: "This dispatch key was already used for a different email request." });
    }
    const queued = await WebinarFollowUpDelivery.countDocuments({
      campaignId: existingCampaign._id,
      status: { $in: ["pending", "sending", "sent"] },
    });
    return res.status(202).json({ campaignId: existingCampaign._id, queued, duplicate: true, skipped: [] });
  }
  if (!webinar.isActive) return res.status(409).json({ message: "This webinar is inactive." });
  const attendees = await WebinarAttendee.find({
    _id: { $in: attendeeIds },
    webinarId: webinar._id,
  }).lean();
  const byId = new Map(attendees.map((attendee) => [String(attendee._id), attendee]));
  let campaign;
  try {
    campaign = await WebinarManualEmailCampaign.create({
      webinarId: webinar._id,
      segment,
      subject,
      messageTemplate,
      idempotencyKey,
      requestHash,
      createdBy: req.user.id,
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    const duplicate = await WebinarManualEmailCampaign.findOne({ idempotencyKey }).lean();
    if (!duplicate || duplicate.requestHash !== requestHash) {
      return res.status(409).json({ message: "This email dispatch conflicts with an existing request." });
    }
    const queued = await WebinarFollowUpDelivery.countDocuments({
      campaignId: duplicate._id,
      status: { $in: ["pending", "sending", "sent"] },
    });
    return res.status(202).json({ campaignId: duplicate._id, queued, duplicate: true, skipped: [] });
  }
  const skipped = [];
  let queued = 0;
  for (const attendeeId of attendeeIds) {
    const attendee = byId.get(String(attendeeId));
    const userOptedOut = attendee
      ? await hasBmsUserMarketingOptOut(attendee.email, { WebinarEmailSuppression, User, EmailPreference })
      : false;
    const delivery = {
      segment,
      purpose: "promotional",
    };
    const eligibility = attendee
      ? isFollowUpEligible({
          sequence: { enabled: true, segment, purpose: "promotional" },
          delivery,
          attendee,
          webinar,
          userOptedOut,
        })
      : { eligible: false, reason: "attendee_not_found" };
    if (!eligibility.eligible) {
      skipped.push({ attendeeId: String(attendeeId), reason: eligibility.reason });
      continue;
    }
    const result = await WebinarFollowUpDelivery.updateOne(
      { campaignId: campaign._id, attendeeId: attendee._id },
      {
        $setOnInsert: {
          webinarId: webinar._id,
          campaignId: campaign._id,
          source: "manual",
          attendeeId: attendee._id,
          segment,
          purpose: "promotional",
          recipientEmail: attendee.email,
          recipientName: attendee.fullName,
          status: "pending",
          attempts: 0,
          nextAttemptAt: new Date(),
        },
      },
      { upsert: true }
    );
    if (result.upsertedCount) queued += 1;
    else skipped.push({ attendeeId: String(attendeeId), reason: "duplicate_delivery" });
  }
  if (!queued) {
    await WebinarManualEmailCampaign.deleteOne({ _id: campaign._id });
    return res.status(409).json({ queued: 0, skipped, message: "No selected attendees are eligible for this promotional email." });
  }
  return res.status(202).json({ campaignId: campaign._id, queued, skipped });
};

const normalizeTemplate = (body = {}) => {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const subject = typeof body.subject === "string" ? body.subject.trim() : "";
  const messageTemplate = typeof body.messageTemplate === "string" ? body.messageTemplate.trim() : "";
  const purpose = body.purpose === "operational" ? "operational" : "promotional";
  if (!name || name.length > 100 || !subject || subject.length > 200 || !messageTemplate || messageTemplate.length > 10000) {
    return { error: "Enter a template name, subject, and message within the allowed lengths." };
  }
  return { value: { name, purpose, subject, messageTemplate } };
};

export const listFollowUpTemplates = async (_req, res) =>
  res.json({ templates: await WebinarFollowUpTemplate.find().sort({ updatedAt: -1 }).limit(100).lean() });

export const saveFollowUpTemplate = async (req, res) => {
  const validated = normalizeTemplate(req.body);
  if (validated.error) return res.status(400).json({ message: validated.error });
  try {
    const template = await WebinarFollowUpTemplate.findOneAndUpdate(
      req.params.templateId
        ? { _id: req.params.templateId }
        : { name: validated.value.name },
      {
        $set: { ...validated.value, updatedBy: req.user.id },
        $setOnInsert: { createdBy: req.user.id },
      },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    );
    return res.json({ template });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: "A template with that name already exists." });
    if (error.name === "CastError") return res.status(400).json({ message: "Invalid template ID." });
    throw error;
  }
};

export const deleteFollowUpTemplate = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.templateId)) {
    return res.status(400).json({ message: "Invalid template ID." });
  }
  const result = await WebinarFollowUpTemplate.deleteOne({ _id: req.params.templateId });
  if (!result.deletedCount) return res.status(404).json({ message: "Template not found." });
  return res.json({ deleted: true });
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


