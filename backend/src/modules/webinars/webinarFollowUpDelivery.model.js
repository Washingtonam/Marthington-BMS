import mongoose from "mongoose";
import { FOLLOW_UP_SEGMENTS } from "./webinarFollowUp.utils.js";

const webinarFollowUpDeliverySchema = new mongoose.Schema(
  {
    webinarId: { type: mongoose.Schema.Types.ObjectId, ref: "Webinar", required: true },
    sequenceId: { type: mongoose.Schema.Types.ObjectId, ref: "WebinarFollowUpSequence", default: null },
    campaignId: { type: mongoose.Schema.Types.ObjectId, ref: "WebinarManualEmailCampaign", default: null },
    source: { type: String, enum: ["sequence", "manual"], default: "sequence" },
    attendeeId: { type: mongoose.Schema.Types.ObjectId, ref: "WebinarAttendee", required: true },
    stepId: { type: String, default: "legacy", trim: true, maxlength: 80 },
    approvedAt: { type: Date, default: null },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    segment: { type: String, enum: FOLLOW_UP_SEGMENTS, required: true },
    purpose: { type: String, enum: ["promotional", "operational"], required: true },
    recipientEmail: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
    recipientName: { type: String, default: "", trim: true, maxlength: 160 },
    status: {
      type: String,
      enum: ["pending", "pending_review", "sending", "sent", "failed", "skipped"],
      default: "pending",
      required: true,
    },
    attempts: { type: Number, default: 0, min: 0 },
    nextAttemptAt: { type: Date, required: true },
    lockedAt: { type: Date, default: null },
    sentAt: { type: Date, default: null },
    errorMessage: { type: String, default: "", maxlength: 1000 },
    skipReason: { type: String, default: "", maxlength: 200 },
  },
  { timestamps: true, versionKey: false }
);

webinarFollowUpDeliverySchema.index(
  { sequenceId: 1, attendeeId: 1, stepId: 1 },
  {
    unique: true,
    partialFilterExpression: { source: "sequence" },
  }
);
webinarFollowUpDeliverySchema.index(
  { campaignId: 1, attendeeId: 1 },
  { unique: true, partialFilterExpression: { source: "manual" } }
);
webinarFollowUpDeliverySchema.index({ status: 1, nextAttemptAt: 1 });
webinarFollowUpDeliverySchema.index({ webinarId: 1, status: 1, purpose: 1 });

const WebinarFollowUpDelivery = mongoose.model("WebinarFollowUpDelivery", webinarFollowUpDeliverySchema);

export const ensureWebinarFollowUpIndexes = async () => {
  let indexes = [];
  try {
    indexes = await WebinarFollowUpDelivery.collection.indexes();
  } catch (error) {
    if (error.code !== 26 && error.codeName !== "NamespaceNotFound") throw error;
  }

  await WebinarFollowUpDelivery.updateMany(
    { $or: [{ source: { $exists: false } }, { stepId: { $exists: false } }] },
    { $set: { source: "sequence", stepId: "legacy" } }
  );

  const duplicates = await WebinarFollowUpDelivery.aggregate([
    { $match: { source: "sequence", sequenceId: { $type: "objectId" } } },
    { $group: { _id: { sequenceId: "$sequenceId", attendeeId: "$attendeeId", stepId: "$stepId" }, count: { $sum: 1 } } },
    { $match: { count: { $gt: 1 } } },
    { $limit: 1 },
  ]);
  if (duplicates.length) {
    throw new Error("Cannot migrate webinar follow-up delivery indexes: duplicate step delivery records exist.");
  }

  const legacyIndex = indexes.find(({ key }) => (
    Object.keys(key).length === 2 && key.sequenceId === 1 && key.attendeeId === 1
  ));
  if (legacyIndex) {
    await WebinarFollowUpDelivery.collection.dropIndex(legacyIndex.name);
  }

  let expectedIndex = indexes.find(({ key }) => (
    key.sequenceId === 1 && key.attendeeId === 1 && key.stepId === 1
  ));
  if (
    expectedIndex
    && (expectedIndex.unique !== true || expectedIndex.partialFilterExpression?.source !== "sequence")
  ) {
    await WebinarFollowUpDelivery.collection.dropIndex(expectedIndex.name);
    expectedIndex = null;
  }
  if (!expectedIndex) {
    await WebinarFollowUpDelivery.collection.createIndex(
      { sequenceId: 1, attendeeId: 1, stepId: 1 },
      {
        unique: true,
        partialFilterExpression: { source: "sequence" },
        name: "webinar_followup_sequence_attendee_step_unique",
      }
    );
  }

  let manualIndex = indexes.find(({ key }) => (
    key.campaignId === 1 && key.attendeeId === 1
  ));
  if (
    manualIndex
    && (manualIndex.unique !== true || manualIndex.partialFilterExpression?.source !== "manual")
  ) {
    await WebinarFollowUpDelivery.collection.dropIndex(manualIndex.name);
    manualIndex = null;
  }
  if (!manualIndex) {
    await WebinarFollowUpDelivery.collection.createIndex(
      { campaignId: 1, attendeeId: 1 },
      {
        unique: true,
        partialFilterExpression: { source: "manual" },
        name: "webinar_followup_manual_campaign_attendee_unique",
      }
    );
  }

};

export default WebinarFollowUpDelivery;
