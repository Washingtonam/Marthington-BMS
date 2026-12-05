import mongoose from "mongoose";

const partnerResourceSchema = new mongoose.Schema({
  kind: {
    type: String,
    enum: ["training_video", "flyer_template", "resource"],
    required: true,
    index: true
  },
  title: {
    type: String,
    required: true,
    trim: true,
    maxlength: 160
  },
  summary: {
    type: String,
    default: "",
    trim: true,
    maxlength: 1000
  },
  category: {
    type: String,
    default: "",
    trim: true,
    maxlength: 80
  },
  content: {
    type: String,
    default: "",
    maxlength: 12000
  },
  youtubeUrl: {
    type: String,
    default: "",
    maxlength: 500
  },
  youtubeVideoId: {
    type: String,
    default: ""
  },
  thumbnailUrl: {
    type: String,
    default: "",
    maxlength: 1000
  },
  flyer: {
    headline: { type: String, default: "", maxlength: 160 },
    body: { type: String, default: "", maxlength: 1000 },
    callToAction: { type: String, default: "Get started", maxlength: 80 },
    backgroundColor: { type: String, default: "#0f172a", match: /^#[0-9a-fA-F]{6}$/ },
    accentColor: { type: String, default: "#10b981", match: /^#[0-9a-fA-F]{6}$/ },
    backgroundImageUrl: { type: String, default: "", maxlength: 1000 }
  },
  status: {
    type: String,
    enum: ["draft", "published", "archived"],
    default: "draft",
    index: true
  },
  sortOrder: {
    type: Number,
    default: 0,
    min: 0,
    max: 100000
  },
  publishedAt: {
    type: Date,
    default: null
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true
  },
  updatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true
  }
}, { timestamps: true });

partnerResourceSchema.index({ status: 1, kind: 1, sortOrder: 1, updatedAt: -1 });

export default mongoose.model("PartnerResource", partnerResourceSchema);
