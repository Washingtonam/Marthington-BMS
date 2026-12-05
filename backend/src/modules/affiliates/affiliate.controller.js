import User from "../users/user.model.js";
import Business from "../businesses/business.model.js";
import AffiliatePayout from "./affiliatePayout.model.js";
import PayoutRequest from "./payoutRequest.model.js";
import WithdrawalHistory from "./withdrawalHistory.model.js";
import AffiliateClick from "./affiliateClick.model.js";
import SystemSettings from "../admin/systemSettings.model.js";
import { defaultCommissionSchedule } from "./commissionSchedule.js";
import { getPartnerStatus, isActivePartner } from "../partners/partner.utils.js";

const activateAgentMode = async (req, res) => {
  try {
    const affiliate = await User.findById(req.user._id);
    if (!affiliate) return res.status(404).json({ message: "User not found." });

    if (affiliate.role === "super_admin") return res.status(403).json({ message: "Super Admin accounts cannot apply as partners." });
    if (isActivePartner(affiliate)) {
      return res.status(200).json({ agent: { affiliateCode: affiliate.affiliateCode, partnerStatus: "active" } });
    }
    if (["rejected", "suspended"].includes(getPartnerStatus(affiliate))) {
      return res.status(409).json({ message: "Contact a Super Admin to continue your partner application.", partnerStatus: affiliate.partnerStatus });
    }

    affiliate.partnerStatus = "pending_approval";
    affiliate.partnerAppliedAt = affiliate.partnerAppliedAt || new Date();
    await affiliate.save();
    return res.status(202).json({
      message: "Your partner application is awaiting Super Admin approval.",
      agent: { affiliateCode: "", partnerStatus: "pending_approval" }
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ message: "Could not reserve an agent referral code. Please try again." });
    }
    console.error("ACTIVATE AGENT MODE ERROR:", err);
    return res.status(500).json({ message: "Could not activate Agent mode." });
  }
};

const trackAffiliateClick = async (req, res) => {
  try {
    const affiliateCode = String(req.body?.affiliateCode || req.query?.affiliateCode || "").trim().toUpperCase();

    if (!affiliateCode) {
      return res.status(400).json({ message: "Affiliate code is required" });
    }

    const affiliate = await User.findOne({ affiliateCode, isActive: { $ne: false } }).lean();

    if (!affiliate || !isActivePartner(affiliate)) {
      return res.status(404).json({ message: "Affiliate not found" });
    }

    const click = await AffiliateClick.create({
      affiliateCode,
      affiliate: affiliate._id,
      source: String(req.body?.source || "partner-link").trim().slice(0, 80) || "partner-link",
    });

    res.status(201).json({
      message: "Affiliate click tracked",
      click: {
        _id: click._id,
        affiliateCode,
        clickedAt: click.clickedAt
      }
    });
  } catch (err) {
    console.error("TRACK AFFILIATE CLICK ERROR:", err);
    res.status(500).json({ message: err.message });
  }
};

const getAffiliateDashboard = async (req, res) => {
  try {
    if (!req.user?._id) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const affiliate = await User.findById(req.user._id).lean();

    if (!affiliate || !isActivePartner(affiliate)) {
      return res.status(403).json({ message: "Access denied" });
    }

    const conversions = await AffiliatePayout.find({
      affiliate: req.user._id,
      business: { $ne: null },
      status: "credited"
    })
      .sort({ transactionDate: -1 })
      .lean();

    const referredBusinesses = await Business.find({ referredBy: affiliate.affiliateCode })
      .lean();

    const businessConversionMap = new Map();
    conversions.forEach((item) => {
      const businessId = item.business?.toString();
      if (!businessId) return;
      const summary = businessConversionMap.get(businessId) || {
        commissionEarned: 0,
        paymentCount: 0,
        transactionDate: item.transactionDate
      };
      summary.commissionEarned += Number(item.commissionEarned || 0);
      summary.paymentCount += 1;
      if (new Date(item.transactionDate) > new Date(summary.transactionDate)) summary.transactionDate = item.transactionDate;
      businessConversionMap.set(businessId, summary);
    });

    const referralDetails = referredBusinesses.map((business) => {
      const payout = businessConversionMap.get(business._id?.toString());
      const plan = business.subscription?.plan || "free";
      const status = business.subscription?.status || "trial";
      const isPro = business.isPro === true || (plan === "pro" && status === "active");

      const referredAt = business._id?.getTimestamp
        ? new Date(business._id.getTimestamp()).toLocaleDateString("en-NG", {
            day: "2-digit",
            month: "short",
            year: "numeric"
          })
        : "N/A";

      return {
        businessId: business._id?.toString() || "",
        businessName: business.name || "Unknown Business",
        industry: business.industryType || "N/A",
        plan,
        subscriptionStatus: status,
        isPro,
        referredAt,
        converted: Boolean(payout),
        commissionEarned: Number(payout?.commissionEarned || 0),
        qualifyingPaymentCount: Number(payout?.paymentCount || 0),
        transactionDate: payout?.transactionDate
          ? new Date(payout.transactionDate).toLocaleDateString("en-NG", {
              day: "2-digit",
              month: "short",
              year: "numeric"
            })
          : "N/A"
      };
    });

    const totalConversions = businessConversionMap.size;
    const totalReferrals = referredBusinesses.length;
    const totalLifetimeEarnings = conversions.reduce(
      (sum, item) => sum + Number(item.commissionEarned || 0),
      0
    );

    const [totalClicks, recentClicks] = await Promise.all([
      AffiliateClick.countDocuments({ affiliateCode: affiliate.affiliateCode }),
      AffiliateClick.find({ affiliateCode: affiliate.affiliateCode })
        .select("source clickedAt")
        .sort({ clickedAt: -1 })
        .limit(10)
        .lean()
    ]);

    const conversionRate = totalClicks > 0 ? Number(((totalConversions / totalClicks) * 100).toFixed(2)) : 0;
    const walletBalance = Number(affiliate.walletBalance || 0);

    const formattedConversions = conversions.map((item) => ({
      paymentId: item._id?.toString?.() || "",
      businessId: item.business?.toString?.() || "",
      businessName: item.businessName || "Unknown Business",
      industry: item.industry || "N/A",
      joinedAt: item.transactionDate
        ? new Date(item.transactionDate).toLocaleDateString("en-NG", {
            day: "2-digit",
            month: "short",
            year: "numeric"
          })
        : "N/A",
      status: item.status === "credited" ? "Paid" : "Pending",
      commission: Number(item.commissionEarned || 0),
      amountPaid: Number(item.amountPaid || 0),
      rateApplied: Number(item.rateApplied || 0),
      paymentReference: item.paymentReference || ""
    }));

    const payoutRequests = await PayoutRequest.find({ partnerId: req.user._id })
      .sort({ createdAt: -1 })
      .lean();

    const withdrawalHistory = await WithdrawalHistory.find({ partnerId: req.user._id })
      .sort({ date: -1 })
      .lean();

    const [pendingPayouts, paidWithdrawals, settings] = await Promise.all([
      PayoutRequest.aggregate([
        { $match: { partnerId: req.user._id, status: { $in: ["pending", "processing", "approved"] } } },
        { $group: { _id: null, amount: { $sum: "$amountRequested" } } }
      ]),
      WithdrawalHistory.aggregate([
        { $match: { partnerId: req.user._id, status: "Paid", transferReference: { $exists: true, $nin: ["", null] } } },
        { $group: { _id: null, amount: { $sum: "$amount" } } }
      ]),
      SystemSettings.findOne().lean()
    ]);

    const totalEarned = Number(affiliate.totalEarned || 0);
    const pendingAmount = Number(pendingPayouts[0]?.amount || 0);
    const reservedAmount = Math.max(Number(affiliate.reservedPayoutBalance || 0), pendingAmount);
    const availableBalance = Math.max(0, Number(affiliate.walletBalance || 0) - reservedAmount);
    const paidAmount = Number(paidWithdrawals[0]?.amount || 0);

    res.json({
      affiliate: {
        affiliateCode: affiliate.affiliateCode,
        partnerStatus: getPartnerStatus(affiliate),
        walletBalance,
        reservedPayoutBalance: reservedAmount,
        totalEarned,
        earned: totalEarned,
        available: availableBalance,
        pending: pendingAmount,
        paid: paidAmount,
        currentRate: Number(settings?.globalAffiliateRate ?? 10),
        commissionSchedule: settings?.commissionSchedule || defaultCommissionSchedule,
        totalConversions,
        totalReferrals,
        totalLifetimeEarnings: totalEarned,
        totalClicks,
        conversionRate,
        recentClicks
      },
      referrals: referralDetails,
      conversions: formattedConversions,
      payoutRequests,
      withdrawalHistory
    });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

const getAffiliateProfile = async (req, res) => {
  try {
    if (!req.user?._id) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const affiliate = await User.findById(req.user._id).lean();

    if (!affiliate) {
      return res.status(404).json({ message: "User not found" });
    }

    if (!isActivePartner(affiliate)) {
      return res.status(403).json({ message: "Access denied" });
    }

    // Return profile data
    res.json({
      affiliate: {
        name: affiliate.name,
        email: affiliate.email,
        phone: affiliate.phone || "",
        address: affiliate.address || "",
        affiliateCode: affiliate.affiliateCode,
        paymentDetails: affiliate.paymentDetails || {
          bankName: "",
          accountNumber: "",
          accountName: ""
        },
        totalEarned: affiliate.totalEarned || 0,
        walletBalance: affiliate.walletBalance || 0
      }
    });
  } catch (err) {
    console.error("GET PROFILE ERROR:", err);
    res.status(500).json({ message: err.message });
  }
};

const updateAffiliateProfile = async (req, res) => {
  try {
    if (!req.user?._id) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const currentAffiliate = await User.findById(req.user._id).select("affiliateCode partnerStatus");
    if (!isActivePartner(currentAffiliate)) {
      return res.status(403).json({ message: "Agent mode is not active for this account." });
    }

    const { phone, address, bankName, accountNumber, accountName } = req.body;

    // Validate required fields
    if (!phone || !address || !bankName || !accountNumber || !accountName) {
      console.warn("UPDATE PROFILE - Missing required fields:", { phone: !!phone, address: !!address, bankName: !!bankName, accountNumber: !!accountNumber, accountName: !!accountName });
      return res.status(400).json({ message: "All fields are required" });
    }

    const update = {
      phone: phone.trim(),
      phoneNumber: phone.trim(),
      address: address.trim(),
      bankName: bankName.trim(),
      accountNumber: accountNumber.trim(),
      accountName: accountName.trim(),
      paymentDetails: {
        bankName: bankName.trim(),
        accountNumber: accountNumber.trim(),
        accountName: accountName.trim()
      }
    };

    console.log("UPDATE PROFILE - Updating user:", req.user._id, "with data:", update);

    const affiliate = await User.findByIdAndUpdate(req.user._id, update, {
      new: true,
      runValidators: true
    });

    if (!affiliate) {
      return res.status(404).json({ message: "Affiliate not found" });
    }

    console.log("UPDATE PROFILE - Success for user:", affiliate._id);

    res.json({ 
      message: "Profile updated successfully", 
      affiliate: {
        name: affiliate.name,
        email: affiliate.email,
        phone: affiliate.phone,
        address: affiliate.address,
        affiliateCode: affiliate.affiliateCode,
        paymentDetails: affiliate.paymentDetails,
        totalEarned: affiliate.totalEarned,
        walletBalance: affiliate.walletBalance
      }
    });
  } catch (err) {
    console.error("UPDATE PROFILE ERROR:", err);
    res.status(500).json({ message: err.message });
  }
};

export default {
  activateAgentMode,
  trackAffiliateClick,
  getAffiliateDashboard,
  getAffiliateProfile,
  updateAffiliateProfile
};
