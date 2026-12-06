import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import Webinar from "../src/modules/webinars/webinar.model.js";
import WebinarAttendee from "../src/modules/webinars/webinarAttendee.model.js";
import WebinarEmailSuppression from "../src/modules/webinars/webinarEmailSuppression.model.js";
import WebinarFollowUpDelivery from "../src/modules/webinars/webinarFollowUpDelivery.model.js";
import EmailPreference from "../src/modules/admin/emailPreference.model.js";
import User from "../src/modules/users/user.model.js";
import {
  deliverFollowUpDelivery,
  isFollowUpEligible,
} from "../src/modules/webinars/webinarFollowUp.service.js";
import { registerAttendee, verifyAccess } from "../src/modules/webinars/webinar.controller.js";
import {
  listFollowUpContacts,
  unsubscribeWebinarAttendee,
} from "../src/modules/webinars/webinarFollowUp.controller.js";
import {
  createAttendeeToken,
  hashAttendeeToken,
} from "../src/modules/webinars/webinar.utils.js";
import {
  getAttendeeSegment,
  validateFollowUpConfig,
} from "../src/modules/webinars/webinarFollowUp.utils.js";

const webinarId = "65e9a1f687f2b1d5e0abc001";
const attendeeId = "65e9a1f687f2b1d5e0abc002";
const sequenceId = "65e9a1f687f2b1d5e0abc003";
const deliveryId = "65e9a1f687f2b1d5e0abc004";

test("registration consent is explicitly opt-in and unchecked submissions are not consent", { concurrency: false }, async () => {
  const originals = {
    findWebinar: Webinar.findOne,
    findAttendee: WebinarAttendee.findOneAndUpdate,
    findSuppression: WebinarEmailSuppression.findOne,
    updateAttendee: WebinarAttendee.updateOne,
  };
  const consentUpdates = [];
  Webinar.findOne = async () => ({ _id: webinarId, offer: { enabled: false } });
  WebinarAttendee.findOneAndUpdate = () => ({
    select: async () => ({ _id: attendeeId, createdAt: new Date("2026-01-01T00:00:00Z") }),
  });
  WebinarEmailSuppression.findOne = () => ({ lean: async () => null });
  WebinarAttendee.updateOne = async (_filter, update) => { consentUpdates.push(update); };
  const response = {
    statusCode: 0,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.payload = payload; return this; },
  };

  try {
    await registerAttendee({
      params: { slug: "briefing" },
      body: {
        fullName: "Ada Okafor",
        email: "ada@example.com",
        whatsapp: "+2348000000000",
        promotionalConsent: false,
      },
    }, response);
    assert.equal(response.statusCode, 201);
    assert.equal(consentUpdates.length, 0);

    await registerAttendee({
      params: { slug: "briefing" },
      body: {
        fullName: "Ada Okafor",
        email: "ada@example.com",
        whatsapp: "+2348000000000",
        promotionalConsent: true,
      },
    }, response);
    assert.equal(consentUpdates.length, 1);
    assert.equal(consentUpdates[0].$set.promotionalConsent, true);
    assert.ok(consentUpdates[0].$set.promotionalConsentAt instanceof Date);
  } finally {
    Webinar.findOne = originals.findWebinar;
    WebinarAttendee.findOneAndUpdate = originals.findAttendee;
    WebinarEmailSuppression.findOne = originals.findSuppression;
    WebinarAttendee.updateOne = originals.updateAttendee;
  }
});

test("attendee segments advance with activity and enforce consent and payment eligibility", () => {
  const attendee = { paymentStatus: "pending" };
  assert.equal(getAttendeeSegment(attendee), "registered_not_started");
  attendee.sessionStartedAt = new Date();
  assert.equal(getAttendeeSegment(attendee), "started_not_completed");
  attendee.sessionCompletedAt = new Date();
  assert.equal(getAttendeeSegment(attendee), "completed_unpaid");
  attendee.checkoutStartedAt = new Date();
  assert.equal(getAttendeeSegment(attendee), "checkout_started_unpaid");

  const sequence = { enabled: true, segment: "checkout_started_unpaid", purpose: "promotional" };
  const delivery = { segment: sequence.segment, purpose: sequence.purpose };
  const webinar = { isActive: true };
  assert.equal(isFollowUpEligible({ sequence, delivery, attendee, webinar }).reason, "no_consent");
  attendee.promotionalConsent = true;
  attendee.promotionalConsentAt = new Date();
  assert.equal(isFollowUpEligible({ sequence, delivery, attendee, webinar, userOptedOut: true }).reason, "user_opted_out");
  attendee.promotionalUnsubscribedAt = new Date();
  assert.equal(isFollowUpEligible({ sequence, delivery, attendee, webinar }).reason, "unsubscribed");
  attendee.paymentStatus = "paid";
  assert.equal(getAttendeeSegment(attendee), "paid");
  assert.equal(isFollowUpEligible({ sequence, delivery, attendee, webinar }).reason, "segment_changed");
  assert.match(validateFollowUpConfig({
    purpose: "promotional",
    delayMinutes: 0,
    subject: "Paid",
    messageTemplate: "Thanks",
  }, "paid").error, /operational/);
});

test("follow-up configuration supports ordered steps and validates each step and delivery mode", () => {
  const result = validateFollowUpConfig({
    enabled: true,
    purpose: "promotional",
    deliveryMode: "manual_review",
    steps: [
      { stepId: "welcome", delayMinutes: 10, subject: "Welcome", messageTemplate: "Hi {{attendeeName}}" },
      { stepId: "reminder", delayMinutes: 1440, subject: "Reminder", messageTemplate: "Return to {{webinarTitle}}" },
    ],
  }, "registered_not_started");

  assert.equal(result.error, undefined);
  assert.equal(result.value.deliveryMode, "manual_review");
  assert.deepEqual(result.value.steps.map((step) => step.stepId), ["welcome", "reminder"]);
  assert.equal(result.value.subject, "Welcome");
  assert.match(validateFollowUpConfig({
    purpose: "promotional",
    steps: [
      { stepId: "same", delayMinutes: 0, subject: "One", messageTemplate: "One" },
      { stepId: "same", delayMinutes: 0, subject: "Two", messageTemplate: "Two" },
    ],
  }, "registered_not_started").error, /unique valid step ID/);
});

test("return-page verification cannot mark an attendee paid without webhook reconciliation", { concurrency: false }, async () => {
  const originals = {
    findWebinar: Webinar.findOne,
    findAttendee: WebinarAttendee.findOne,
  };
  const attendeeToken = createAttendeeToken();
  const attendee = {
    _id: attendeeId,
    webinarId,
    attendeeTokenHash: hashAttendeeToken(attendeeToken),
    paymentStatus: "pending",
  };
  Webinar.findOne = async () => ({
    _id: webinarId,
    offer: { enabled: true, actionType: "paystack", destinationUrl: "https://example.com/access" },
  });
  WebinarAttendee.findOne = () => ({ select: async () => attendee });
  const response = {
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.payload = payload; return this; },
  };

  try {
    await verifyAccess({
      params: { slug: "briefing", attendeeId },
      headers: { "x-webinar-attendee-token": attendeeToken },
      query: { reference: "valid-looking-reference" },
    }, response);
    assert.deepEqual(response.payload, { status: "processing", unlocked: false });
    assert.equal(attendee.paymentStatus, "pending");
  } finally {
    Webinar.findOne = originals.findWebinar;
    WebinarAttendee.findOne = originals.findAttendee;
  }
});

test("delivery retries failures with backoff and prevents a second send after success", { concurrency: false }, async () => {
  const now = new Date("2026-01-01T00:00:00Z");
  const state = {
    _id: deliveryId,
    webinarId,
    sequenceId,
    attendeeId,
    segment: "registered_not_started",
    purpose: "promotional",
    recipientEmail: "ada@example.com",
    recipientName: "Ada",
    status: "pending",
    attempts: 0,
    nextAttemptAt: now,
  };
  const attendee = {
    _id: attendeeId,
    webinarId,
    fullName: "Ada",
    email: "ada@example.com",
    paymentStatus: "pending",
    promotionalConsent: true,
    promotionalConsentAt: now,
    createdAt: now,
  };
  const sequence = {
    _id: sequenceId,
    segment: "registered_not_started",
    purpose: "promotional",
    enabled: true,
    subject: "Hello {{attendeeName}}",
    messageTemplate: "Join {{webinarTitle}}",
  };
  const webinar = { _id: webinarId, title: "Partner briefing", slug: "partner-briefing", isActive: true };
  const models = {
    Webinar: { findById: async () => webinar },
    WebinarAttendee: { findById: async () => attendee, updateOne: async () => ({ modifiedCount: 1 }) },
    WebinarFollowUpSequence: { findById: async () => sequence },
    WebinarFollowUpDelivery: {
      async findOneAndUpdate(filter, update) {
        if (state.status !== filter.status || state.nextAttemptAt > filter.nextAttemptAt.$lte) return null;
        state.status = update.$set.status;
        state.lockedAt = update.$set.lockedAt;
        state.attempts += update.$inc.attempts;
        return { ...state };
      },
      async updateOne(filter, update) {
        if (state.status !== filter.status) return { modifiedCount: 0 };
        Object.assign(state, update.$set);
        if (update.$inc?.attempts) state.attempts += update.$inc.attempts;
        return { modifiedCount: 1 };
      },
    },
  };
  let sends = 0;
  const sendEmail = async (payload) => {
    sends += 1;
    if (sends === 1) throw new Error("Temporary SMTP issue");
    assert.equal(payload.subject, "Hello Ada");
    assert.equal(payload.bodyText, "Join Partner briefing");
    assert.equal(payload.purpose, "promotional");
  };
  const env = {
    JWT_SECRET: "test-webinar-follow-up-secret",
    FRONTEND_URL: "https://bms.example",
    PUBLIC_API_URL: "https://api.example",
  };

  const first = await deliverFollowUpDelivery(deliveryId, {
    now,
    models,
    sendEmail,
    isUserOptedOut: async () => false,
    getRecentSend: async () => null,
    env,
  });
  assert.equal(first.status, "retrying");
  assert.equal(state.status, "pending");
  assert.equal(state.attempts, 1);
  assert.equal(state.nextAttemptAt.getTime(), now.getTime() + 5 * 60 * 1000);

  const retryAt = state.nextAttemptAt;
  const second = await deliverFollowUpDelivery(deliveryId, {
    now: retryAt,
    models,
    sendEmail,
    isUserOptedOut: async () => false,
    getRecentSend: async () => null,
    env,
  });
  assert.equal(second.status, "sent");
  assert.equal(state.status, "sent");
  assert.equal(state.attempts, 2);

  const duplicate = await deliverFollowUpDelivery(deliveryId, {
    now: new Date(retryAt.getTime() + 60_000),
    models,
    sendEmail,
    isUserOptedOut: async () => false,
    getRecentSend: async () => null,
    env,
  });
  assert.equal(duplicate.status, "not_claimed");
  assert.equal(sends, 2);
});

test("later sequence emails wait for earlier steps to be delivered", { concurrency: false }, async () => {
  const now = new Date("2026-01-01T00:00:00Z");
  const state = {
    _id: deliveryId,
    webinarId,
    sequenceId,
    attendeeId,
    stepId: "reminder",
    segment: "registered_not_started",
    purpose: "promotional",
    recipientEmail: "ada@example.com",
    status: "pending",
    attempts: 0,
    nextAttemptAt: now,
  };
  const attendee = {
    _id: attendeeId,
    fullName: "Ada",
    email: "ada@example.com",
    paymentStatus: "pending",
    promotionalConsent: true,
    promotionalConsentAt: now,
    createdAt: now,
  };
  const sequence = {
    _id: sequenceId,
    segment: "registered_not_started",
    purpose: "promotional",
    enabled: true,
    steps: [
      { stepId: "welcome", delayMinutes: 0, subject: "Welcome", messageTemplate: "Hello" },
      { stepId: "reminder", delayMinutes: 10, subject: "Reminder", messageTemplate: "Come back" },
    ],
  };
  const models = {
    Webinar: { findById: async () => ({ _id: webinarId, isActive: true, slug: "briefing" }) },
    WebinarAttendee: { findById: async () => attendee },
    WebinarFollowUpSequence: { findById: async () => sequence },
    WebinarFollowUpDelivery: {
      async findOneAndUpdate(filter, update) {
        assert.equal(filter.status, "pending");
        state.status = update.$set.status;
        state.attempts += update.$inc.attempts;
        return { ...state };
      },
      find() {
        return {
          select() {
            return {
              lean: async () => [{ stepId: "welcome", status: "pending" }],
            };
          },
        };
      },
      async updateOne(_filter, update) {
        Object.assign(state, update.$set);
        state.attempts += update.$inc?.attempts || 0;
        return { modifiedCount: 1 };
      },
    },
  };
  let sends = 0;

  const result = await deliverFollowUpDelivery(deliveryId, {
    now,
    models,
    sendEmail: async () => { sends += 1; },
    isUserOptedOut: async () => false,
    getRecentSend: async () => null,
    env: { JWT_SECRET: "test-secret", FRONTEND_URL: "https://bms.example" },
  });

  assert.deepEqual(result, { status: "deferred", reason: "previous_step_not_sent" });
  assert.equal(state.status, "pending");
  assert.equal(state.attempts, 0);
  assert.equal(sends, 0);
});

test("manual-review deliveries are not sent before an admin approves them", { concurrency: false }, async () => {
  const state = {
    _id: deliveryId,
    status: "pending_review",
    nextAttemptAt: new Date("2026-01-01T00:00:00Z"),
  };
  let sendCalls = 0;
  let claimFilter;
  const result = await deliverFollowUpDelivery(deliveryId, {
    now: new Date("2026-01-01T00:00:00Z"),
    models: {
      WebinarFollowUpDelivery: {
        async findOneAndUpdate(filter) {
          claimFilter = filter;
          return state.status === filter.status ? { ...state } : null;
        },
      },
    },
    sendEmail: async () => { sendCalls += 1; },
  });

  assert.deepEqual(result, { status: "not_claimed" });
  assert.equal(claimFilter.status, "pending");
  assert.equal(state.status, "pending_review");
  assert.equal(sendCalls, 0);
});

test("delivery rechecks payment status immediately before promotional send", { concurrency: false }, async () => {
  const now = new Date("2026-01-01T00:00:00Z");
  const state = {
    _id: deliveryId,
    webinarId,
    sequenceId,
    attendeeId,
    segment: "completed_unpaid",
    purpose: "promotional",
    status: "pending",
    attempts: 0,
    nextAttemptAt: now,
  };
  const attendee = {
    _id: attendeeId,
    email: "ada@example.com",
    paymentStatus: "paid",
    paidAt: now,
    promotionalConsent: true,
    promotionalConsentAt: now,
    sessionCompletedAt: now,
  };
  let sendCalls = 0;
  const models = {
    Webinar: { findById: async () => ({ _id: webinarId, isActive: true }) },
    WebinarAttendee: { findById: async () => attendee },
    WebinarFollowUpSequence: {
      findById: async () => ({
        _id: sequenceId,
        enabled: true,
        segment: "completed_unpaid",
        purpose: "promotional",
      }),
    },
    WebinarFollowUpDelivery: {
      async findOneAndUpdate(filter, update) {
        if (state.status !== filter.status) return null;
        Object.assign(state, update.$set);
        state.attempts += update.$inc.attempts;
        return { ...state };
      },
      async updateOne(_filter, update) {
        Object.assign(state, update.$set);
        return { modifiedCount: 1 };
      },
    },
  };

  const result = await deliverFollowUpDelivery(deliveryId, {
    now,
    models,
    sendEmail: async () => { sendCalls += 1; },
    isUserOptedOut: async () => false,
  });

  assert.deepEqual(result, { status: "skipped", reason: "segment_changed" });
  assert.equal(state.status, "skipped");
  assert.equal(state.skipReason, "segment_changed");
  assert.equal(sendCalls, 0);
});

test("protected follow-up contacts include paginated email and eligibility reason", { concurrency: false }, async () => {
  const originals = {
    findWebinar: Webinar.findById,
    aggregateAttendees: WebinarAttendee.aggregate,
    findSuppression: WebinarEmailSuppression.find,
    findUsers: User.find,
    findPreferences: EmailPreference.find,
  };
  let attendeePipeline;
  Webinar.findById = () => ({ lean: async () => ({ _id: webinarId, isActive: true }) });
  WebinarAttendee.aggregate = async (pipeline) => {
    attendeePipeline = pipeline;
    return [{
      attendees: [{
        _id: attendeeId,
        fullName: "Ada Okafor",
        email: "ada@example.com",
        whatsapp: "+2348000000000",
        promotionalConsent: false,
        promotionalUnsubscribedAt: null,
        paymentStatus: "pending",
      }],
      total: [{ count: 3 }],
    }];
  };
  const emptyList = () => ({ select: () => ({ lean: async () => [] }) });
  WebinarEmailSuppression.find = emptyList;
  User.find = emptyList;
  EmailPreference.find = emptyList;
  const response = {
    json(payload) { this.payload = payload; return this; },
  };

  try {
    await listFollowUpContacts({
      params: { id: webinarId, segment: "registered_not_started" },
      query: { page: "2", limit: "1" },
    }, response);
    const facet = attendeePipeline.find((stage) => stage.$facet)?.$facet;

    assert.equal(facet.attendees[0].$skip, 1);
    assert.equal(facet.attendees[1].$limit, 1);
    assert.equal(response.payload.total, 3);
    assert.equal(response.payload.page, 2);
    assert.equal(response.payload.pageSize, 1);
    assert.equal(response.payload.attendees[0].email, "ada@example.com");
    assert.equal(response.payload.attendees[0].sendEligible, false);
    assert.match(response.payload.attendees[0].eligibilityReason, /No promotional consent/);
  } finally {
    Webinar.findById = originals.findWebinar;
    WebinarAttendee.aggregate = originals.aggregateAttendees;
    WebinarEmailSuppression.find = originals.findSuppression;
    User.find = originals.findUsers;
    EmailPreference.find = originals.findPreferences;
  }
});

test("unsubscribe requires a signed token, creates global suppression, and cancels queued promotions", { concurrency: false }, async () => {
  const originalSecret = process.env.JWT_SECRET;
  const originals = {
    updateAttendee: WebinarAttendee.findOneAndUpdate,
    findAttendee: WebinarAttendee.findOne,
    upsertSuppression: WebinarEmailSuppression.findOneAndUpdate,
    updateDeliveries: WebinarFollowUpDelivery.updateMany,
  };
  process.env.JWT_SECRET = "test-webinar-unsubscribe-secret";
  const attendee = { _id: attendeeId, email: "ada@example.com" };
  let suppressionUpdate;
  let deliveryFilter;
  WebinarAttendee.findOneAndUpdate = () => ({ select: async () => attendee });
  WebinarAttendee.findOne = () => ({ select: async () => attendee });
  WebinarEmailSuppression.findOneAndUpdate = async (filter, update) => {
    suppressionUpdate = { filter, update };
    return {};
  };
  WebinarFollowUpDelivery.updateMany = async (filter) => {
    deliveryFilter = filter;
    return { modifiedCount: 1 };
  };
  const token = jwt.sign({
    attendeeId,
    webinarId,
    purpose: "webinar-unsubscribe",
  }, process.env.JWT_SECRET, { expiresIn: "10m" });
  const response = {
    type() { return this; },
    send(body) { this.body = body; return this; },
    status(code) { this.statusCode = code; return this; },
  };

  try {
    await unsubscribeWebinarAttendee({ body: { token } }, response);
    assert.match(response.body, /You are unsubscribed/);
    assert.equal(suppressionUpdate.filter.email, "ada@example.com");
    assert.equal(deliveryFilter.recipientEmail, "ada@example.com");
    assert.equal(deliveryFilter.purpose, "promotional");
    assert.deepEqual(deliveryFilter.status.$in, ["pending", "pending_review", "sending", "failed"]);
  } finally {
    process.env.JWT_SECRET = originalSecret;
    WebinarAttendee.findOneAndUpdate = originals.updateAttendee;
    WebinarAttendee.findOne = originals.findAttendee;
    WebinarEmailSuppression.findOneAndUpdate = originals.upsertSuppression;
    WebinarFollowUpDelivery.updateMany = originals.updateDeliveries;
  }
});
