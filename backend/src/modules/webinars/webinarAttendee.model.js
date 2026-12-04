import mongoose from "mongoose";

const messageSchema = new mongoose.Schema(
  {
    timestampSec: { type: Number, required: true, min: 0 },
    text: { type: String, required: true, trim: true, maxlength: 1000 },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true }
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
    attendeeTokenHash: { type: String, required: true, select: false },
    lastSeenAt: { type: Date, default: Date.now, index: true },
    messages: { type: [messageSchema], default: [] },
  },
  { timestamps: true, versionKey: false }
);

webinarAttendeeSchema.index({ webinarId: 1, email: 1 }, { unique: true });

export default mongoose.model("WebinarAttendee", webinarAttendeeSchema);
