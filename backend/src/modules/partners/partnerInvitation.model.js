import mongoose from "mongoose";

const partnerInvitationSchema = new mongoose.Schema({
  email: {
    type: String,
    required: true,
    lowercase: true,
    trim: true,
    index: true
  },
  name: {
    type: String,
    default: "",
    trim: true,
    maxlength: 120
  },
  tokenHash: {
    type: String,
    required: true,
    unique: true,
    select: false
  },
  status: {
    type: String,
    enum: ["pending", "accepted", "revoked", "expired"],
    default: "pending",
    index: true
  },
  invitedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true
  },
  acceptedUser: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    default: null
  },
  acceptedAt: {
    type: Date,
    default: null
  },
  revokedAt: {
    type: Date,
    default: null
  },
  expiresAt: {
    type: Date,
    required: true,
    index: true
  }
}, { timestamps: true });

partnerInvitationSchema.index({ email: 1, status: 1, expiresAt: 1 });

export default mongoose.model("PartnerInvitation", partnerInvitationSchema);
