import mongoose from "mongoose";

const socialProofSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true }
  },
  { _id: false }
);

const remoteJobConfigSchema = new mongoose.Schema(
  {
    _id: { type: String, default: "remote_jobs" },
    channelTitle: { type: String, default: "Marthington Remote Jobs" },
    subheadline: {
      type: String,
      default: "Get daily verified remote job openings delivered straight to your phone—one-time access, zero recurring fees."
    },
    accessFeeNgn: { type: Number, default: 2500, min: 0 },
    anchorPriceNgn: { type: Number, default: 10000, min: 0 },
    isActive: { type: Boolean, default: true },
    telegramInviteLink: { type: String, default: "" },
    telegramBackupHandle: { type: String, default: "" },
    linkRevealLimit: { type: Number, default: 5, min: 0 },
    sendEmailReceipt: { type: Boolean, default: true },
    totalSlots: { type: Number, default: 50, min: 0 },
    remainingSlots: { type: Number, default: 15, min: 0 },
    autoDecrementSlots: { type: Boolean, default: true },
    countdownMode: {
      type: String,
      enum: ["none", "evergreen", "deadline"],
      default: "evergreen"
    },
    countdownMinutes: { type: Number, default: 15, min: 0 },
    countdownDeadline: { type: Date, default: undefined },
    showSocialProof: { type: Boolean, default: true },
    socialProofPool: {
      type: [socialProofSchema],
      default: () => [
        { name: "Chinedu", city: "Lagos" },
        { name: "Amaka", city: "Abuja" },
        { name: "Tunde", city: "Port Harcourt" },
        { name: "Osas", city: "Benin City" }
      ]
    },
    whatsappNumber: { type: String, default: "2348179736442" },
    whatsappMessage: {
      type: String,
      default: "Hello Marthinsen Remote Jobs! I'd like to confirm a slot for the ₦2,500 one-time remote jobs access."
    },
    showWhatsappButton: { type: Boolean, default: true },
    metaPixelId: { type: String, default: "" },
    tiktokPixelId: { type: String, default: "" }
  },
  { timestamps: true, versionKey: false }
);

remoteJobConfigSchema.statics.getSingleton = function () {
  return this.findOneAndUpdate(
    { _id: "remote_jobs" },
    { $setOnInsert: { _id: "remote_jobs" } },
    { new: true, upsert: true, setDefaultsOnInsert: true, runValidators: true }
  );
};

const remoteJobAccessSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    whatsappPhone: { type: String, required: true, trim: true },
    city: { type: String, default: "", trim: true },
    amountNgn: { type: Number, required: true, min: 0 },
    paymentReference: { type: String, required: true, unique: true, trim: true },
    status: {
      type: String,
      enum: ["PENDING", "PAID", "FAILED"],
      default: "PENDING"
    },
    paidAt: { type: Date, default: null },
    revealCount: { type: Number, default: 0, min: 0 },
    lastRevealedAt: { type: Date, default: null },
    receiptEmailStatus: {
      type: String,
      enum: ["NOT_REQUIRED", "PENDING", "SENDING", "FAILED", "SENT"],
      default: "NOT_REQUIRED"
    },
    receiptEmailAttemptedAt: { type: Date, default: null },
    receiptEmailSentAt: { type: Date, default: null }
  },
  { timestamps: true }
);

export const RemoteJobConfig = mongoose.model("RemoteJobConfig", remoteJobConfigSchema);
export const RemoteJobAccess = mongoose.model("RemoteJobAccess", remoteJobAccessSchema);

