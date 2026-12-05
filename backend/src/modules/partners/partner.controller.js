import { sendAffiliateInvitationEmail, sendPartnerStatusEmail } from "../../utils/emailService.js";
import Notification from "../notifications/notification.model.js";
import User from "../users/user.model.js";
import AffiliateClick from "../affiliates/affiliateClick.model.js";
import PartnerInvitation from "./partnerInvitation.model.js";
import PartnerResource from "./partnerResource.model.js";
import {
  createAffiliateCode,
  createInvitationToken,
  getPartnerStatus,
  getYouTubeVideoId,
  hashInvitationToken,
  isActivePartner,
  normalizePartnerEmail
} from "./partner.utils.js";

const invitationExpiryMs = 7 * 24 * 60 * 60 * 1000;

const getPartnerApplicationStatus = async (req, res) => {
  const user = await User.findById(req.user._id)
    .select("partnerStatus affiliateCode partnerAppliedAt partnerApprovedAt partnerRejectedAt partnerSuspendedAt partnerReactivatedAt partnerStatusNote")
    .lean();
  if (!user) return res.status(404).json({ message: "Account not found." });

  const status = getPartnerStatus(user);
  return res.json({
    status,
    affiliateCode: status === "active" ? user.affiliateCode || "" : "",
    appliedAt: user.partnerAppliedAt || null,
    reviewedAt: user.partnerApprovedAt || user.partnerRejectedAt || user.partnerSuspendedAt || user.partnerReactivatedAt || null,
    note: user.partnerStatusNote || ""
  });
};

const listPartnerApplications = async (_req, res) => {
  const applications = await User.find({
    $or: [
      { partnerStatus: { $in: ["pending_approval", "active", "rejected", "suspended"] } },
      { affiliateCode: { $exists: true, $ne: "" }, partnerStatus: { $exists: false } }
    ]
  })
    .select("name email role partnerStatus affiliateCode partnerAppliedAt partnerApprovedAt partnerApprovedBy partnerRejectedAt partnerRejectedBy partnerSuspendedAt partnerSuspendedBy partnerReactivatedAt partnerReactivatedBy partnerStatusNote createdAt")
    .sort({ partnerStatus: 1, partnerAppliedAt: 1, createdAt: -1 })
    .limit(500)
    .lean();
  return res.json({ applications });
};

const listPartnerInvitations = async (_req, res) => {
  const invitations = await PartnerInvitation.find()
    .select("email name status invitedBy acceptedUser acceptedAt revokedAt expiresAt createdAt")
    .populate("invitedBy", "name email")
    .populate("acceptedUser", "name email")
    .sort({ createdAt: -1 })
    .limit(200)
    .lean();
  return res.json({ invitations });
};

const createPartnerInvitation = async (req, res) => {
  const email = normalizePartnerEmail(req.body?.email);
  const name = String(req.body?.name || "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return res.status(400).json({ message: "Enter a valid partner email address." });
  }
  if (name.length > 120) return res.status(400).json({ message: "Name must be 120 characters or fewer." });

  const existingUser = await User.findOne({ email }).select("partnerStatus affiliateCode").lean();
  if (existingUser && isActivePartner(existingUser)) {
    return res.status(409).json({ message: "This account is already an active partner." });
  }

  const existingInvitation = await PartnerInvitation.findOne({
    email,
    status: "pending",
    expiresAt: { $gt: new Date() }
  }).lean();
  if (existingInvitation) return res.status(409).json({ message: "A valid invitation already exists for this email." });

  const token = createInvitationToken();
  const invitation = await PartnerInvitation.create({
    email,
    name,
    tokenHash: hashInvitationToken(token),
    invitedBy: req.user._id,
    expiresAt: new Date(Date.now() + invitationExpiryMs)
  });
  const frontendOrigin = String(process.env.FRONTEND_URL || process.env.PUBLIC_APP_URL || "https://bms.marthington.com.ng").replace(/\/+$/, "");
  const inviteUrl = `${frontendOrigin}/#/affiliate-register?invite=${encodeURIComponent(token)}`;

  let emailSent = false;
  let emailError = "";
  try {
    await sendAffiliateInvitationEmail({ email, recipientName: name, inviteUrl });
    emailSent = true;
  } catch (error) {
    emailError = error.message || "Invitation email could not be sent.";
    console.error("Could not send partner invitation email:", emailError);
  }

  return res.status(201).json({
    invitation: {
      _id: invitation._id,
      email,
      name,
      status: invitation.status,
      expiresAt: invitation.expiresAt
    },
    inviteUrl,
    emailSent,
    ...(emailSent ? {} : { emailError })
  });
};

const revokePartnerInvitation = async (req, res) => {
  const invitation = await PartnerInvitation.findOneAndUpdate(
    { _id: req.params.id, status: "pending", expiresAt: { $gt: new Date() } },
    { $set: { status: "revoked", revokedAt: new Date() } },
    { new: true }
  ).select("email status revokedAt");
  if (!invitation) return res.status(404).json({ message: "Pending invitation not found." });
  return res.json({ invitation });
};

const reviewPartnerApplication = async (req, res) => {
  const action = String(req.body?.action || "");
  const note = String(req.body?.note || "").trim();
  if (!["approve", "reject", "suspend", "reactivate"].includes(action)) {
    return res.status(400).json({ message: "Choose approve, reject, suspend, or reactivate." });
  }
  if (note.length > 1000) return res.status(400).json({ message: "Review note must be 1000 characters or fewer." });
  if (["reject", "suspend"].includes(action) && !note) {
    return res.status(400).json({ message: `A reason is required to ${action} a partner.` });
  }

  let user = await User.findById(req.params.userId);
  if (!user || user.role === "super_admin") return res.status(404).json({ message: "Partner application not found." });
  const previousStatus = getPartnerStatus(user);
  const previousStatusFilter = user.partnerStatus
    ? { partnerStatus: user.partnerStatus }
    : { partnerStatus: { $exists: false } };
  const now = new Date();

  if (action === "approve" && !["pending_approval", "rejected"].includes(previousStatus)) {
    return res.status(409).json({ message: "Only pending or rejected applications can be approved." });
  }
  if (action === "reject" && previousStatus !== "pending_approval") {
    return res.status(409).json({ message: "Only pending applications can be rejected." });
  }
  if (action === "suspend" && previousStatus !== "active") {
    return res.status(409).json({ message: "Only active partners can be suspended." });
  }
  if (action === "reactivate" && previousStatus !== "suspended") {
    return res.status(409).json({ message: "Only suspended partners can be reactivated." });
  }

  if (action === "approve") {
    let updated = null;
    for (let attempt = 0; attempt < 5 && !updated; attempt += 1) {
      const code = user.affiliateCode || createAffiliateCode(user.name);
      const filter = { _id: user._id, ...previousStatusFilter };
      if (user.affiliateCode) filter.affiliateCode = user.affiliateCode;
      else filter.$or = [{ affiliateCode: { $exists: false } }, { affiliateCode: null }, { affiliateCode: "" }];
      try {
        updated = await User.findOneAndUpdate(
          filter,
          {
            $set: {
              affiliateCode: code,
              partnerStatus: "active",
              partnerApprovedAt: user.partnerApprovedAt || now,
              partnerApprovedBy: user.partnerApprovedBy || req.user._id,
              partnerStatusNote: note
            },
            $push: {
              partnerStatusHistory: { status: "active", action, actor: req.user._id, reason: note, changedAt: now }
            }
          },
          { new: true, runValidators: true }
        );
        if (!updated) return res.status(409).json({ message: "Partner status changed before this review action could be applied." });
      } catch (error) {
        if (error.code !== 11000 || user.affiliateCode || attempt === 4) throw error;
      }
    }
    user = updated;
  } else if (action === "reactivate") {
    user = await User.findOneAndUpdate(
      { _id: user._id, ...previousStatusFilter },
      {
        $set: { partnerStatus: "active", partnerReactivatedAt: now, partnerReactivatedBy: req.user._id, partnerStatusNote: note },
        $push: { partnerStatusHistory: { status: "active", action, actor: req.user._id, reason: note, changedAt: now } }
      },
      { new: true, runValidators: true }
    );
  } else if (action === "reject") {
    user = await User.findOneAndUpdate(
      { _id: user._id, ...previousStatusFilter },
      {
        $set: { partnerStatus: "rejected", partnerRejectedAt: now, partnerRejectedBy: req.user._id, partnerStatusNote: note },
        $push: { partnerStatusHistory: { status: "rejected", action, actor: req.user._id, reason: note, changedAt: now } }
      },
      { new: true, runValidators: true }
    );
  } else {
    user = await User.findOneAndUpdate(
      { _id: user._id, ...previousStatusFilter },
      {
        $set: { partnerStatus: "suspended", partnerSuspendedAt: now, partnerSuspendedBy: req.user._id, partnerStatusNote: note },
        $push: { partnerStatusHistory: { status: "suspended", action, actor: req.user._id, reason: note, changedAt: now } }
      },
      { new: true, runValidators: true }
    );
  }
  if (!user) return res.status(409).json({ message: "Partner status changed before this review action could be applied." });

  const notificationText = {
    approve: "Your Marthington partner application has been approved. Your referral tools are now available.",
    reject: note ? `Your partner application was not approved. ${note}` : "Your partner application was not approved.",
    suspend: note ? `Your partner account has been suspended. ${note}` : "Your partner account has been suspended.",
    reactivate: "Your Marthington partner access has been restored."
  }[action];
  await Notification.create({
    recipient: user._id,
    type: `partner_${action}`,
    title: action === "approve" || action === "reactivate" ? "Partner access updated" : "Partner account status updated",
    message: notificationText,
    actionUrl: "/partners/dashboard"
  });
  let emailSent = false;
  let emailError = "";
  try {
    await sendPartnerStatusEmail({
      email: user.email,
      recipientName: user.name,
      status: action === "reactivate" ? "reactivated" : action === "approve" ? "active" : action,
      note
    });
    emailSent = true;
  } catch (error) {
    emailError = error.message || "Partner status email could not be sent.";
    console.error("Could not send partner status email:", emailError);
  }

  return res.json({
    emailSent,
    ...(emailSent ? {} : { emailError }),
    partner: {
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.partnerStatus,
      affiliateCode: isActivePartner(user) ? user.affiliateCode : "",
      note: user.partnerStatusNote
    }
  });
};

const validatePartnerResource = (input) => {
  if (!input || typeof input !== "object" || Array.isArray(input)) return "Resource must be an object.";
  if (!["training_video", "flyer_template", "resource"].includes(input.kind)) return "Choose a valid resource type.";
  if (typeof input.title !== "string" || !input.title.trim() || input.title.length > 160) return "A title of 1–160 characters is required.";
  if (typeof input.summary !== "string" || input.summary.length > 1000) return "Summary must be 1000 characters or fewer.";
  if (typeof input.category !== "string" || input.category.length > 80) return "Category must be 80 characters or fewer.";
  if (!["draft", "published", "archived"].includes(input.status)) return "Choose draft, published, or archived status.";
  if (!Number.isInteger(Number(input.sortOrder)) || Number(input.sortOrder) < 0 || Number(input.sortOrder) > 100000) return "Sort order must be a non-negative whole number.";

  if (input.kind === "training_video") {
    if (!getYouTubeVideoId(input.youtubeUrl)) return "Enter a valid youtube.com or youtu.be video link.";
    if (input.thumbnailUrl && !isSecureUrl(input.thumbnailUrl)) return "Video thumbnail URL must use HTTPS.";
  }
  if (input.kind === "resource" && (typeof input.content !== "string" || !input.content.trim() || input.content.length > 12000)) {
    return "Resource content is required and must be 12000 characters or fewer.";
  }
  if (input.kind === "flyer_template") {
    const flyer = input.flyer;
    if (!flyer || typeof flyer !== "object"
      || typeof flyer.headline !== "string" || !flyer.headline.trim() || flyer.headline.length > 160
      || typeof flyer.body !== "string" || flyer.body.length > 1000
      || typeof flyer.callToAction !== "string" || !flyer.callToAction.trim() || flyer.callToAction.length > 80
      || !/^#[0-9a-fA-F]{6}$/.test(flyer.backgroundColor)
      || !/^#[0-9a-fA-F]{6}$/.test(flyer.accentColor)
      || (flyer.backgroundImageUrl && !isSecureUrl(flyer.backgroundImageUrl))) {
      return "Flyer template needs valid copy, colors, and an optional HTTPS background image.";
    }
  }
  return null;
};

const isSecureUrl = (value) => {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
};

const toResourceUpdate = (input, actorId, previous = {}) => ({
  ...input,
  youtubeVideoId: input.kind === "training_video" ? getYouTubeVideoId(input.youtubeUrl) : "",
  content: input.kind === "resource" ? input.content.trim() : "",
  flyer: input.kind === "flyer_template" ? input.flyer : undefined,
  thumbnailUrl: input.kind === "training_video" ? String(input.thumbnailUrl || "").trim() : "",
  sortOrder: Number(input.sortOrder),
  publishedAt: input.status === "published" ? previous.publishedAt || new Date() : previous.publishedAt || null,
  createdBy: previous.createdBy || actorId,
  updatedBy: actorId
});

const listPartnerResourcesForAdmin = async (_req, res) => {
  const resources = await PartnerResource.find()
    .sort({ kind: 1, sortOrder: 1, updatedAt: -1 })
    .limit(500)
    .lean();
  return res.json({ resources });
};

const createPartnerResource = async (req, res) => {
  const validationError = validatePartnerResource(req.body);
  if (validationError) return res.status(400).json({ message: validationError });
  const resource = await PartnerResource.create(toResourceUpdate(req.body, req.user._id));
  return res.status(201).json({ resource });
};

const updatePartnerResource = async (req, res) => {
  const validationError = validatePartnerResource(req.body);
  if (validationError) return res.status(400).json({ message: validationError });
  const previous = await PartnerResource.findById(req.params.id).lean();
  if (!previous) return res.status(404).json({ message: "Partner resource not found." });
  const resource = await PartnerResource.findByIdAndUpdate(
    req.params.id,
    { $set: toResourceUpdate(req.body, req.user._id, previous) },
    { new: true, runValidators: true }
  ).lean();
  return res.json({ resource });
};

const archivePartnerResource = async (req, res) => {
  const resource = await PartnerResource.findByIdAndUpdate(
    req.params.id,
    { $set: { status: "archived", updatedBy: req.user._id } },
    { new: true }
  ).lean();
  if (!resource) return res.status(404).json({ message: "Partner resource not found." });
  return res.json({ resource });
};

const listPublishedPartnerResources = async (req, res) => {
  const kind = String(req.query.kind || "");
  const query = { status: "published" };
  if (kind) {
    if (!["training_video", "flyer_template", "resource"].includes(kind)) {
      return res.status(400).json({ message: "Invalid resource type." });
    }
    query.kind = kind;
  }
  const resources = await PartnerResource.find(query)
    .select("kind title summary category content youtubeUrl youtubeVideoId thumbnailUrl flyer sortOrder publishedAt updatedAt")
    .sort({ sortOrder: 1, publishedAt: -1 })
    .limit(200)
    .lean();
  return res.json({ resources });
};

const getPartnerClickHistory = async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
  const query = { affiliate: req.partner._id };
  const [total, clicks] = await Promise.all([
    AffiliateClick.countDocuments(query),
    AffiliateClick.find(query)
      .select("source clickedAt")
      .sort({ clickedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean()
  ]);
  return res.json({ clicks, page, limit, total });
};

export {
  archivePartnerResource,
  createPartnerInvitation,
  createPartnerResource,
  getPartnerApplicationStatus,
  getPartnerClickHistory,
  listPartnerApplications,
  listPartnerInvitations,
  listPartnerResourcesForAdmin,
  listPublishedPartnerResources,
  reviewPartnerApplication,
  revokePartnerInvitation,
  updatePartnerResource
};
