import test from "node:test";
import assert from "node:assert/strict";
import {
  getPartnerStatus,
  getYouTubeVideoId,
  hashInvitationToken,
  isActivePartner
} from "../src/modules/partners/partner.utils.js";

test("YouTube URLs are restricted to supported hosts and video URL shapes", () => {
  assert.equal(getYouTubeVideoId("https://www.youtube.com/watch?v=abcdefghijk"), "abcdefghijk");
  assert.equal(getYouTubeVideoId("https://youtu.be/abcdefghijk"), "abcdefghijk");
  assert.equal(getYouTubeVideoId("https://youtube.com/shorts/abcdefghijk"), "abcdefghijk");
  assert.equal(getYouTubeVideoId("https://youtu.be/abcdefghijk/extra"), null);
  assert.equal(getYouTubeVideoId("https://youtube.com.evil.example/watch?v=abcdefghijk"), null);
  assert.equal(getYouTubeVideoId("https://example.test/abcdefghijk"), null);
  assert.equal(getYouTubeVideoId("not-a-url"), null);
});

test("legacy partners remain active, while explicit non-active lifecycle states are gated", () => {
  assert.equal(getPartnerStatus({ affiliateCode: "LEGACY1" }), "active");
  assert.equal(isActivePartner({ affiliateCode: "LEGACY1" }), true);
  assert.equal(isActivePartner({ affiliateCode: "PENDING1", partnerStatus: "pending_approval" }), false);
  assert.equal(isActivePartner({ affiliateCode: "SUSPEND1", partnerStatus: "suspended" }), false);
  assert.equal(isActivePartner({ partnerStatus: "active" }), false);
});

test("invitation token hashes do not store the original bearer token", () => {
  const token = "secret-invitation-token";
  const hash = hashInvitationToken(token);
  assert.notEqual(hash, token);
  assert.equal(hashInvitationToken(token), hash);
});
