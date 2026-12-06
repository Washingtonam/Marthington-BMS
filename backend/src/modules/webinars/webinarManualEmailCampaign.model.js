import mongoose from "mongoose";
import { FOLLOW_UP_SEGMENTS } from "./webinarFollowUp.utils.js";

const webinarManualEmailCampaignSchema = new mongoose.Schema(
  {
    webinarId: { type: mongoose.Schema.Types.ObjectId, ref: "Webinar", required: true },
    segment: { type: String, enum: FOLLOW_UP_SEGMENTS, required: true },
    subject: { type: String, required: true, trim: true, maxlength: 200 },
    messageTemplate: { type: String, required: true, trim: true, maxlength: 10000 },
    idempotencyKey: { type: String, required: true, trim: true, maxlength: 100 },
    requestHash: { type: String, required: true, trim: true, maxlength: 64 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    status: {
      type: String,
      enum: ["queued", "sent", "partial", "failed"],
      default: "queued",
    },
  },
  { timestamps: true, versionKey: false }
);

webinarManualEmailCampaignSchema.index({ idempotencyKey: 1 }, { unique: true });
webinarManualEmailCampaignSchema.index({ webinarId: 1, createdAt: -1 });

export default mongoose.model("WebinarManualEmailCampaign", webinarManualEmailCampaignSchema);
