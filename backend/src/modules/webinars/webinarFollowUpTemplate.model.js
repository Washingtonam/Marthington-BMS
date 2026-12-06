import mongoose from "mongoose";

const webinarFollowUpTemplateSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100, unique: true },
    purpose: { type: String, enum: ["promotional", "operational"], default: "promotional" },
    subject: { type: String, required: true, trim: true, maxlength: 200 },
    messageTemplate: { type: String, required: true, trim: true, maxlength: 10000 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true, versionKey: false }
);

export default mongoose.model("WebinarFollowUpTemplate", webinarFollowUpTemplateSchema);
