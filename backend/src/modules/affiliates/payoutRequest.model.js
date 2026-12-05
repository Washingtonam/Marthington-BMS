import mongoose from "mongoose";

const payoutRequestSchema = new mongoose.Schema(
  {
    partnerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },

    affiliate: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      index: true
    },

    affiliateCode: {
      type: String,
      default: "",
      index: true
    },

    amountRequested: {
      type: Number,
      required: true,
      default: 0
    },
    requestKey: {
      type: String,
      default: undefined,
      trim: true,
      maxlength: 120
    },

    bankSnapshot: {
      bankName: { type: String, default: "" },
      accountNumber: { type: String, default: "" },
      accountName: { type: String, default: "" }
    },

    paymentDetails: {
      bankName: { type: String, default: "" },
      accountNumber: { type: String, default: "" },
      accountName: { type: String, default: "" }
    },

    status: {
      type: String,
      enum: ["pending", "processing", "approved", "paid", "rejected"],
      default: "pending"
    },

    adminNote: {
      type: String,
      default: ""
    },

    processedAt: {
      type: Date,
      default: null
    },
    paidAt: {
      type: Date,
      default: null
    },
    processedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null
    },
    transferReference: {
      type: String,
      default: "",
      trim: true,
      maxlength: 120
    },
    rejectionNote: {
      type: String,
      default: "",
      maxlength: 1000
    },
    reservationRecorded: {
      type: Boolean,
      default: false
    },
    reservedAt: {
      type: Date,
      default: null
    }
  },
  { timestamps: true }
);

payoutRequestSchema.index({ requestKey: 1 }, { unique: true, sparse: true });

const PayoutRequest = mongoose.model("PayoutRequest", payoutRequestSchema);

export default PayoutRequest;
