import mongoose from "mongoose";
import User from "../users/user.model.js";
import PayoutRequest from "./payoutRequest.model.js";
import WithdrawalHistory from "./withdrawalHistory.model.js";
import { isActivePartner } from "../partners/partner.utils.js";
import { reserveUnaccountedPayouts } from "./payout.utils.js";

const createPayoutRequest = async (req, res) => {
  const affiliateId = req.user?._id;
  const amountNum = Number(req.body?.amount);
  const requestKey = String(req.body?.requestKey || "").trim();

  if (!affiliateId) return res.status(401).json({ message: "Unauthorized" });
  if (!Number.isFinite(amountNum) || amountNum <= 0) {
    return res.status(400).json({ message: "Enter a valid payout amount." });
  }
  if (requestKey.length > 120) {
    return res.status(400).json({ message: "Payout request key is too long." });
  }

  if (requestKey) {
    const existing = await PayoutRequest.findOne({ partnerId: affiliateId, requestKey }).lean();
    if (existing) return res.status(200).json({ message: "Payout request already received.", payout: existing });
  }

  const session = await mongoose.startSession();
  let payout = null;
  let failure = null;
  try {
    await session.withTransaction(async () => {
      const affiliate = await User.findById(affiliateId).session(session);
      if (!affiliate) {
        failure = { status: 404, message: "Partner account not found." };
        return;
      }
      if (!isActivePartner(affiliate)) {
        failure = { status: 403, message: "Active partner access is required." };
        return;
      }

      const bankName = affiliate.bankName || affiliate.paymentDetails?.bankName || "";
      const accountNumber = affiliate.accountNumber || affiliate.paymentDetails?.accountNumber || "";
      const accountName = affiliate.accountName || affiliate.paymentDetails?.accountName || "";
      if (!bankName || !accountNumber || !accountName) {
        failure = { status: 400, message: "Complete your bank details before requesting a payout." };
        return;
      }

      await reserveUnaccountedPayouts(affiliateId, session);
      const reservedPartner = await User.findOneAndUpdate(
        {
          _id: affiliateId,
          $expr: {
            $gte: [
              {
                $subtract: [
                  { $ifNull: ["$walletBalance", 0] },
                  { $ifNull: ["$reservedPayoutBalance", 0] }
                ]
              },
              amountNum
            ]
          }
        },
        { $inc: { reservedPayoutBalance: amountNum } },
        { new: true, session }
      );
      if (!reservedPartner) {
        failure = { status: 400, message: "Insufficient available balance for this payout request." };
        return;
      }

      const [created] = await PayoutRequest.create([{
        partnerId: affiliateId,
        affiliate: affiliateId,
        affiliateCode: affiliate.affiliateCode || "",
        amountRequested: amountNum,
        requestKey: requestKey || undefined,
        bankSnapshot: { bankName, accountNumber, accountName },
        paymentDetails: { bankName, accountNumber, accountName },
        status: "pending",
        reservationRecorded: true,
        reservedAt: new Date()
      }], { session });
      payout = created;
    });

    if (failure) return res.status(failure.status).json({ message: failure.message });
    return res.status(201).json({ message: "Payout request created. Funds are reserved while it is reviewed.", payout });
  } catch (err) {
    if (err?.code === 11000 && requestKey) {
      const existing = await PayoutRequest.findOne({ partnerId: affiliateId, requestKey }).lean();
      if (existing) return res.status(200).json({ message: "Payout request already received.", payout: existing });
    }
    console.error("PAYOUT REQUEST ERROR:", err);
    return res.status(500).json({ message: err.message });
  } finally {
    await session.endSession();
  }
};

const getPayoutRequests = async (req, res) => {
  try {
    const affiliateId = req.user?._id;
    if (!affiliateId) return res.status(401).json({ message: "Unauthorized" });

    const affiliate = await User.findById(affiliateId).select("affiliateCode partnerStatus");
    if (!isActivePartner(affiliate)) return res.status(403).json({ message: "Active partner access is required." });

    const requests = await PayoutRequest.find({ partnerId: affiliateId }).sort({ createdAt: -1 }).lean();
    const history = await WithdrawalHistory.find({ partnerId: affiliateId }).sort({ date: -1 }).lean();

    res.json({ requests, history });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

export default {
  createPayoutRequest,
  getPayoutRequests
};
