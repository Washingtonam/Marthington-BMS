import { randomUUID } from "crypto";
import mongoose from "mongoose";
import { initializePayment, verifyPayment } from "../payments/paystack.service.js";
import { sendRemoteJobReceiptEmail } from "../../utils/emailService.js";
import { RemoteJobAccess, RemoteJobConfig } from "./remoteJob.model.js";

const publicConfigFields = [
  "channelTitle",
  "subheadline",
  "accessFeeNgn",
  "anchorPriceNgn",
  "isActive",
  "linkRevealLimit",
  "sendEmailReceipt",
  "totalSlots",
  "remainingSlots",
  "autoDecrementSlots",
  "countdownMode",
  "countdownMinutes",
  "countdownDeadline",
  "showSocialProof",
  "whatsappNumber",
  "whatsappMessage",
  "showWhatsappButton",
  "metaPixelId",
  "tiktokPixelId"
];

const getConfig = () => RemoteJobConfig.getSingleton();

export const buildRemoteJobSocialProof = (recentBuyers, socialProofPool) => [
  ...recentBuyers.map((buyer) => ({
    name: buyer.fullName.trim().split(/\s+/)[0],
    city: buyer.city || ""
  })),
  ...(socialProofPool || []).map(({ name, city }) => ({ name, city }))
].slice(0, 10);

export const buildPublicRemoteJobConfig = (config, socialProof = []) => ({
  ...Object.fromEntries(publicConfigFields.map((field) => [field, config[field]])),
  telegramDeliveryConfigured: Boolean(String(config.telegramInviteLink || "").trim()),
  socialProof
});

const getPublicConfig = async (req, res) => {
  try {
    const config = await getConfig();
    let socialProof = [];

    if (config.showSocialProof) {
      const recentBuyers = await RemoteJobAccess.find({ status: "PAID" })
        .sort({ paidAt: -1 })
        .limit(5)
        .select("fullName city")
        .lean();
      socialProof = buildRemoteJobSocialProof(recentBuyers, config.socialProofPool);
    }

    return res.json(buildPublicRemoteJobConfig(config, socialProof));
  } catch (error) {
    return res.status(500).json({ message: error.message || "Could not load remote jobs configuration." });
  }
};

const initializeRemoteJobPayment = async (req, res) => {
  const { fullName, email, whatsappPhone, city = "" } = req.body || {};
  const normalizedName = typeof fullName === "string" ? fullName.trim() : "";
  const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
  const normalizedPhone = typeof whatsappPhone === "string" ? whatsappPhone.trim() : "";
  const normalizedCity = typeof city === "string" ? city.trim() : "";

  if (!normalizedName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || !normalizedPhone) {
    return res.status(400).json({ message: "Please provide a full name, valid email, and WhatsApp phone number." });
  }

  try {
    const config = await getConfig();
    if (!config.isActive) {
      return res.status(409).json({ message: "Remote jobs access is not currently available." });
    }
    if (config.remainingSlots <= 0) {
      return res.status(409).json({ message: "No access slots are currently available." });
    }
    if (!String(config.telegramInviteLink || "").trim()) {
      return res.status(503).json({ message: "Remote jobs Telegram delivery is not configured." });
    }
    if (!Number.isSafeInteger(config.accessFeeNgn) || config.accessFeeNgn <= 0) {
      return res.status(503).json({ message: "Remote jobs access pricing is not configured." });
    }

    const reference = `remote-jobs-${randomUUID()}`;
    const access = await RemoteJobAccess.create({
      fullName: normalizedName,
      email: normalizedEmail,
      whatsappPhone: normalizedPhone,
      city: normalizedCity,
      amountNgn: config.accessFeeNgn,
      paymentReference: reference
    });
    const frontendUrl = String(process.env.FRONTEND_URL || "https://bms.marthington.com.ng").replace(/\/$/, "");

    try {
      const payment = await initializePayment({
        email: normalizedEmail,
        amount: config.accessFeeNgn * 100,
        currency: "NGN",
        reference,
        callback_url: `${frontendUrl}/#/remote-jobs?ref=${encodeURIComponent(reference)}`,
        metadata: { scope: "remote_jobs", accessId: access._id.toString() }
      });

      if (!payment?.authorization_url || payment.reference !== reference) {
        throw new Error("Paystack did not return the expected authorization URL and payment reference.");
      }

      return res.status(201).json({
        authorization_url: payment.authorization_url,
        reference
      });
    } catch (error) {
      await RemoteJobAccess.updateOne(
        { _id: access._id, status: "PENDING" },
        { $set: { status: "FAILED" } }
      );
      throw error;
    }
  } catch (error) {
    console.error("Remote jobs payment initialization failed:", error.message);
    return res.status(502).json({ message: error.message || "Could not initialize payment." });
  }
};

const sendPendingRemoteJobReceipt = async (access) => {
  const staleSendingBefore = new Date(Date.now() - 10 * 60 * 1000);
  const claimedAccess = await RemoteJobAccess.findOneAndUpdate(
    {
      _id: access._id,
      status: "PAID",
      $or: [
        { receiptEmailStatus: { $in: ["PENDING", "FAILED"] } },
        {
          receiptEmailStatus: "SENDING",
          receiptEmailAttemptedAt: { $lt: staleSendingBefore }
        }
      ]
    },
    {
      $set: {
        receiptEmailStatus: "SENDING",
        receiptEmailAttemptedAt: new Date()
      }
    },
    { new: true }
  );
  if (!claimedAccess) return;

  try {
    const config = await getConfig();
    await sendRemoteJobReceiptEmail({
      fullName: claimedAccess.fullName,
      email: claimedAccess.email,
      amountNgn: claimedAccess.amountNgn,
      paymentReference: claimedAccess.paymentReference,
      paidAt: claimedAccess.paidAt,
      channelTitle: config.channelTitle,
      telegramBackupHandle: config.telegramBackupHandle
    });
    await RemoteJobAccess.updateOne(
      { _id: claimedAccess._id, receiptEmailStatus: "SENDING" },
      { $set: { receiptEmailStatus: "SENT", receiptEmailSentAt: new Date() } }
    );
  } catch (error) {
    await RemoteJobAccess.updateOne(
      { _id: claimedAccess._id, receiptEmailStatus: "SENDING" },
      { $set: { receiptEmailStatus: "FAILED" } }
    );
    console.error("Remote jobs payment receipt email failed:", error.message);
    throw error;
  }
};

const markRemoteJobAccessPaid = async (access, paidAt = new Date()) => {
  await getConfig();
  const session = await mongoose.startSession();
  let paidAccess;
  let alreadyPaid = false;

  try {
    await session.withTransaction(async () => {
      alreadyPaid = false;
      const config = await RemoteJobConfig.findById("remote_jobs", null, { session });
      if (!config) throw new Error("Remote jobs configuration could not be loaded.");

      paidAccess = await RemoteJobAccess.findOneAndUpdate(
        { _id: access._id, status: { $ne: "PAID" } },
        {
          $set: {
            status: "PAID",
            paidAt,
            receiptEmailStatus: config.sendEmailReceipt ? "PENDING" : "NOT_REQUIRED"
          }
        },
        { new: true, session }
      );

      if (!paidAccess) {
        paidAccess = await RemoteJobAccess.findById(access._id, null, { session });
        if (!paidAccess || paidAccess.status !== "PAID") {
          throw new Error("Remote jobs access could not be confirmed.");
        }
        alreadyPaid = true;
        return;
      }

      if (config.autoDecrementSlots) {
        await RemoteJobConfig.updateOne(
          { _id: "remote_jobs", remainingSlots: { $gt: 0 }, autoDecrementSlots: true },
          { $inc: { remainingSlots: -1 } },
          { session }
        );
      }
    });
  } finally {
    await session.endSession();
  }

  if (paidAccess.receiptEmailStatus === "PENDING" || paidAccess.receiptEmailStatus === "FAILED") {
    await sendPendingRemoteJobReceipt(paidAccess);
  }

  return { access: paidAccess, alreadyPaid };
};

export const confirmRemoteJobPayment = async (payment) => {
  const metadata = payment?.metadata || {};
  const reference = String(payment?.reference || "");
  const accessId = String(metadata.accessId || "");
  if (
    metadata.scope !== "remote_jobs" ||
    !accessId ||
    !reference ||
    payment.status !== "success" ||
    payment.currency !== "NGN"
  ) {
    throw new Error("Verified payment does not contain valid remote jobs payment details.");
  }

  const access = await RemoteJobAccess.findOne({ _id: accessId, paymentReference: reference });
  if (!access || Number(payment.amount) !== access.amountNgn * 100) {
    throw new Error("Payment reference or amount does not match remote jobs access.");
  }

  return markRemoteJobAccessPaid(
    access,
    payment.paid_at ? new Date(payment.paid_at) : new Date()
  );
};

const verifyRemoteJobPayment = async (req, res) => {
  const reference = typeof req.body?.reference === "string" ? req.body.reference.trim() : "";
  if (!reference) return res.status(400).json({ message: "Payment reference is required." });

  try {
    const payment = await verifyPayment(reference);
    if (payment.reference !== reference || payment.status !== "success") {
      return res.status(400).json({ message: "Payment is not confirmed yet.", paid: false });
    }

    const { access, alreadyPaid } = await confirmRemoteJobPayment(payment);
    return res.json({
      paid: true,
      alreadyPaid,
      reference: access.paymentReference,
      fullName: access.fullName
    });
  } catch (error) {
    console.error("Remote jobs payment verification failed:", error.message);
    return res.status(400).json({ message: error.message || "Could not verify payment.", paid: false });
  }
};

const getRemoteJobAccess = async (req, res) => {
  try {
    const config = await getConfig();
    if (!String(config.telegramInviteLink || "").trim()) {
      return res.status(503).json({
        unlocked: false,
        deliveryUnavailable: true,
        message: "Remote jobs Telegram delivery is not configured."
      });
    }
    const access = await RemoteJobAccess.findOne({
      paymentReference: req.params.reference,
      status: "PAID",
      amountNgn: { $gte: config.accessFeeNgn },
      revealCount: { $lt: config.linkRevealLimit }
    });
    if (!access) return res.status(403).json({ unlocked: false });

    const revealedAccess = await RemoteJobAccess.findOneAndUpdate(
      {
        _id: access._id,
        status: "PAID",
        amountNgn: { $gte: config.accessFeeNgn },
        revealCount: { $lt: config.linkRevealLimit }
      },
      { $inc: { revealCount: 1 }, $set: { lastRevealedAt: new Date() } },
      { new: true }
    );
    if (!revealedAccess) return res.status(403).json({ unlocked: false });

    return res.json({
      unlocked: true,
      telegramInviteLink: config.telegramInviteLink,
      telegramBackupHandle: config.telegramBackupHandle,
      channelTitle: config.channelTitle
    });
  } catch (error) {
    return res.status(500).json({ unlocked: false, message: error.message || "Could not reveal remote jobs access." });
  }
};

const getAdminRemoteJobConfig = async (req, res) => {
  try {
    return res.json(await getConfig());
  } catch (error) {
    return res.status(500).json({ message: error.message || "Could not load remote jobs configuration." });
  }
};

const updateAdminRemoteJobConfig = async (req, res) => {
  const allowedFields = new Set([
    ...publicConfigFields,
    "telegramInviteLink",
    "telegramBackupHandle",
    "socialProofPool"
  ]);
  const updates = Object.fromEntries(
    Object.entries(req.body || {}).filter(([field]) => allowedFields.has(field))
  );
  if (Object.keys(updates).length === 0) {
    return res.status(400).json({ message: "Provide at least one supported configuration field." });
  }

  try {
    const currentConfig = await getConfig();
    const nextIsActive = updates.isActive ?? currentConfig.isActive;
    const nextInviteLink = updates.telegramInviteLink ?? currentConfig.telegramInviteLink;
    if (nextIsActive && !String(nextInviteLink || "").trim()) {
      return res.status(400).json({ message: "Configure the Telegram invite link before activating Remote Jobs." });
    }

    const config = await RemoteJobConfig.findOneAndUpdate(
      { _id: "remote_jobs" },
      { $set: updates, $setOnInsert: { _id: "remote_jobs" } },
      { new: true, upsert: true, setDefaultsOnInsert: true, runValidators: true }
    );
    return res.json(config);
  } catch (error) {
    return res.status(400).json({ message: error.message || "Could not update remote jobs configuration." });
  }
};

const listAdminRemoteJobSubscribers = async (req, res) => {
  try {
    const query = {};
    const status = typeof req.query.status === "string" ? req.query.status.toUpperCase() : "";
    if (status) {
      if (!["PENDING", "PAID", "FAILED"].includes(status)) {
        return res.status(400).json({ message: "Status must be PENDING, PAID, or FAILED." });
      }
      query.status = status;
    }
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    if (search) {
      const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      query.$or = [
        { fullName: { $regex: escaped, $options: "i" } },
        { email: { $regex: escaped, $options: "i" } },
        { whatsappPhone: { $regex: escaped, $options: "i" } },
        { paymentReference: { $regex: escaped, $options: "i" } }
      ];
    }
    const subscribers = await RemoteJobAccess.find(query).sort({ createdAt: -1 }).limit(200).lean();
    return res.json({ subscribers });
  } catch (error) {
    return res.status(500).json({ message: error.message || "Could not load remote jobs subscribers." });
  }
};

const approveAdminRemoteJobSubscriber = async (req, res) => {
  try {
    const access = await RemoteJobAccess.findById(req.params.id);
    if (!access) return res.status(404).json({ message: "Subscriber not found." });

    const config = await getConfig();
    if (access.status !== "PAID" && access.amountNgn < config.accessFeeNgn) {
      return res.status(409).json({ message: "Subscriber amount is below the current access fee." });
    }

    const result = await markRemoteJobAccessPaid(access);
    return res.json({ access: result.access, alreadyPaid: result.alreadyPaid });
  } catch (error) {
    return res.status(500).json({ message: error.message || "Could not approve subscriber." });
  }
};

const resetAdminRemoteJobSlots = async (req, res) => {
  try {
    const config = await getConfig();
    config.remainingSlots = config.totalSlots;
    await config.save();
    return res.json({ totalSlots: config.totalSlots, remainingSlots: config.remainingSlots });
  } catch (error) {
    return res.status(500).json({ message: error.message || "Could not reset remote jobs slots." });
  }
};

export {
  approveAdminRemoteJobSubscriber,
  getAdminRemoteJobConfig,
  getPublicConfig,
  getRemoteJobAccess,
  initializeRemoteJobPayment,
  listAdminRemoteJobSubscribers,
  markRemoteJobAccessPaid,
  resetAdminRemoteJobSlots,
  updateAdminRemoteJobConfig,
  verifyRemoteJobPayment
};

