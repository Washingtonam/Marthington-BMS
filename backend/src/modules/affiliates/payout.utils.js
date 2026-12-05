import PayoutRequest from "./payoutRequest.model.js";
import User from "../users/user.model.js";

const outstandingStatuses = ["pending", "processing", "approved"];

export const reserveUnaccountedPayouts = async (partnerId, session) => {
  const requests = await PayoutRequest.find({
    partnerId,
    status: { $in: outstandingStatuses },
    reservationRecorded: { $ne: true }
  }).select("_id amountRequested").session(session).lean();

  if (!requests.length) return;

  const amount = requests.reduce((sum, item) => sum + Number(item.amountRequested || 0), 0);
  if (amount > 0) {
    await User.updateOne(
      { _id: partnerId },
      { $inc: { reservedPayoutBalance: amount } },
      { session }
    );
  }

  await PayoutRequest.updateMany(
    { _id: { $in: requests.map((item) => item._id) }, reservationRecorded: { $ne: true } },
    { $set: { reservationRecorded: true, reservedAt: new Date() } },
    { session }
  );
};

export const payoutOutstandingStatuses = outstandingStatuses;
