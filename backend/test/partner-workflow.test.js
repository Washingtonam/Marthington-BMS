import test, { after, before, beforeEach, describe, mock } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import axios from "axios";
import { MongoMemoryReplSet } from "mongodb-memory-server";

import app from "../src/app.js";
import PayoutRequest from "../src/modules/affiliates/payoutRequest.model.js";
import WithdrawalHistory from "../src/modules/affiliates/withdrawalHistory.model.js";
import PartnerInvitation from "../src/modules/partners/partnerInvitation.model.js";
import PartnerResource from "../src/modules/partners/partnerResource.model.js";
import User from "../src/modules/users/user.model.js";

const jwtSecret = "partner-workflow-test-secret";
let mongo;
let server;
let serverPort;
let originalResendApiKey;
let originalResendFrom;

const request = ({ path, token, method = "GET", body, headers = {} }) => new Promise((resolve, reject) => {
  const serializedBody = body === undefined ? null : JSON.stringify(body);
  const req = http.request({
    hostname: "127.0.0.1",
    port: serverPort,
    path,
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(serializedBody ? { "Content-Type": "application/json" } : {}),
      ...(serializedBody ? { "Content-Length": Buffer.byteLength(serializedBody) } : {}),
      ...headers
    }
  }, (res) => {
    const chunks = [];
    res.on("data", (chunk) => chunks.push(chunk));
    res.on("end", () => {
      const text = Buffer.concat(chunks).toString();
      resolve({ statusCode: res.statusCode, body: text ? JSON.parse(text) : null });
    });
  });
  req.on("error", reject);
  if (serializedBody) req.write(serializedBody);
  req.end();
});

const createUser = (overrides = {}) => User.create({
  name: overrides.name || "Partner Test",
  email: overrides.email || `partner-${Math.random().toString(36).slice(2)}@example.test`,
  password: "partner-test-password",
  role: overrides.role || "affiliate",
  ...(overrides.partnerStatus ? { partnerStatus: overrides.partnerStatus } : {}),
  ...(overrides.affiliateCode ? { affiliateCode: overrides.affiliateCode } : {}),
  walletBalance: overrides.walletBalance ?? 0,
  totalEarned: overrides.walletBalance ?? 0,
  bankName: overrides.bankName || "",
  accountNumber: overrides.accountNumber || "",
  accountName: overrides.accountName || "",
  paymentDetails: {
    bankName: overrides.bankName || "",
    accountNumber: overrides.accountNumber || "",
    accountName: overrides.accountName || ""
  }
});

const authToken = (user) => jwt.sign({ id: user._id.toString() }, jwtSecret);

describe("partner lifecycle, resources, and payout workflow", { concurrency: false }, () => {
  before(async () => {
    process.env.JWT_SECRET = jwtSecret;
    process.env.JWT_REFRESH_SECRET = jwtSecret;
    originalResendApiKey = process.env.RESEND_API_KEY;
    originalResendFrom = process.env.RESEND_FROM;
    process.env.RESEND_API_KEY = "test-resend-key";
    process.env.RESEND_FROM = "test@example.test";
    mock.method(axios, "post", async () => ({ data: { id: "mock-email-id" } }));
    for (const model of Object.values(mongoose.models)) model.schema.set("autoIndex", false);
    mongo = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
    process.env.MONGO_URI = mongo.getUri("partner_workflow_test");
    await mongoose.connect(process.env.MONGO_URI, { autoIndex: false });
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.once("listening", resolve);
    });
    serverPort = server.address().port;
  });

  beforeEach(async () => {
    await Promise.all(Object.values(mongoose.connection.collections).map((collection) => collection.deleteMany({})));
  });

  after(async () => {
    if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await mongoose.disconnect();
    if (mongo) await mongo.stop();
    mock.restoreAll();
    if (originalResendApiKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = originalResendApiKey;
    if (originalResendFrom === undefined) delete process.env.RESEND_FROM;
    else process.env.RESEND_FROM = originalResendFrom;
  });

  test("public signup stays pending until approval, then creates one active referral code", async () => {
    const signup = await request({
      path: "/api/affiliate-auth/register",
      method: "POST",
      body: { name: "Public Applicant", email: "applicant@example.test", password: "long-password-123" }
    });
    assert.equal(signup.statusCode, 200);
    assert.equal(signup.body.user.partnerStatus, "pending_approval");
    assert.equal(signup.body.user.affiliateCode, "");

    const dashboardBeforeApproval = await request({
      path: "/api/affiliates/dashboard",
      token: signup.body.token
    });
    assert.equal(dashboardBeforeApproval.statusCode, 403);

    const admin = await createUser({ role: "super_admin", email: "admin@example.test" });
    const approval = await request({
      path: `/api/super-admin/partners/${signup.body.user._id}/status`,
      method: "PATCH",
      token: authToken(admin),
      body: { action: "approve" }
    });
    assert.equal(approval.statusCode, 200);
    assert.equal(approval.body.partner.status, "active");
    assert.equal(approval.body.emailSent, true);
    assert.match(approval.body.partner.affiliateCode, /^PUBLI[A-F0-9]{10}$/);

    const repeatApproval = await request({
      path: `/api/super-admin/partners/${signup.body.user._id}/status`,
      method: "PATCH",
      token: authToken(admin),
      body: { action: "approve" }
    });
    assert.equal(repeatApproval.statusCode, 409);

    const stored = await User.findById(signup.body.user._id).lean();
    assert.equal(stored.affiliateCode, approval.body.partner.affiliateCode);
    assert.equal(stored.partnerApprovedBy.toString(), admin._id.toString());
    assert.equal(stored.partnerStatusHistory.length, 1);
    assert.equal(stored.partnerStatusHistory[0].action, "approve");
    assert.equal(stored.partnerStatusHistory[0].actor.toString(), admin._id.toString());
  });

  test("partner invitations are single-use and resources remain access-controlled", async () => {
    const admin = await createUser({ role: "super_admin", email: "resource-admin@example.test" });
    const pending = await createUser({ email: "pending@example.test", partnerStatus: "pending_approval" });
    const invite = await request({
      path: "/api/super-admin/partners/invitations",
      method: "POST",
      token: authToken(admin),
      body: { email: "invited@example.test", name: "Invited Partner" }
    });
    assert.equal(invite.statusCode, 201);
    assert.equal(invite.body.emailSent, true);
    const inviteHash = new URL(invite.body.inviteUrl).hash;
    assert.match(inviteHash, /^#\/affiliate-register\?invite=/);
    const token = new URLSearchParams(inviteHash.split("?")[1]).get("invite");

    const preview = await request({ path: `/api/affiliate-auth/invitations/${token}` });
    assert.equal(preview.statusCode, 200);
    assert.equal(preview.body.invitation.email, "invited@example.test");
    const accepted = await request({
      path: `/api/affiliate-auth/invitations/${token}/accept`,
      method: "POST",
      body: { name: "Invited Partner", password: "invitation-password-123" }
    });
    assert.equal(accepted.statusCode, 200);
    assert.equal(accepted.body.partnerStatus, "pending_approval");
    const duplicateAccept = await request({
      path: `/api/affiliate-auth/invitations/${token}/accept`,
      method: "POST",
      body: { name: "Invited Partner", password: "invitation-password-123" }
    });
    assert.equal(duplicateAccept.statusCode, 404);
    assert.equal(await PartnerInvitation.countDocuments({ status: "accepted" }), 1);

    const expiringInvite = await request({
      path: "/api/super-admin/partners/invitations",
      method: "POST",
      token: authToken(admin),
      body: { email: "expired-invite@example.test", name: "Expired Partner" }
    });
    const expiredHash = new URL(expiringInvite.body.inviteUrl).hash;
    const expiredToken = new URLSearchParams(expiredHash.split("?")[1]).get("invite");
    await PartnerInvitation.updateOne(
      { _id: expiringInvite.body.invitation._id },
      { $set: { expiresAt: new Date(Date.now() - 1000) } }
    );
    assert.equal((await request({ path: `/api/affiliate-auth/invitations/${expiredToken}` })).statusCode, 404);
    assert.equal((await request({
      path: `/api/affiliate-auth/invitations/${expiredToken}/accept`,
      method: "POST",
      body: { name: "Expired Partner", password: "invitation-password-123" }
    })).statusCode, 404);

    const resourcePayload = {
      kind: "training_video",
      title: "Partner overview",
      summary: "Product introduction.",
      category: "Training",
      status: "published",
      sortOrder: 1,
      youtubeUrl: "https://youtu.be/abcdefghijk"
    };
    const invalidResource = await request({
      path: "/api/super-admin/partners/resources",
      method: "POST",
      token: authToken(admin),
      body: { ...resourcePayload, youtubeUrl: "https://example.test/abcdefghijk" }
    });
    assert.equal(invalidResource.statusCode, 400);

    const created = await request({
      path: "/api/super-admin/partners/resources",
      method: "POST",
      token: authToken(admin),
      body: resourcePayload
    });
    assert.equal(created.statusCode, 201);
    assert.equal(created.body.resource.youtubeVideoId, "abcdefghijk");

    const pendingAccess = await request({ path: "/api/partners/resources", token: authToken(pending) });
    assert.equal(pendingAccess.statusCode, 403);
    const nonAdminEdit = await request({
      path: "/api/super-admin/partners/resources",
      method: "POST",
      token: authToken(pending),
      body: resourcePayload
    });
    assert.equal(nonAdminEdit.statusCode, 403);

    const active = await createUser({ partnerStatus: "active", affiliateCode: "ACTIVE123" });
    const published = await request({ path: "/api/partners/resources?kind=training_video", token: authToken(active) });
    assert.equal(published.statusCode, 200);
    assert.equal(published.body.resources.length, 1);
  });

  test("suspending a partner blocks portal access and referral clicks without deleting its code", async () => {
    const admin = await createUser({ role: "super_admin", email: "suspension-admin@example.test" });
    const partner = await createUser({ partnerStatus: "active", affiliateCode: "KEEP123" });
    const suspended = await request({
      path: `/api/super-admin/partners/${partner._id}/status`,
      method: "PATCH",
      token: authToken(admin),
      body: { action: "suspend", note: "Policy review" }
    });
    assert.equal(suspended.statusCode, 200);
    assert.equal(suspended.body.partner.status, "suspended");
    assert.equal(suspended.body.partner.affiliateCode, "");

    const dashboard = await request({ path: "/api/affiliates/dashboard", token: authToken(partner) });
    assert.equal(dashboard.statusCode, 403);
    const click = await request({
      path: "/api/affiliates/track-click",
      method: "POST",
      body: { affiliateCode: "KEEP123" }
    });
    assert.equal(click.statusCode, 404);
    const stored = await User.findById(partner._id).lean();
    assert.equal(stored.affiliateCode, "KEEP123");
    assert.equal(stored.partnerSuspendedBy.toString(), admin._id.toString());
    assert.equal(stored.partnerStatusHistory[0].reason, "Policy review");

    const reactivated = await request({
      path: `/api/super-admin/partners/${partner._id}/status`,
      method: "PATCH",
      token: authToken(admin),
      body: { action: "reactivate" }
    });
    assert.equal(reactivated.statusCode, 200);
    assert.equal(reactivated.body.partner.status, "active");
    assert.equal(reactivated.body.partner.affiliateCode, "KEEP123");
    const restoredDashboard = await request({ path: "/api/affiliates/dashboard", token: authToken(partner) });
    assert.equal(restoredDashboard.statusCode, 200);
    const updated = await User.findById(partner._id).lean();
    assert.equal(updated.partnerStatusHistory.length, 2);
    assert.equal(updated.partnerStatusHistory[1].action, "reactivate");
    assert.equal(updated.partnerReactivatedBy.toString(), admin._id.toString());
  });

  test("rejection requires a reason, records the reviewer, and keeps partner access blocked", async () => {
    const admin = await createUser({ role: "super_admin", email: "reject-partner-admin@example.test" });
    const partner = await createUser({ partnerStatus: "pending_approval" });

    const missingReason = await request({
      path: `/api/super-admin/partners/${partner._id}/status`,
      method: "PATCH",
      token: authToken(admin),
      body: { action: "reject" }
    });
    assert.equal(missingReason.statusCode, 400);

    const rejected = await request({
      path: `/api/super-admin/partners/${partner._id}/status`,
      method: "PATCH",
      token: authToken(admin),
      body: { action: "reject", note: "Application details were incomplete." }
    });
    assert.equal(rejected.statusCode, 200);
    assert.equal(rejected.body.emailSent, true);
    assert.equal(rejected.body.partner.status, "rejected");
    assert.equal(rejected.body.partner.affiliateCode, "");
    const dashboard = await request({ path: "/api/affiliates/dashboard", token: authToken(partner) });
    assert.equal(dashboard.statusCode, 403);

    const stored = await User.findById(partner._id).lean();
    assert.equal(stored.partnerRejectedBy.toString(), admin._id.toString());
    assert.equal(stored.partnerStatusHistory.length, 1);
    assert.equal(stored.partnerStatusHistory[0].reason, "Application details were incomplete.");
  });

  test("parallel payout requests reserve funds; payment requires a transfer reference and settles once", async () => {
    const admin = await createUser({ role: "super_admin", email: "payout-admin@example.test" });
    const partner = await createUser({
      partnerStatus: "active",
      affiliateCode: "PAYOUT123",
      walletBalance: 1000,
      bankName: "Example Bank",
      accountNumber: "1234567890",
      accountName: "Partner Test"
    });
    const token = authToken(partner);
    const [first, second] = await Promise.all([
      request({ path: "/api/affiliates/payouts", method: "POST", token, body: { amount: 700, requestKey: "request-key-one" } }),
      request({ path: "/api/affiliates/payouts", method: "POST", token, body: { amount: 700, requestKey: "request-key-two" } })
    ]);
    assert.deepEqual([first.statusCode, second.statusCode].sort(), [201, 400]);
    assert.equal(await PayoutRequest.countDocuments({ partnerId: partner._id }), 1);
    const accepted = first.statusCode === 201 ? first : second;
    const payoutId = accepted.body.payout._id;
    const reservedUser = await User.findById(partner._id).lean();
    assert.equal(reservedUser.reservedPayoutBalance, 700);

    const retry = await request({
      path: "/api/affiliates/payouts",
      method: "POST",
      token,
      body: { amount: 700, requestKey: accepted.body.payout.requestKey }
    });
    assert.equal(retry.statusCode, 200);
    assert.equal(await PayoutRequest.countDocuments({ partnerId: partner._id }), 1);

    const processing = await request({
      path: `/api/admin/payout-requests/${payoutId}/approve`,
      method: "PUT",
      token: authToken(admin),
      body: { note: "Transfer queued" }
    });
    assert.equal(processing.statusCode, 200);
    assert.equal(processing.body.payout.status, "processing");
    const missingReference = await request({
      path: `/api/admin/payouts/${payoutId}/settle`,
      method: "POST",
      token: authToken(admin),
      body: {}
    });
    assert.equal(missingReference.statusCode, 400);

    const settled = await request({
      path: `/api/admin/payouts/${payoutId}/settle`,
      method: "POST",
      token: authToken(admin),
      body: { transferReference: "BANK-TRANSFER-001" }
    });
    assert.equal(settled.statusCode, 200);
    assert.equal(settled.body.payout.status, "paid");
    const duplicateSettlement = await request({
      path: `/api/admin/payouts/${payoutId}/settle`,
      method: "POST",
      token: authToken(admin),
      body: { transferReference: "BANK-TRANSFER-001" }
    });
    assert.equal(duplicateSettlement.statusCode, 409);

    const updatedUser = await User.findById(partner._id).lean();
    const history = await WithdrawalHistory.findOne({ payoutRequestId: payoutId }).lean();
    assert.equal(updatedUser.walletBalance, 300);
    assert.equal(updatedUser.reservedPayoutBalance, 0);
    assert.equal(history.status, "Paid");
    assert.equal(history.transferReference, "BANK-TRANSFER-001");
    assert.equal(history.processedBy.toString(), admin._id.toString());
  });

  test("rejecting a payout records a reason and releases reserved funds", async () => {
    const admin = await createUser({ role: "super_admin", email: "reject-admin@example.test" });
    const partner = await createUser({
      partnerStatus: "active",
      affiliateCode: "REJECT123",
      walletBalance: 500,
      bankName: "Example Bank",
      accountNumber: "9876543210",
      accountName: "Partner Test"
    });
    const created = await request({
      path: "/api/affiliates/payouts",
      method: "POST",
      token: authToken(partner),
      body: { amount: 250, requestKey: "reject-request" }
    });
    assert.equal(created.statusCode, 201);

    const rejected = await request({
      path: `/api/admin/payout-requests/${created.body.payout._id}/reject`,
      method: "PUT",
      token: authToken(admin),
      body: { note: "Bank details require correction." }
    });
    assert.equal(rejected.statusCode, 200);
    assert.equal(rejected.body.payout.status, "rejected");
    const updated = await User.findById(partner._id).lean();
    assert.equal(updated.walletBalance, 500);
    assert.equal(updated.reservedPayoutBalance, 0);
    assert.equal(rejected.body.payout.rejectionNote, "Bank details require correction.");
  });
});
