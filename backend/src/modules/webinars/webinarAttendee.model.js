import mongoose from "mongoose";

const messageSchema = new mongoose.Schema(
  {
    timestampSec: { type: Number, required: true, min: 0 },
    text: { type: String, required: true, trim: true, maxlength: 1000 },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const offerPaymentSchema = new mongoose.Schema(
  {
    offerId: { type: String, required: true, trim: true },
    checkoutReference: { type: String, required: true, trim: true, maxlength: 120 },
    paystackReference: { type: String, default: "", trim: true, maxlength: 120 },
    status: { type: String, enum: ["pending", "paid"], default: "pending" },
    paidAt: { type: Date, default: null },
  },
  { _id: false }
);

const webinarAttendeeSchema = new mongoose.Schema(
  {
    webinarId: { type: mongoose.Schema.Types.ObjectId, ref: "Webinar", required: true, index: true },
    fullName: { type: String, required: true, trim: true, maxlength: 160 },
    email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
    whatsapp: { type: String, required: true, trim: true, maxlength: 40 },
    paymentStatus: {
      type: String,
      enum: ["pending", "paid", "not_required"],
      default: "not_required",
    },
    paystackReference: { type: String, default: "", trim: true, maxlength: 120 },
    checkoutReference: { type: String, default: "", trim: true, maxlength: 120 },
    checkoutOfferId: { type: String, default: "", trim: true },
    paidAt: { type: Date, default: null },
    promotionalConsent: { type: Boolean, default: false },
    promotionalConsentAt: { type: Date, default: null },
    promotionalUnsubscribedAt: { type: Date, default: null },
    sessionStartedAt: { type: Date, default: null },
    sessionCompletedAt: { type: Date, default: null },
    lastProgressAt: { type: Date, default: null },
    lastProgressSec: { type: Number, default: 0, min: 0 },
    offerViewedAt: { type: Date, default: null },
    offerPayments: { type: [offerPaymentSchema], default: [] },
    checkoutStartedAt: { type: Date, default: null },
    lastPromotionalEmailAt: { type: Date, default: null },
    attendeeTokenHash: { type: String, required: true, select: false },
    lastSeenAt: { type: Date, default: Date.now, index: true },
    messages: { type: [messageSchema], default: [] },
  },
  { timestamps: true, versionKey: false }
);

webinarAttendeeSchema.index({ webinarId: 1, email: 1 }, { unique: true });
webinarAttendeeSchema.index({ webinarId: 1, paymentStatus: 1, sessionStartedAt: 1, sessionCompletedAt: 1 });
webinarAttendeeSchema.index({ webinarId: 1, checkoutStartedAt: 1, paidAt: 1 });
webinarAttendeeSchema.index({ email: 1, lastPromotionalEmailAt: 1 });
webinarAttendeeSchema.index({ promotionalConsent: 1, promotionalUnsubscribedAt: 1 });

export default mongoose.model("WebinarAttendee", webinarAttendeeSchema);
