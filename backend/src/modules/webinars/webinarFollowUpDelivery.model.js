import mongoose from "mongoose";
import { FOLLOW_UP_SEGMENTS } from "./webinarFollowUp.utils.js";

const webinarFollowUpDeliverySchema = new mongoose.Schema(
  {
    webinarId: { type: mongoose.Schema.Types.ObjectId, ref: "Webinar", required: true },
    sequenceId: { type: mongoose.Schema.Types.ObjectId, ref: "WebinarFollowUpSequence", required: true },
    attendeeId: { type: mongoose.Schema.Types.ObjectId, ref: "WebinarAttendee", required: true },
    segment: { type: String, enum: FOLLOW_UP_SEGMENTS, required: true },
    purpose: { type: String, enum: ["promotional", "operational"], required: true },
    recipientEmail: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
    recipientName: { type: String, default: "", trim: true, maxlength: 160 },
    status: {
      type: String,
      enum: ["pending", "sending", "sent", "failed", "skipped"],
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

webinarFollowUpDeliverySchema.index({ sequenceId: 1, attendeeId: 1 }, { unique: true });
webinarFollowUpDeliverySchema.index({ status: 1, nextAttemptAt: 1 });
webinarFollowUpDeliverySchema.index({ webinarId: 1, status: 1, purpose: 1 });

export default mongoose.model("WebinarFollowUpDelivery", webinarFollowUpDeliverySchema);
