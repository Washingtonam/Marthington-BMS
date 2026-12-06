import crypto from "node:crypto";
import mongoose from "mongoose";
import Webinar from "./webinar.model.js";
import WebinarAttendee from "./webinarAttendee.model.js";
import {
  createAttendeeToken,
  hashAttendeeToken,
  isCloudinaryImageUrl,
  isCloudinaryVideoUrl,
  isValidHttpUrl,
  slugifyWebinar,
  toPublicWebinar,
} from "./webinar.utils.js";
import { initializePayment, verifyPayment } from "../payments/paystack.service.js";
import { stopPromotionalFollowUps } from "./webinarFollowUp.service.js";
import { FOLLOW_UP_SEGMENT_LABELS, getAttendeeSegment } from "./webinarFollowUp.utils.js";
import WebinarFollowUpDelivery from "./webinarFollowUpDelivery.model.js";
import WebinarFollowUpSequence from "./webinarFollowUpSequence.model.js";
import WebinarEmailSuppression from "./webinarEmailSuppression.model.js";

const publicWebinarFilter = { isActive: true };
const maxMessageLength = 1000;

const getActiveWebinar = async (slug) =>
  Webinar.findOne({ slug: slugifyWebinar(slug), ...publicWebinarFilter });

export const getAttendeeSession = async (webinarId, attendeeId, token) => {
  if (!mongoose.isValidObjectId(attendeeId) || typeof token !== "string" || token.length < 20) {
    return null;
  }
  const attendee = await WebinarAttendee.findOne({ _id: attendeeId, webinarId })
    .select("+attendeeTokenHash");
  if (!attendee) return null;
  const suppliedHash = Buffer.from(hashAttendeeToken(token), "hex");
  const storedHash = Buffer.from(attendee.attendeeTokenHash, "hex");
  if (suppliedHash.length !== storedHash.length || !crypto.timingSafeEqual(suppliedHash, storedHash)) {
    return null;
  }
  return attendee;
};

const safeSlug = (value, title) => {
  const slug = slugifyWebinar(value || title);
  if (!slug) {
    const error = new Error("Provide a title or a valid URL slug.");
    error.status = 400;
    throw error;
  }
  return slug;
};

const normalizePayload = (body = {}) => {
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const offer = body.offer && typeof body.offer === "object" ? body.offer : {};
  const pinnedPrompts = Array.isArray(body.pinnedPrompts)
    ? body.pinnedPrompts.map((prompt) => ({
        timestampSec: Number(prompt.timestampSec),
        label: String(prompt.label || "").trim(),
        message: String(prompt.message || "").trim(),
      }))
    : [];
  const actionType = offer.actionType;
  const amountNgn = offer.amountNgn === "" || offer.amountNgn == null ? undefined : Number(offer.amountNgn);
  const destinationUrl = String(offer.destinationUrl || "").trim();

  if (!title) {
    const error = new Error("A webinar title is required.");
    error.status = 400;
    throw error;
  }
  const videoUrl = String(body.videoUrl || "").trim();
  if (videoUrl && !isCloudinaryVideoUrl(videoUrl)) {
    const error = new Error("Webinar videos must use an HTTPS Cloudinary video URL.");
    error.status = 400;
    throw error;
  }
  const coverImageUrl = String(body.coverImageUrl || "").trim();
  if (coverImageUrl && !isCloudinaryImageUrl(coverImageUrl)) {
    const error = new Error("Webinar cover images must use an HTTPS Cloudinary image URL.");
    error.status = 400;
    throw error;
  }
  const supportWhatsapp = String(body.supportWhatsapp || "").trim();
  if (supportWhatsapp && !/^\+?[1-9]\d{7,14}$/.test(supportWhatsapp)) {
    const error = new Error("Enter a valid international WhatsApp number.");
    error.status = 400;
    throw error;
  }
  const coverImageAlt = String(body.coverImageAlt || "").trim().slice(0, 240);
  if (coverImageUrl && !coverImageAlt) {
    const error = new Error("Add a short description for the webinar cover image.");
    error.status = 400;
    throw error;
  }
  if (!["paystack", "external_link"].includes(actionType)) {
    const error = new Error("Choose Paystack Checkout or Direct External Link for the offer.");
    error.status = 400;
    throw error;
  }
  if (!isValidHttpUrl(destinationUrl)) {
    const error = new Error("Offer destination must be a valid HTTP or HTTPS URL.");
    error.status = 400;
    throw error;
  }
  if (actionType === "paystack" && (!Number.isSafeInteger(amountNgn) || amountNgn <= 0)) {
    const error = new Error("Paystack offers require a positive whole-number NGN amount.");
    error.status = 400;
    throw error;
  }

  return {
    title,
    slug: safeSlug(body.slug, title),
    presenterName: String(body.presenterName || "Mr. Marso").trim(),
    presenterRole: String(body.presenterRole || "Founder, Marthington").trim(),
    sessionLabel: String(body.sessionLabel || "Scheduled Briefing").trim(),
    videoUrl,
    coverImageUrl,
    coverImageAlt,
    supportWhatsapp,
    videoDurationSec: Number.isFinite(Number(body.videoDurationSec))
      ? Number(body.videoDurationSec)
      : undefined,
    startMode: body.startMode === "immediate" ? "immediate" : "just_in_time",
    jitDelaySeconds: body.jitDelaySeconds === "" || body.jitDelaySeconds == null
      ? 60
      : Number(body.jitDelaySeconds),
    pinnedPrompts,
    offer: {
      enabled: offer.enabled !== false,
      revealAtSec: Number(offer.revealAtSec),
      headline: String(offer.headline || "").trim(),
      description: String(offer.description || "").trim(),
      buttonText: String(offer.buttonText || "Get Instant Access").trim(),
      actionType,
      ...(actionType === "paystack" ? { amountNgn } : {}),
      destinationUrl,
    },
    isActive: body.isActive !== false,
  };
};

const sendModelError = (res, error) => {
  if (error?.code === 11000) {
    return res.status(409).json({ message: "That webinar URL slug is already in use." });
  }
  if (error?.name === "ValidationError" || error?.name === "CastError") {
    return res.status(400).json({ message: error.message });
  }
  throw error;
};

export const uploadVideo = (req, res) => {
  const result = req.file?.cloudinaryResult;
  if (!result?.secure_url) {
    return res.status(400).json({ message: "Choose an .mp4 or .webm video to upload." });
  }
  return res.json({
    videoUrl: result.secure_url,
    duration: Number(result.duration) || 0,
  });
};

export const uploadCoverImage = (req, res) => {
  const result = req.file?.cloudinaryResult;
  if (!result?.secure_url) {
    return res.status(400).json({ message: "Choose a JPG, PNG, or WebP cover image to upload." });
  }
  return res.json({ imageUrl: result.secure_url });
};

export const listWebinars = async (_req, res) => {
  const webinars = await Webinar.find().sort({ updatedAt: -1 }).lean();
  const summaries = await WebinarAttendee.aggregate([
    {
      $group: {
        _id: "$webinarId",
        attendeeCount: { $sum: 1 },
        paidConversions: {
          $sum: { $cond: [{ $eq: ["$paymentStatus", "paid"] }, 1, 0] },
        },
        submittedQuestions: {
          $sum: { $size: { $ifNull: ["$messages", []] } },
        },
      },
    },
  ]);
  const summaryByWebinarId = new Map(summaries.map((summary) => [String(summary._id), summary]));
  return res.json({
    webinars: webinars.map((webinar) => ({
      ...webinar,
      ...(summaryByWebinarId.get(String(webinar._id)) || {
        attendeeCount: 0,
        paidConversions: 0,
        submittedQuestions: 0,
      }),
    })),
  });
};

export const createWebinar = async (req, res) => {
  let payload;
  try {
    payload = normalizePayload(req.body);
    if (!payload.videoUrl) {
      return res.status(400).json({ message: "Upload a webinar video before saving." });
    }
    const webinar = await Webinar.create(payload);
    return res.status(201).json({ webinar });
  } catch (error) {
    return sendModelError(res, error);
  }
};

export const updateWebinar = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: "Invalid webinar ID." });
  }
  try {
    const payload = normalizePayload(req.body);
    if (!payload.videoUrl) {
      return res.status(400).json({ message: "Upload a webinar video before saving." });
    }
    const webinar = await Webinar.findByIdAndUpdate(
      req.params.id,
      { $set: payload },
      { new: true, runValidators: true }
    );
    if (!webinar) return res.status(404).json({ message: "Webinar not found." });
    return res.json({ webinar });
  } catch (error) {
    return sendModelError(res, error);
  }
};

export const deleteWebinar = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: "Invalid webinar ID." });
  }
  const webinar = await Webinar.findByIdAndDelete(req.params.id);
  if (!webinar) return res.status(404).json({ message: "Webinar not found." });
  await Promise.all([
    WebinarAttendee.deleteMany({ webinarId: webinar._id }),
    WebinarFollowUpSequence.deleteMany({ webinarId: webinar._id }),
    WebinarFollowUpDelivery.deleteMany({ webinarId: webinar._id }),
  ]);
  return res.json({ deleted: true });
};

export const listAttendees = async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ message: "Invalid webinar ID." });
  }
  const webinar = await Webinar.findById(req.params.id).select("_id");
  if (!webinar) return res.status(404).json({ message: "Webinar not found." });
  const attendees = await WebinarAttendee.find({ webinarId: webinar._id })
    .select("fullName email whatsapp paymentStatus paystackReference messages createdAt updatedAt promotionalConsent promotionalConsentAt promotionalUnsubscribedAt sessionStartedAt sessionCompletedAt checkoutStartedAt paidAt")
    .sort({ createdAt: -1 })
    .limit(1000)
    .lean();
  return res.json({
    attendees: attendees.map((attendee) => {
      const currentSegment = getAttendeeSegment(attendee);
      return {
        ...attendee,
        currentSegment,
        currentSegmentLabel: FOLLOW_UP_SEGMENT_LABELS[currentSegment],
      };
    }),
  });
};

export const getPublicWebinar = async (req, res) => {
  const webinar = await getActiveWebinar(req.params.slug);
  if (!webinar) return res.status(404).json({ message: "This webinar is not available." });
  return res.json({ webinar: toPublicWebinar(webinar) });
};

export const registerAttendee = async (req, res) => {
  const webinar = await getActiveWebinar(req.params.slug);
  if (!webinar) return res.status(404).json({ message: "This webinar is not available." });

  const fullName = typeof req.body?.fullName === "string" ? req.body.fullName.trim() : "";
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  const whatsapp = typeof req.body?.whatsapp === "string" ? req.body.whatsapp.trim() : "";
  const promotionalConsent = req.body?.promotionalConsent === true;
  if (!fullName || fullName.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || !whatsapp || whatsapp.length > 40) {
    return res.status(400).json({ message: "Enter a valid name, email address, and WhatsApp number." });
  }

  const attendeeToken = createAttendeeToken();
  const registeredAt = new Date();
  const paymentStatus = webinar.offer?.enabled && webinar.offer.actionType === "paystack"
    ? "pending"
    : "not_required";
  const attendee = await WebinarAttendee.findOneAndUpdate(
    { webinarId: webinar._id, email },
    {
      $set: {
        fullName,
        whatsapp,
        attendeeTokenHash: hashAttendeeToken(attendeeToken),
        lastSeenAt: registeredAt,
      },
      $setOnInsert: { webinarId: webinar._id, email, paymentStatus },
    },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
  ).select("_id createdAt");
  const suppression = await WebinarEmailSuppression.findOne({ email }).lean();
  if (suppression) {
    await WebinarAttendee.updateOne(
      { _id: attendee._id, promotionalUnsubscribedAt: null },
      { $set: { promotionalUnsubscribedAt: suppression.unsubscribedAt } }
    );
  } else if (promotionalConsent) {
    await WebinarAttendee.updateOne(
      { _id: attendee._id, promotionalUnsubscribedAt: null, promotionalConsent: false },
      { $set: { promotionalConsent: true, promotionalConsentAt: registeredAt } }
    );
  }

  return res.status(201).json({
    attendeeId: attendee._id,
    attendeeToken,
    registeredAt,
  });
};

export const recordAttendeeActivity = async (req, res) => {
  const webinar = await getActiveWebinar(req.params.slug);
  if (!webinar) return res.status(404).json({ message: "This webinar is not available." });
  const attendee = await getAttendeeSession(
    webinar._id,
    req.body?.attendeeId,
    req.headers["x-webinar-attendee-token"]
  );
  if (!attendee) return res.status(401).json({ message: "Register again to continue watching." });

  const event = req.body?.event;
  const playbackSec = Number(req.body?.playbackSec);
  const durationSec = Number(webinar.videoDurationSec);
  const maxPlaybackSec = Number.isFinite(durationSec) && durationSec > 0
    ? durationSec + 5
    : 24 * 60 * 60;
  if (
    !["session_started", "progress", "session_completed", "offer_viewed"].includes(event)
    || !Number.isFinite(playbackSec)
    || playbackSec < 0
    || playbackSec > maxPlaybackSec
  ) {
    return res.status(400).json({ message: "Invalid webinar activity." });
  }
  if (event === "session_completed" && Number.isFinite(durationSec) && durationSec > 0
    && playbackSec < Math.max(0, durationSec - Math.max(10, durationSec * 0.1))) {
    return res.status(400).json({ message: "The session must reach its end before completion is recorded." });
  }
  if (event === "offer_viewed" && (!webinar.offer?.enabled || playbackSec < webinar.offer.revealAtSec)) {
    return res.status(400).json({ message: "The offer is not available at this playback position." });
  }

  const now = new Date();
  const update = { $set: { lastSeenAt: now } };
  if (!attendee.sessionStartedAt && event !== "session_started") {
    update.$set.sessionStartedAt = now;
  } else if (event === "session_started" && !attendee.sessionStartedAt) {
    update.$set.sessionStartedAt = now;
  }
  if (event === "progress" || event === "session_completed") {
    update.$set.lastProgressAt = now;
    update.$max = { lastProgressSec: Math.floor(playbackSec) };
  }
  const reachedCompletion = Number.isFinite(durationSec) && durationSec > 0
    && playbackSec >= Math.max(0, durationSec - Math.max(10, durationSec * 0.1));
  if ((event === "session_completed" || (event === "progress" && reachedCompletion))
    && !attendee.sessionCompletedAt) {
    update.$set.sessionCompletedAt = now;
  }
  if ((event === "offer_viewed" || (event === "progress" && webinar.offer?.enabled
    && playbackSec >= webinar.offer.revealAtSec)) && !attendee.offerViewedAt) {
    update.$set.offerViewedAt = now;
  }
  await WebinarAttendee.updateOne({ _id: attendee._id }, update);
  return res.json({ recorded: true });
};

export const postMessage = async (req, res) => {
  const webinar = await getActiveWebinar(req.params.slug);
  if (!webinar) return res.status(404).json({ message: "This webinar is not available." });
  const attendee = await getAttendeeSession(
    webinar._id,
    req.body?.attendeeId,
    req.headers["x-webinar-attendee-token"]
  );
  if (!attendee) return res.status(401).json({ message: "Register again to send a question." });

  const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  const timestampSec = Number(req.body?.timestampSec);
  if (!text || text.length > maxMessageLength || !Number.isFinite(timestampSec) || timestampSec < 0) {
    return res.status(400).json({ message: "Enter a question of up to 1000 characters." });
  }
  await WebinarAttendee.updateOne(
    { _id: attendee._id },
    { $push: { messages: { $each: [{ text, timestampSec }], $slice: -100 } } }
  );
  return res.status(201).json({ message: { text, timestampSec, createdAt: new Date() } });
};

export const heartbeat = async (req, res) => {
  const webinar = await getActiveWebinar(req.params.slug);
  if (!webinar) return res.status(404).json({ message: "This webinar is not available." });
  const attendee = await getAttendeeSession(
    webinar._id,
    req.body?.attendeeId,
    req.headers["x-webinar-attendee-token"]
  );
  if (!attendee) return res.status(401).json({ message: "Register again to continue watching." });
  await WebinarAttendee.updateOne({ _id: attendee._id }, { $set: { lastSeenAt: new Date() } });
  return res.json({ activeViewerCount: await WebinarAttendee.countDocuments({
    webinarId: webinar._id,
    lastSeenAt: { $gte: new Date(Date.now() - 45000) },
  }) });
};

export const getPublicPresence = async (req, res) => {
  const webinar = await getActiveWebinar(req.params.slug);
  if (!webinar) return res.status(404).json({ message: "This webinar is not available." });
  const activeViewerCount = await WebinarAttendee.countDocuments({
    webinarId: webinar._id,
    lastSeenAt: { $gte: new Date(Date.now() - 45000) },
  });
  return res.json({ activeViewerCount });
};

export const initializeWebinarPayment = async (req, res) => {
  const webinar = await getActiveWebinar(req.params.slug);
  if (!webinar) return res.status(404).json({ message: "This webinar is not available." });
  if (!webinar.offer?.enabled || webinar.offer.actionType !== "paystack") {
    return res.status(400).json({ message: "This webinar does not have a Paystack offer." });
  }
  const attendee = await getAttendeeSession(
    webinar._id,
    req.body?.attendeeId,
    req.headers["x-webinar-attendee-token"]
  );
  if (!attendee) return res.status(401).json({ message: "Register again to purchase access." });
  if (attendee.paymentStatus === "paid") {
    return res.status(409).json({ message: "This attendee already has paid access." });
  }

  try {
    const frontendUrl = (process.env.FRONTEND_URL || "https://bms.marthington.com.ng").replace(/\/+$/, "");
    const callbackUrl = `${frontendUrl}/#/live/${encodeURIComponent(webinar.slug)}?attendeeId=${encodeURIComponent(attendee._id.toString())}`;
    const payment = await initializePayment({
      email: attendee.email,
      amount: webinar.offer.amountNgn * 100,
      currency: "NGN",
      callback_url: callbackUrl,
      metadata: {
        type: "webinar_offer",
        webinarId: webinar._id.toString(),
        attendeeId: attendee._id.toString(),
      },
    });
    const updated = await WebinarAttendee.updateOne(
      { _id: attendee._id, paymentStatus: { $ne: "paid" } },
      {
        $set: {
          checkoutReference: payment.reference,
          checkoutStartedAt: attendee.checkoutStartedAt || new Date(),
          paymentStatus: "pending",
        },
      }
    );
    if (!updated.matchedCount) {
      return res.status(409).json({ message: "This attendee already has paid access." });
    }
    return res.json({
      authorizationUrl: payment.authorization_url,
      reference: payment.reference,
    });
  } catch (error) {
    error.status = 502;
    throw error;
  }
};

export const processWebinarPayment = async (paymentData) => {
  const metadata = paymentData?.metadata || {};
  if (metadata.type !== "webinar_offer") return null;
  if (
    !mongoose.isValidObjectId(metadata.webinarId)
    || !mongoose.isValidObjectId(metadata.attendeeId)
    || paymentData.status !== "success"
    || !paymentData.reference
  ) {
    throw new Error("Successful webinar payment has invalid metadata.");
  }

  const webinar = await Webinar.findById(metadata.webinarId).select("offer");
  const attendee = await WebinarAttendee.findOne({
    _id: metadata.attendeeId,
    webinarId: metadata.webinarId,
  });
  if (!webinar || !attendee || webinar.offer?.actionType !== "paystack") {
    throw new Error("Webinar payment could not be matched to an attendee.");
  }
  if (
    String(paymentData.currency).toUpperCase() !== "NGN"
    || Number(paymentData.amount) !== webinar.offer.amountNgn * 100
  ) {
    throw new Error("Webinar payment amount or currency does not match the offer.");
  }
  if (attendee.paymentStatus === "paid") {
    if (attendee.paystackReference === paymentData.reference) {
      await stopPromotionalFollowUps({
        attendeeId: attendee._id,
        email: attendee.email,
        reason: "paid",
      });
      return attendee;
    }
    throw new Error("A different payment reference has already unlocked this attendee.");
  }

  const updated = await WebinarAttendee.findOneAndUpdate(
    { _id: attendee._id, paymentStatus: { $ne: "paid" } },
    { $set: { paymentStatus: "paid", paystackReference: paymentData.reference, paidAt: new Date() } },
    { new: true }
  );
  if (updated) {
    await stopPromotionalFollowUps({
      attendeeId: updated._id,
      email: updated.email,
      reason: "paid",
    });
    return updated;
  }
  const latest = await WebinarAttendee.findById(attendee._id);
  if (latest?.paystackReference === paymentData.reference && latest.paymentStatus === "paid") return latest;
  throw new Error("Webinar payment was already reconciled with another reference.");
};

export const resolveWebinarPaymentReturn = async ({
  webinar,
  attendee,
  reference,
  verify = verifyPayment,
}) => {
  if (attendee.paymentStatus === "paid") {
    return {
      status: "paid",
      unlocked: true,
      destinationUrl: webinar.offer.destinationUrl,
    };
  }

  if (!reference || reference !== attendee.checkoutReference) {
    return { status: "processing", unlocked: false };
  }

  const transaction = await verify(reference);
  const metadata = transaction?.metadata || {};
  if (
    transaction?.reference !== reference
    || metadata.type !== "webinar_offer"
    || String(metadata.webinarId) !== String(webinar._id)
    || String(metadata.attendeeId) !== String(attendee._id)
  ) {
    const error = new Error("Paystack returned a transaction that does not match this webinar checkout.");
    error.status = 502;
    throw error;
  }

  if (
    transaction.status === "success"
    && (
      String(transaction.currency).toUpperCase() !== "NGN"
      || Number(transaction.amount) !== webinar.offer.amountNgn * 100
    )
  ) {
    const error = new Error("The confirmed Paystack transaction does not match this webinar offer.");
    error.status = 502;
    throw error;
  }

  if (["failed", "abandoned"].includes(transaction.status)) {
    return { status: "failed", unlocked: false };
  }

  return { status: "processing", unlocked: false };
};

export const verifyAccess = async (req, res) => {
  const webinar = await getActiveWebinar(req.params.slug);
  if (!webinar) return res.status(404).json({ message: "This webinar is not available." });
  const attendee = await getAttendeeSession(
    webinar._id,
    req.params.attendeeId,
    req.headers["x-webinar-attendee-token"]
  );
  if (!attendee) return res.status(401).json({ message: "Register again to verify access." });
  if (!webinar.offer?.enabled || webinar.offer.actionType !== "paystack") {
    return res.status(400).json({ message: "This webinar does not have a Paystack offer." });
  }
  try {
    const result = await resolveWebinarPaymentReturn({
      webinar,
      attendee,
      reference: String(req.query.reference || "").trim(),
    });
    return res.json(result);
  } catch (error) {
    error.status = error.status || 502;
    throw error;
  }
};
