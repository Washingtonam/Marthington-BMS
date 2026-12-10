import test from "node:test";
import assert from "node:assert/strict";
import Webinar from "../src/modules/webinars/webinar.model.js";
import WebinarAttendee from "../src/modules/webinars/webinarAttendee.model.js";
import WebinarFollowUpDelivery from "../src/modules/webinars/webinarFollowUpDelivery.model.js";
import {
  processWebinarPayment,
  resolveWebinarPaymentReturn,
} from "../src/modules/webinars/webinar.controller.js";

test("payment return waits for webhook reconciliation after provider success", async () => {
  const webinar = {
    _id: "65e9a1f687f2b1d5e0abc001",
    offer: { actionType: "paystack", amountNgn: 2500, destinationUrl: "https://example.com/access" },
  };
  const attendee = {
    _id: "65e9a1f687f2b1d5e0abc002",
    paymentStatus: "pending",
    checkoutReference: "checkout-ref-1",
  };
  let verifyCalls = 0;
  const verify = async () => {
    verifyCalls += 1;
    return {
      reference: "checkout-ref-1",
      status: "success",
      amount: 250000,
      currency: "NGN",
      metadata: {
        type: "webinar_offer",
        webinarId: webinar._id,
        attendeeId: attendee._id,
      },
    };
  };

  const result = await resolveWebinarPaymentReturn({
    webinar,
    attendee,
    reference: "checkout-ref-1",
    verify,
  });

  assert.deepEqual(result, { status: "processing", unlocked: false });
  assert.equal(verifyCalls, 1);
});

test("payment return reports a provider-confirmed unsuccessful checkout without unlocking", async () => {
  const webinar = {
    _id: "65e9a1f687f2b1d5e0abc001",
    offer: { actionType: "paystack", amountNgn: 2500, destinationUrl: "https://example.com/access" },
  };
  const attendee = {
    _id: "65e9a1f687f2b1d5e0abc002",
    paymentStatus: "pending",
    checkoutReference: "checkout-ref-1",
  };

  const result = await resolveWebinarPaymentReturn({
    webinar,
    attendee,
    reference: "checkout-ref-1",
    verify: async () => ({
      reference: "checkout-ref-1",
      status: "abandoned",
      metadata: {
        type: "webinar_offer",
        webinarId: webinar._id,
        attendeeId: attendee._id,
      },
    }),
  });

  assert.deepEqual(result, { status: "failed", unlocked: false });
});

test("payment return never exposes the destination for an unmatched reference", async () => {
  const webinar = {
    _id: "65e9a1f687f2b1d5e0abc001",
    offer: { actionType: "paystack", amountNgn: 2500, destinationUrl: "https://example.com/access" },
  };
  const attendee = {
    _id: "65e9a1f687f2b1d5e0abc002",
    paymentStatus: "pending",
    checkoutReference: "checkout-ref-1",
  };
  let verifyCalls = 0;

  const result = await resolveWebinarPaymentReturn({
    webinar,
    attendee,
    reference: "untrusted-ref",
    verify: async () => { verifyCalls += 1; },
  });

  assert.deepEqual(result, { status: "processing", unlocked: false });
  assert.equal(verifyCalls, 0);
});

test("payment return reveals destination only after webhook reconciliation", async () => {
  const webinar = {
    _id: "65e9a1f687f2b1d5e0abc001",
    offer: { destinationUrl: "https://example.com/access" },
  };

  const result = await resolveWebinarPaymentReturn({
    webinar,
    attendee: { paymentStatus: "paid" },
    reference: "",
    verify: async () => assert.fail("Paid attendees must not need provider verification."),
  });

  assert.deepEqual(result, {
    status: "paid",
    unlocked: true,
    destinationUrl: "https://example.com/access",
  });
});

test("offer payment unlocks only the offer selected at checkout", async () => {
  const webinar = {
    offers: [
      { offerId: "starter", enabled: true, actionType: "paystack", destinationUrl: "https://example.com/starter", amountNgn: 1000 },
      { offerId: "premium", enabled: true, actionType: "paystack", destinationUrl: "https://example.com/premium", amountNgn: 2500 },
    ],
  };
  const attendee = {
    paymentStatus: "paid",
    offerPayments: [{
      offerId: "starter",
      checkoutReference: "starter-ref",
      paystackReference: "starter-ref",
      status: "paid",
    }],
  };

  const unlocked = await resolveWebinarPaymentReturn({
    webinar,
    attendee,
    offerId: "starter",
    reference: "starter-ref",
  });
  const otherOffer = await resolveWebinarPaymentReturn({
    webinar,
    attendee,
    offerId: "premium",
    reference: "starter-ref",
    verify: async () => assert.fail("A reference for another offer must not be verified."),
  });

  assert.deepEqual(unlocked, {
    status: "paid",
    unlocked: true,
    destinationUrl: "https://example.com/starter",
  });
  assert.deepEqual(otherOffer, { status: "processing", unlocked: false });
});

test("webinar payment reconciliation checks amount and currency before unlocking", { concurrency: false }, async () => {
  const originalFindWebinar = Webinar.findById;
  const originalFindAttendee = WebinarAttendee.findOne;
  const originalUpdateAttendee = WebinarAttendee.findOneAndUpdate;
  const originalStopFollowUps = WebinarFollowUpDelivery.updateMany;
  const webinarId = "65e9a1f687f2b1d5e0abc001";
  const attendeeId = "65e9a1f687f2b1d5e0abc002";
  const attendee = {
    _id: attendeeId,
    paymentStatus: "pending",
    paystackReference: "",
  };
  let updatePayload;
  let stoppedDeliveryFilter;

  Webinar.findById = () => ({
    select: async () => ({ offer: { actionType: "paystack", amountNgn: 2500 } }),
  });
  WebinarAttendee.findOne = async () => attendee;
  WebinarAttendee.findOneAndUpdate = async (_filter, update) => {
    updatePayload = update;
    return { ...attendee, ...update.$set };
  };
  WebinarFollowUpDelivery.updateMany = async (filter) => {
    stoppedDeliveryFilter = filter;
    return { modifiedCount: 1 };
  };

  try {
    const data = {
      status: "success",
      reference: "webinar-ref-1",
      currency: "NGN",
      amount: 250000,
      metadata: { type: "webinar_offer", webinarId, attendeeId },
    };
    await assert.rejects(
      processWebinarPayment({ ...data, amount: 100 }),
      /amount or currency/
    );
    assert.equal(updatePayload, undefined);

    const result = await processWebinarPayment(data);
    assert.equal(result.paymentStatus, "paid");
    assert.equal(result.paystackReference, "webinar-ref-1");
    assert.equal(updatePayload.$set.paymentStatus, "paid");
    assert.equal(updatePayload.$set.paystackReference, "webinar-ref-1");
    assert.ok(updatePayload.$set.paidAt instanceof Date);
    assert.equal(stoppedDeliveryFilter.attendeeId, attendeeId);
    assert.equal(stoppedDeliveryFilter.purpose, "promotional");
    assert.deepEqual(stoppedDeliveryFilter.status.$in, ["pending", "pending_review", "sending", "failed"]);
  } finally {
    Webinar.findById = originalFindWebinar;
    WebinarAttendee.findOne = originalFindAttendee;
    WebinarAttendee.findOneAndUpdate = originalUpdateAttendee;
    WebinarFollowUpDelivery.updateMany = originalStopFollowUps;
  }
});

test("duplicate signed webhook delivery is idempotent for the same Paystack reference", { concurrency: false }, async () => {
  const originals = {
    findWebinar: Webinar.findById,
    findAttendee: WebinarAttendee.findOne,
    updateAttendee: WebinarAttendee.findOneAndUpdate,
    stopFollowUps: WebinarFollowUpDelivery.updateMany,
  };
  const webinarId = "65e9a1f687f2b1d5e0abc001";
  const attendeeId = "65e9a1f687f2b1d5e0abc002";
  const attendee = {
    _id: attendeeId,
    paymentStatus: "paid",
    paystackReference: "webinar-ref-1",
  };
  let updateCalls = 0;
  let stopCalls = 0;
  Webinar.findById = () => ({
    select: async () => ({ offer: { actionType: "paystack", amountNgn: 2500 } }),
  });
  WebinarAttendee.findOne = async () => attendee;
  WebinarAttendee.findOneAndUpdate = async () => {
    updateCalls += 1;
    return null;
  };
  WebinarFollowUpDelivery.updateMany = async () => {
    stopCalls += 1;
    return { modifiedCount: 0 };
  };

  try {
    const paymentData = {
      status: "success",
      reference: "webinar-ref-1",
      currency: "NGN",
      amount: 250000,
      metadata: { type: "webinar_offer", webinarId, attendeeId },
    };
    const first = await processWebinarPayment(paymentData);
    const duplicate = await processWebinarPayment(paymentData);

    assert.equal(first.paymentStatus, "paid");
    assert.equal(duplicate.paymentStatus, "paid");
    assert.equal(updateCalls, 0);
    assert.equal(stopCalls, 2);
  } finally {
    Webinar.findById = originals.findWebinar;
    WebinarAttendee.findOne = originals.findAttendee;
    WebinarAttendee.findOneAndUpdate = originals.updateAttendee;
    WebinarFollowUpDelivery.updateMany = originals.stopFollowUps;
  }
});
