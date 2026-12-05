import jwt from "jsonwebtoken";
import EmailPreference from "../admin/emailPreference.model.js";
import User from "../users/user.model.js";
import Webinar from "./webinar.model.js";
import WebinarAttendee from "./webinarAttendee.model.js";
import WebinarFollowUpDelivery from "./webinarFollowUpDelivery.model.js";
import WebinarFollowUpSequence from "./webinarFollowUpSequence.model.js";
import WebinarEmailSuppression from "./webinarEmailSuppression.model.js";
import { sendWebinarFollowUpEmail } from "../../utils/emailService.js";
import {
  FOLLOW_UP_SEGMENTS,
  getAttendeeSegment,
  getSegmentEnteredAt,
  interpolateFollowUpTemplate,
} from "./webinarFollowUp.utils.js";

const BATCH_SIZE = 100;
const MAX_SEQUENCES_PER_BATCH = 50;
const MAX_ATTEMPTS = 3;
const RETRY_BASE_MINUTES = 5;
const SEND_LEASE_MS = 10 * 60 * 1000;
const PROMOTIONAL_FREQUENCY_CAP_MS = 24 * 60 * 60 * 1000;

const segmentTimestampField = {
  registered_not_started: "createdAt",
  started_not_completed: "sessionStartedAt",
  completed_unpaid: "sessionCompletedAt",
  checkout_started_unpaid: "checkoutStartedAt",
  paid: "paidAt",
};

const formatError = (error) => String(error?.message || "Email delivery failed").slice(0, 1000);

export const isFollowUpEligible = ({ sequence, delivery, attendee, webinar, userOptedOut = false }) => {
  if (!sequence?.enabled) return { eligible: false, reason: "sequence_disabled" };
  if (!webinar?.isActive) return { eligible: false, reason: "webinar_inactive" };
  if (sequence.purpose !== delivery.purpose) return { eligible: false, reason: "sequence_changed" };
  if (getAttendeeSegment(attendee) !== delivery.segment || sequence.segment !== delivery.segment) {
    return { eligible: false, reason: "segment_changed" };
  }
  if (delivery.purpose === "promotional") {
    if (!attendee.promotionalConsent || !attendee.promotionalConsentAt) {
      return { eligible: false, reason: "no_consent" };
    }
    if (attendee.promotionalUnsubscribedAt) return { eligible: false, reason: "unsubscribed" };
    if (attendee.paymentStatus === "paid") return { eligible: false, reason: "paid" };
    if (userOptedOut) return { eligible: false, reason: "user_opted_out" };
  } else if (attendee.paymentStatus !== "paid") {
    return { eligible: false, reason: "not_paid" };
  }
  return { eligible: true, reason: "" };
};

export const stopPromotionalFollowUps = async ({ attendeeId, email, reason }) => {
  const query = {
    purpose: "promotional",
    status: { $in: ["pending", "sending", "failed"] },
  };
  if (attendeeId) query.attendeeId = attendeeId;
  if (email) query.recipientEmail = String(email).trim().toLowerCase();
  await WebinarFollowUpDelivery.updateMany(query, {
    $set: { status: "skipped", lockedAt: null, skipReason: reason },
  });
};

export const stopFollowUpSequence = async (sequenceId, reason = "sequence_disabled") => {
  await WebinarFollowUpDelivery.updateMany(
    { sequenceId, status: { $in: ["pending", "sending", "failed"] } },
    { $set: { status: "skipped", lockedAt: null, skipReason: reason } }
  );
};

export const stopPromotionalFollowUpsByEmail = (email) =>
  stopPromotionalFollowUps({ email, reason: "user_opted_out" });

const hasBmsUserMarketingOptOut = async (email, models) => {
  if (await models.WebinarEmailSuppression.exists({ email })) return true;
  const user = await models.User.findOne({ email }).select("_id").lean();
  if (!user) return false;
  return Boolean(await models.EmailPreference.exists({ user: user._id, marketingOptOut: true }));
};

const unsubscribeUrlFor = (attendee, env = process.env) => {
  const token = jwt.sign(
    {
      attendeeId: attendee._id.toString(),
      webinarId: attendee.webinarId.toString(),
      purpose: "webinar-unsubscribe",
    },
    env.JWT_SECRET,
    { expiresIn: "10y" }
  );
  const apiUrl = String(env.PUBLIC_API_URL || env.BACKEND_URL || "http://localhost:5000").replace(/\/+$/, "");
  return `${apiUrl}/api/webinars/unsubscribe?token=${encodeURIComponent(token)}`;
};

const getRecentPromotionalSend = async (email, models, now) => models.WebinarFollowUpDelivery
  .findOne({
    recipientEmail: email,
    purpose: "promotional",
    status: "sent",
    sentAt: { $gt: new Date(now.getTime() - PROMOTIONAL_FREQUENCY_CAP_MS) },
  })
  .sort({ sentAt: -1 })
  .select("sentAt")
  .lean();

export const deliverFollowUpDelivery = async (deliveryId, {
  now = new Date(),
  sendEmail = sendWebinarFollowUpEmail,
  isUserOptedOut = hasBmsUserMarketingOptOut,
  getRecentSend = getRecentPromotionalSend,
  models = {
    Webinar,
    WebinarAttendee,
    WebinarFollowUpDelivery,
    WebinarFollowUpSequence,
    WebinarEmailSuppression,
    User,
    EmailPreference,
  },
  env = process.env,
} = {}) => {
  const deliveryModel = models.WebinarFollowUpDelivery;
  const delivery = await deliveryModel.findOneAndUpdate(
    { _id: deliveryId, status: "pending", nextAttemptAt: { $lte: now } },
    { $set: { status: "sending", lockedAt: now, skipReason: "" }, $inc: { attempts: 1 } },
    { new: true }
  );
  if (!delivery) return { status: "not_claimed" };

  const [sequence, attendee, webinar] = await Promise.all([
    models.WebinarFollowUpSequence.findById(delivery.sequenceId),
    models.WebinarAttendee.findById(delivery.attendeeId),
    models.Webinar.findById(delivery.webinarId),
  ]);
  if (!sequence || !attendee || !webinar) {
    await deliveryModel.updateOne(
      { _id: delivery._id, status: "sending" },
      { $set: { status: "skipped", lockedAt: null, skipReason: "record_missing" } }
    );
    return { status: "skipped", reason: "record_missing" };
  }

  const userOptedOut = delivery.purpose === "promotional"
    ? await isUserOptedOut(attendee.email, models)
    : false;
  const eligibility = isFollowUpEligible({
    sequence,
    delivery,
    attendee,
    webinar,
    userOptedOut,
  });
  if (!eligibility.eligible) {
    await deliveryModel.updateOne(
      { _id: delivery._id, status: "sending" },
      {
        $set: {
          status: "skipped",
          lockedAt: null,
          skipReason: eligibility.reason,
        },
      }
    );
    return { status: "skipped", reason: eligibility.reason };
  }

  if (delivery.purpose === "promotional") {
    const recent = await getRecentSend(attendee.email, models, now);
    if (recent?.sentAt) {
      const nextAttemptAt = new Date(new Date(recent.sentAt).getTime() + PROMOTIONAL_FREQUENCY_CAP_MS);
      await deliveryModel.updateOne(
        { _id: delivery._id, status: "sending" },
        {
          $set: { status: "pending", lockedAt: null, nextAttemptAt },
          $inc: { attempts: -1 },
        }
      );
      return { status: "deferred", nextAttemptAt };
    }
  }

  const frontendUrl = String(env.FRONTEND_URL || "https://bms.marthington.com.ng").replace(/\/+$/, "");
  const shareLink = `${frontendUrl}/#/live/${encodeURIComponent(webinar.slug)}`;
  const variables = {
    attendeeName: attendee.fullName || "there",
    webinarTitle: webinar.title,
    presenterName: webinar.presenterName || "Marthington",
    shareLink,
    resumeLink: shareLink,
  };
  const subject = interpolateFollowUpTemplate(sequence.subject, variables).replace(/[\r\n]+/g, " ").slice(0, 200);
  const bodyText = interpolateFollowUpTemplate(sequence.messageTemplate, variables);

  try {
    await sendEmail({
      recipientEmail: attendee.email,
      recipientName: attendee.fullName,
      subject,
      bodyText,
      purpose: delivery.purpose,
      unsubscribeUrl: delivery.purpose === "promotional" ? unsubscribeUrlFor(attendee, env) : "",
    });
  } catch (error) {
    const attempts = Number(delivery.attempts) || 1;
    const terminal = attempts >= MAX_ATTEMPTS;
    const retryMinutes = RETRY_BASE_MINUTES * (2 ** Math.max(0, attempts - 1));
    await deliveryModel.updateOne(
      { _id: delivery._id, status: "sending" },
      {
        $set: {
          status: terminal ? "failed" : "pending",
          lockedAt: null,
          errorMessage: formatError(error),
          nextAttemptAt: terminal ? delivery.nextAttemptAt : new Date(now.getTime() + retryMinutes * 60 * 1000),
        },
      }
    );
    return { status: terminal ? "failed" : "retrying", error: formatError(error) };
  }

  await deliveryModel.updateOne(
    { _id: delivery._id, status: "sending" },
    { $set: { status: "sent", sentAt: now, lockedAt: null, errorMessage: "" } }
  );
  if (delivery.purpose === "promotional") {
    await models.WebinarAttendee.updateOne(
      { _id: attendee._id },
      { $set: { lastPromotionalEmailAt: now } }
    );
  }
  return { status: "sent" };
};

const createScheduledDelivery = async (sequence, attendee, enteredAt, now) => {
  const dueAt = new Date(new Date(enteredAt).getTime() + sequence.delayMinutes * 60 * 1000);
  try {
    const result = await WebinarFollowUpDelivery.updateOne(
      { sequenceId: sequence._id, attendeeId: attendee._id },
      {
        $setOnInsert: {
          webinarId: sequence.webinarId,
          sequenceId: sequence._id,
          attendeeId: attendee._id,
          segment: sequence.segment,
          purpose: sequence.purpose,
          recipientEmail: attendee.email,
          recipientName: attendee.fullName,
          status: "pending",
          attempts: 0,
          nextAttemptAt: dueAt > now ? dueAt : now,
        },
      },
      { upsert: true }
    );
    return Boolean(result.upsertedCount);
  } catch (error) {
    if (error?.code !== 11000) throw error;
    return false;
  }
};

export const scheduleFollowUpDeliveries = async (sequence, now = new Date()) => {
  if (!sequence.enabled || !FOLLOW_UP_SEGMENTS.includes(sequence.segment)) return 0;
  const timestampField = segmentTimestampField[sequence.segment];
  const attendees = await WebinarAttendee.find({
    webinarId: sequence.webinarId,
    [timestampField]: { $ne: null },
    ...(sequence.purpose === "promotional"
      ? { promotionalConsent: true, promotionalUnsubscribedAt: null }
      : {}),
  })
    .sort({ [timestampField]: 1 })
    .limit(BATCH_SIZE)
    .lean();
  let scheduled = 0;
  for (const attendee of attendees) {
    if (getAttendeeSegment(attendee) !== sequence.segment) continue;
    const enteredAt = getSegmentEnteredAt(attendee, sequence.segment);
    if (!enteredAt) continue;
    if (await createScheduledDelivery(sequence, attendee, enteredAt, now)) scheduled += 1;
  }
  return scheduled;
};

export const runWebinarFollowUpBatch = async (now = new Date()) => {
  const staleBefore = new Date(now.getTime() - SEND_LEASE_MS);
  await WebinarFollowUpDelivery.updateMany(
    { status: "sending", attempts: { $lt: MAX_ATTEMPTS }, lockedAt: { $lte: staleBefore } },
    { $set: { status: "pending", lockedAt: null, nextAttemptAt: now } }
  );
  await WebinarFollowUpDelivery.updateMany(
    { status: "sending", attempts: { $gte: MAX_ATTEMPTS }, lockedAt: { $lte: staleBefore } },
    { $set: { status: "failed", lockedAt: null, errorMessage: "Delivery worker lease expired after the retry limit." } }
  );
  const sequences = await WebinarFollowUpSequence.find({ enabled: true })
    .sort({ updatedAt: 1 })
    .limit(MAX_SEQUENCES_PER_BATCH)
    .lean();
  let scheduled = 0;
  for (const sequence of sequences) {
    scheduled += await scheduleFollowUpDeliveries(sequence, now);
  }

  const due = await WebinarFollowUpDelivery.find({
    status: "pending",
    nextAttemptAt: { $lte: now },
  })
    .sort({ nextAttemptAt: 1 })
    .limit(BATCH_SIZE)
    .select("_id")
    .lean();
  let delivered = 0;
  for (const item of due) {
    const result = await deliverFollowUpDelivery(item._id, { now });
    if (result.status === "sent") delivered += 1;
  }
  return { scheduled, attempted: due.length, delivered };
};
