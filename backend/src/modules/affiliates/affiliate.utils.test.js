import assert from "node:assert";
import { test } from "node:test";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import User from "../users/user.model.js";
import Business from "../businesses/business.model.js";
import SystemSettings from "../admin/systemSettings.model.js";
import AffiliatePayout from "./affiliatePayout.model.js";
import { creditAffiliate } from "./affiliate.utils.js";

const MONGO_URL = process.env.TEST_MONGO_URL || "mongodb://127.0.0.1:27017/marthington_test";

test("creditAffiliate credits the referring affiliate and creates a payout record", async () => {
  const mongo = await MongoMemoryServer.create();
  try {
    await mongoose.connect(mongo.getUri(), { autoIndex: false });

    const affiliate = await User.create({
      name: "Referral Partner",
      email: "partner@example.com",
      password: "password",
      role: "affiliate",
      affiliateCode: "PARTNER01"
    });

    const business = await Business.create({
      name: "Referred Store",
      address: "Lagos",
      phone: "08011111111",
      industryType: "retail",
      referredBy: "PARTNER01"
    });

    await SystemSettings.create({ globalAffiliateRate: 10 });

    const result = await creditAffiliate(business._id, 150000, null, "paystack-ref-1");

    assert.equal(result.affiliateCode, "PARTNER01");
    assert.equal(result.commissionAmount, 15000);
    assert.equal(result.affiliateRate, 10);

    const duplicateResult = await creditAffiliate(business._id, 150000, null, "paystack-ref-1");
    assert.equal(duplicateResult.alreadyCredited, true);

    const updatedAffiliate = await User.findById(affiliate._id).lean();
    assert.equal(updatedAffiliate.walletBalance, 15000);
    assert.equal(updatedAffiliate.totalEarned, 15000);

    assert.equal(
      await AffiliatePayout.countDocuments({ paymentReference: "paystack-ref-1" }),
      1
    );
  } finally {
    await mongoose.disconnect();
    await mongo.stop();
  }
});
