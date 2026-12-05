import test from "node:test";
import assert from "node:assert/strict";
import Webinar from "../src/modules/webinars/webinar.model.js";
import WebinarAttendee from "../src/modules/webinars/webinarAttendee.model.js";
import WebinarFollowUpDelivery from "../src/modules/webinars/webinarFollowUpDelivery.model.js";
import { processWebinarPayment } from "../src/modules/webinars/webinar.controller.js";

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
    assert.deepEqual(stoppedDeliveryFilter.status.$in, ["pending", "sending", "failed"]);
  } finally {
    Webinar.findById = originalFindWebinar;
    WebinarAttendee.findOne = originalFindAttendee;
    WebinarAttendee.findOneAndUpdate = originalUpdateAttendee;
    WebinarFollowUpDelivery.updateMany = originalStopFollowUps;
  }
});
