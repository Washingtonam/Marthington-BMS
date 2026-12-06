import mongoose from "mongoose";
import { FOLLOW_UP_SEGMENTS } from "./webinarFollowUp.utils.js";

const webinarFollowUpStepSchema = new mongoose.Schema(
  {
    stepId: { type: String, required: true, trim: true, maxlength: 80 },
    delayMinutes: { type: Number, required: true, min: 0, max: 43200 },
    subject: { type: String, required: true, trim: true, maxlength: 200 },
    messageTemplate: { type: String, required: true, trim: true, maxlength: 10000 },
  },
  { _id: false }
);

const webinarFollowUpSequenceSchema = new mongoose.Schema(
  {
    webinarId: { type: mongoose.Schema.Types.ObjectId, ref: "Webinar", required: true },
    segment: { type: String, enum: FOLLOW_UP_SEGMENTS, required: true },
    enabled: { type: Boolean, default: false },
    purpose: { type: String, enum: ["promotional", "operational"], default: "promotional" },
    deliveryMode: { type: String, enum: ["automatic", "manual_review"], default: "automatic" },
    steps: { type: [webinarFollowUpStepSchema], default: [] },
    delayMinutes: { type: Number, min: 0, max: 43200, default: 60 },
    subject: { type: String, required: true, trim: true, maxlength: 200 },
    messageTemplate: { type: String, required: true, trim: true, maxlength: 10000 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true, versionKey: false }
);

webinarFollowUpSequenceSchema.index({ webinarId: 1, segment: 1 }, { unique: true });

export default mongoose.model("WebinarFollowUpSequence", webinarFollowUpSequenceSchema);
