import User from "../users/user.model.js";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import generateToken from "../../utils/generateToken.js";
import PartnerInvitation from "../partners/partnerInvitation.model.js";
import { getPartnerStatus, hashInvitationToken, normalizePartnerEmail } from "../partners/partner.utils.js";

const publicAffiliateUser = (user) => ({
  _id: user._id,
  name: user.name,
  email: user.email,
  role: user.role,
  partnerStatus: user.partnerStatus,
  affiliateCode: user.affiliateCode || "",
  appearance: user.appearance,
  business: user.business,
  isActive: user.isActive
});

const registerAffiliate = async (req, res) => {
  try {
    const {
      name,
      email,
      password,
      bankName = "",
      accountNumber = "",
      accountName = ""
    } = req.body;

    const normalizedEmail = normalizePartnerEmail(email);
    if (!String(name || "").trim() || !normalizedEmail || !password) {
      return res.status(400).json({ message: "Name, email and password are required." });
    }
    if (String(name).trim().length > 120 || String(password).length < 8 || String(password).length > 128) {
      return res.status(400).json({ message: "Name must be at most 120 characters and password must be 8–128 characters." });
    }

    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      return res.status(409).json({ message: "An account with this email already exists." });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const now = new Date();

    const user = await User.create({
      name: String(name).trim(),
      email: normalizedEmail,
      password: hashedPassword,
      role: "affiliate",
      partnerStatus: "pending_approval",
      partnerAppliedAt: now,
      walletBalance: 0,
      totalEarned: 0,
      phoneNumber: "",
      address: "",
      ...(bankName || accountNumber || accountName ? {
        bankName,
        accountNumber,
        accountName,
        paymentDetails: { bankName, accountNumber, accountName }
      } : {
        paymentDetails: { bankName: "", accountNumber: "", accountName: "" }
      })
    });

    const token = generateToken(user, "retail", false);
    const refreshToken = jwt.sign(
      { id: user._id },
      process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET,
      { expiresIn: "30d" }
    );

    user.refreshToken = refreshToken;
    await user.save();

    res.json({
      token,
      refreshToken,
      user: { ...publicAffiliateUser(user), industryType: "retail", isPro: false }
    });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ message: "An account with this email already exists." });
    res.status(500).json({ message: err.message });
  }
};

const getAffiliateInvitation = async (req, res) => {
  const tokenHash = hashInvitationToken(req.params.token);
  const invitation = await PartnerInvitation.findOne({
    tokenHash,
    status: "pending",
    expiresAt: { $gt: new Date() }
  }).select("+tokenHash").lean();
  if (!invitation) return res.status(404).json({ message: "This invitation is invalid, expired, or already used." });

  const existingUser = await User.findOne({ email: invitation.email })
    .select("partnerStatus affiliateCode")
    .lean();
  if (existingUser && getPartnerStatus(existingUser) === "active") {
    return res.status(409).json({ message: "This account is already an active partner." });
  }
  if (existingUser?.partnerStatus === "suspended") {
    return res.status(409).json({ message: "This partner account is suspended. Contact the administrator." });
  }
  return res.json({
    invitation: {
      email: invitation.email,
      name: invitation.name,
      expiresAt: invitation.expiresAt,
      existingAccount: Boolean(existingUser)
    }
  });
};

const acceptAffiliateInvitation = async (req, res) => {
  const now = new Date();
  const invitation = await PartnerInvitation.findOne({
    tokenHash: hashInvitationToken(req.params.token),
    status: "pending",
    expiresAt: { $gt: now }
  }).select("+tokenHash");
  if (!invitation) return res.status(404).json({ message: "This invitation is invalid, expired, or already used." });

  let user = await User.findOne({ email: invitation.email });
  if (user && getPartnerStatus(user) === "active") {
    return res.status(409).json({ message: "This account is already an active partner." });
  }
  if (user?.partnerStatus === "suspended") {
    return res.status(409).json({ message: "This partner account is suspended. Contact the administrator." });
  }

  if (!user) {
    const name = String(req.body?.name || invitation.name || "").trim();
    const password = String(req.body?.password || "");
    if (!name || name.length > 120 || password.length < 8 || password.length > 128) {
      return res.status(400).json({ message: "Enter a name and a password between 8 and 128 characters." });
    }
    const hashedPassword = await bcrypt.hash(password, 10);
    user = await User.create({
      name,
      email: invitation.email,
      password: hashedPassword,
      role: "affiliate",
      partnerStatus: "pending_approval",
      partnerAppliedAt: now,
      walletBalance: 0,
      totalEarned: 0,
      paymentDetails: { bankName: "", accountNumber: "", accountName: "" }
    });
  } else {
    user.partnerStatus = "pending_approval";
    user.partnerAppliedAt = now;
    user.partnerStatusNote = "";
    await user.save();
  }

  const consumed = await PartnerInvitation.findOneAndUpdate(
    { _id: invitation._id, status: "pending", expiresAt: { $gt: now } },
    { $set: { status: "accepted", acceptedAt: now, acceptedUser: user._id } },
    { new: true }
  );
  if (!consumed) return res.status(409).json({ message: "This invitation has already been used." });
  return res.json({
    message: "Invitation accepted. Partner access will be available after Super Admin approval.",
    email: invitation.email,
    partnerStatus: "pending_approval"
  });
};

export default {
  registerAffiliate,
  getAffiliateInvitation,
  acceptAffiliateInvitation
};
