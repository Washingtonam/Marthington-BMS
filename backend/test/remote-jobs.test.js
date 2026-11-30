import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

import {
  buildPublicRemoteJobConfig,
  buildRemoteJobSocialProof,
  getRemoteJobAccess,
  initializeRemoteJobPayment,
  markRemoteJobAccessPaid
} from "../src/modules/remoteJobs/remoteJob.controller.js";
import { RemoteJobAccess, RemoteJobConfig } from "../src/modules/remoteJobs/remoteJob.model.js";

test("remote jobs public config omits Telegram access credentials", () => {
  const config = {
    channelTitle: "Remote Jobs",
    accessFeeNgn: 2500,
    telegramInviteLink: "https://t.me/private-invite",
    telegramBackupHandle: "@private-support",
    socialProofPool: [{ name: "Chinedu", city: "Lagos" }]
  };

  const publicConfig = buildPublicRemoteJobConfig(config);

  assert.equal(publicConfig.channelTitle, "Remote Jobs");
  assert.equal("telegramInviteLink" in publicConfig, false);
  assert.equal("telegramBackupHandle" in publicConfig, false);
  assert.equal("socialProofPool" in publicConfig, false);
  assert.equal(publicConfig.telegramDeliveryConfigured, true);
});

test("remote jobs refuses checkout and reveal when Telegram delivery is not configured", { concurrency: false }, async () => {
  const originalGetSingleton = RemoteJobConfig.getSingleton;
  const config = {
    isActive: true,
    remainingSlots: 15,
    accessFeeNgn: 2500,
    telegramInviteLink: ""
  };
  RemoteJobConfig.getSingleton = async () => config;

  const makeResponse = () => ({
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  });

  try {
    const checkoutResponse = makeResponse();
    await initializeRemoteJobPayment({
      body: { fullName: "Ada Okafor", email: "ada@example.com", whatsappPhone: "08012345678" }
    }, checkoutResponse);
    assert.equal(checkoutResponse.statusCode, 503);
    assert.equal(checkoutResponse.body.message, "Remote jobs Telegram delivery is not configured.");

    const accessResponse = makeResponse();
    await getRemoteJobAccess({ params: { reference: "remote-jobs-test" } }, accessResponse);
    assert.equal(accessResponse.statusCode, 503);
    assert.equal(accessResponse.body.unlocked, false);
    assert.equal(accessResponse.body.deliveryUnavailable, true);
  } finally {
    RemoteJobConfig.getSingleton = originalGetSingleton;
  }
});

test("remote jobs social proof exposes only buyer first names and optional city", () => {
  assert.deepEqual(
    buildRemoteJobSocialProof(
      [
        { fullName: "Ada Okafor", city: "Enugu", email: "private@example.com" },
        { fullName: "Kunle", city: "" }
      ],
      [{ name: "Amaka", city: "Abuja" }]
    ),
    [
      { name: "Ada", city: "Enugu" },
      { name: "Kunle", city: "" },
      { name: "Amaka", city: "Abuja" }
    ]
  );
});

test("remote jobs models define singleton config and unique payment references", () => {
  assert.equal(RemoteJobConfig.schema.path("_id").options.default, "remote_jobs");
  assert.equal(RemoteJobConfig.schema.path("accessFeeNgn").options.default, 2500);
  assert.deepEqual(RemoteJobConfig.schema.path("countdownMode").enumValues, ["none", "evergreen", "deadline"]);
  assert.equal(RemoteJobAccess.schema.path("status").options.default, "PENDING");
  assert.equal(RemoteJobAccess.schema.path("city").options.default, "");
  assert.ok(RemoteJobAccess.schema.indexes().some(
    ([fields, options]) => fields.paymentReference === 1 && options.unique
  ));
});

test("remote jobs payment confirmation decrements a slot only once", { concurrency: false }, async () => {
  const originals = {
    findOneAndUpdate: RemoteJobAccess.findOneAndUpdate,
    findById: RemoteJobAccess.findById,
    getSingleton: RemoteJobConfig.getSingleton,
    findByIdConfig: RemoteJobConfig.findById,
    updateOne: RemoteJobConfig.updateOne,
    startSession: mongoose.startSession
  };
  const access = {
    _id: "access-id",
    status: "PENDING",
    fullName: "Ada Okafor",
    email: "ada@example.com",
    amountNgn: 2500,
    paymentReference: "remote-jobs-test-idempotency"
  };
  const updatedAccess = { ...access, status: "PAID", paidAt: new Date() };
  let firstUpdate = true;
  let slotUpdates = 0;

  RemoteJobAccess.findOneAndUpdate = async () => {
    if (!firstUpdate) return null;
    firstUpdate = false;
    return updatedAccess;
  };
  RemoteJobAccess.findById = async () => updatedAccess;
  RemoteJobConfig.getSingleton = async () => ({
    autoDecrementSlots: true,
    sendEmailReceipt: false
  });
  RemoteJobConfig.findById = async () => ({
    autoDecrementSlots: true,
    sendEmailReceipt: false
  });
  RemoteJobConfig.updateOne = async () => {
    slotUpdates += 1;
    return { modifiedCount: 1 };
  };
  mongoose.startSession = async () => ({
    withTransaction: async (callback) => callback(),
    endSession: async () => {}
  });

  try {
    await markRemoteJobAccessPaid(access);
    await markRemoteJobAccessPaid(access);
    assert.equal(slotUpdates, 1);
    assert.equal(updatedAccess.status, "PAID");
  } finally {
    RemoteJobAccess.findOneAndUpdate = originals.findOneAndUpdate;
    RemoteJobAccess.findById = originals.findById;
    RemoteJobConfig.getSingleton = originals.getSingleton;
    RemoteJobConfig.findById = originals.findByIdConfig;
    RemoteJobConfig.updateOne = originals.updateOne;
    mongoose.startSession = originals.startSession;
  }
});

