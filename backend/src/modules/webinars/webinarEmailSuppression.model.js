import mongoose from "mongoose";

const webinarEmailSuppressionSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    unsubscribedAt: { type: Date, required: true, default: Date.now },
    source: { type: String, enum: ["webinar_unsubscribe"], default: "webinar_unsubscribe" },
    attendeeId: { type: mongoose.Schema.Types.ObjectId, ref: "WebinarAttendee", default: null },
  },
  { timestamps: true, versionKey: false }
);

export default mongoose.model("WebinarEmailSuppression", webinarEmailSuppressionSchema);
