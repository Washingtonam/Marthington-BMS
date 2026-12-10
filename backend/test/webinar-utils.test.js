import test from "node:test";
import assert from "node:assert/strict";
import {
  createAttendeeToken,
  hashAttendeeToken,
  isCloudinaryImageUrl,
  isCloudinaryVideoUrl,
  isValidHttpUrl,
  slugifyWebinar,
  toPublicWebinar,
} from "../src/modules/webinars/webinar.utils.js";

test("webinar slugs normalize unicode and whitespace into URL-safe values", () => {
  assert.equal(slugifyWebinar("  Marthington: Live Briefing!  "), "marthington-live-briefing");
  assert.equal(slugifyWebinar(""), "");
});

test("public Paystack webinar metadata never contains the gated destination", () => {
  const publicWebinar = toPublicWebinar({
    title: "Partner briefing",
    offer: {
      actionType: "paystack",
      destinationUrl: "https://t.me/private-invite",
    },
  });
  assert.equal(Object.hasOwn(publicWebinar.offer, "destinationUrl"), false);
});

test("public webinar metadata preserves multiple offers without exposing Paystack destinations", () => {
  const publicWebinar = toPublicWebinar({
    offers: [
      { offerId: "starter", actionType: "paystack", destinationUrl: "https://example.com/starter" },
      { offerId: "premium", actionType: "external_link", destinationUrl: "https://example.com/premium" },
    ],
  });
  assert.equal(Object.hasOwn(publicWebinar.offers[0], "destinationUrl"), false);
  assert.equal(publicWebinar.offers[1].destinationUrl, "https://example.com/premium");
});

test("public direct-link offers retain their configured destination", () => {
  const publicWebinar = toPublicWebinar({
    offer: {
      actionType: "external_link",
      destinationUrl: "https://example.com/join",
    },
  });
  assert.equal(publicWebinar.offer.destinationUrl, "https://example.com/join");
});

test("attendee access tokens are random and stored as one-way hashes", () => {
  const first = createAttendeeToken();
  const second = createAttendeeToken();
  assert.notEqual(first, second);
  assert.notEqual(hashAttendeeToken(first), first);
  assert.equal(hashAttendeeToken(first).length, 64);
});

test("webinar video URLs must be HTTPS Cloudinary video assets", () => {
  assert.equal(isCloudinaryVideoUrl("https://res.cloudinary.com/demo/video/upload/training.webm"), true);
  assert.equal(isCloudinaryVideoUrl("http://res.cloudinary.com/demo/video/upload/training.mp4"), false);
  assert.equal(isCloudinaryVideoUrl("https://example.com/video.mp4"), false);
});

test("webinar cover image URLs accept only HTTPS Cloudinary image assets", () => {
  assert.equal(isCloudinaryImageUrl("https://res.cloudinary.com/demo/image/upload/cover.webp"), true);
  assert.equal(isCloudinaryImageUrl("http://res.cloudinary.com/demo/image/upload/cover.png"), false);
  assert.equal(isCloudinaryImageUrl("https://example.com/cover.png"), false);
});

test("offer destination accepts only HTTP(S) URLs", () => {
  assert.equal(isValidHttpUrl("https://wa.me/2348000000000"), true);
  assert.equal(isValidHttpUrl("javascript:alert(1)"), false);
});
