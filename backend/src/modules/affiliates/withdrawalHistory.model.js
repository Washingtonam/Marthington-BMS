import mongoose from "mongoose";

const withdrawalHistorySchema = new mongoose.Schema(
  {
    partnerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },

    payoutRequestId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "PayoutRequest",
      default: null
    },

    amount: {
      type: Number,
      required: true,
      min: 0
    },

    status: {
      type: String,
      enum: ["Approved", "Paid", "Rejected"],
      default: "Approved"
    },

    note: {
      type: String,
      default: ""
    },
    transferReference: {
      type: String,
      default: "",
      trim: true,
      maxlength: 120
    },
    processedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null
    },

    date: {
      type: Date,
      default: Date.now
    }
  },
  {
    timestamps: true,
    collection: "withdrawalHistory"
  }
);

withdrawalHistorySchema.index(
  { payoutRequestId: 1 },
  { unique: true, sparse: true }
);

const WithdrawalHistory = mongoose.model("WithdrawalHistory", withdrawalHistorySchema);

export default WithdrawalHistory;
