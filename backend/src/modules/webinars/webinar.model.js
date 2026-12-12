import mongoose from "mongoose";

const pinnedPromptSchema = new mongoose.Schema(
  {
    timestampSec: { type: Number, required: true, min: 0 },
    label: { type: String, required: true, enum: ["Host Note", "FAQ"], trim: true },
    message: { type: String, required: true, trim: true, maxlength: 1000 },
  },
  { _id: false }
);

const landingSectionSchema = new mongoose.Schema(
  {
    heading: { type: String, default: "", trim: true, maxlength: 120 },
    body: { type: String, default: "", trim: true, maxlength: 2000 },
    imageUrl: { type: String, default: "", trim: true, maxlength: 2048 },
    imageAlt: { type: String, default: "", trim: true, maxlength: 240 },
  },
  { _id: false }
);

const offerSchema = new mongoose.Schema(
  {
    offerId: { type: String, default: () => new mongoose.Types.ObjectId().toString(), trim: true },
    enabled: { type: Boolean, default: true },
    revealAtSec: { type: Number, required: true, min: 0 },
    headline: { type: String, default: "", trim: true, maxlength: 200 },
    description: { type: String, default: "", trim: true, maxlength: 1000 },
    buttonText: { type: String, default: "Get Instant Access", trim: true, maxlength: 80 },
    actionType: { type: String, enum: ["paystack", "external_link"], required: true },
    amountNgn: {
      type: Number,
      min: 1,
      validate: {
        validator(value) {
          return this.actionType !== "paystack" || (Number.isSafeInteger(value) && value > 0);
        },
        message: "A Paystack offer requires a positive whole-number NGN amount.",
      },
    },
    destinationUrl: { type: String, required: true, trim: true, maxlength: 2048 },
  },
  { _id: false }
);

const webinarSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 120 },
    presenterName: { type: String, default: "Mr. Marso", trim: true, maxlength: 120 },
    presenterRole: { type: String, default: "Founder, Marthington", trim: true, maxlength: 160 },
    sessionLabel: { type: String, default: "Scheduled Briefing", trim: true, maxlength: 80 },
    videoUrl: { type: String, required: true, trim: true, maxlength: 2048 },
    videoDurationSec: { type: Number, min: 0, default: null },
    coverImageUrl: { type: String, default: "", trim: true, maxlength: 2048 },
    coverImageAlt: { type: String, default: "", trim: true, maxlength: 240 },
    landingDescription: { type: String, default: "", trim: true, maxlength: 3000 },
    landingSections: { type: [landingSectionSchema], default: [] },
    countdownReminder: {
      type: String,
      default: "This is a recorded session. Please have a notebook and pen ready to capture key points for your own reference.",
      trim: true,
      maxlength: 1000,
    },
    supportWhatsapp: { type: String, default: "", trim: true, maxlength: 24 },
    startMode: { type: String, enum: ["just_in_time", "immediate"], default: "just_in_time" },
    jitDelaySeconds: { type: Number, default: 60, min: 0, max: 86400 },
    pinnedPrompts: { type: [pinnedPromptSchema], default: [] },
    offers: { type: [offerSchema], default: [] },
    offer: { type: offerSchema, required: false },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true, versionKey: false }
);

export default mongoose.model("Webinar", webinarSchema);
