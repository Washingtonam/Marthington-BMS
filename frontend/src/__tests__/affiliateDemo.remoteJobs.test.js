// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import { requestAffiliateDemo } from "../api/affiliateDemo.js";

describe("Remote Jobs in affiliate demo mode", () => {
  it("serves a safe preview and never starts real Paystack payments", async () => {
    const config = await requestAffiliateDemo("/remote-jobs/public-config");

    expect(config.demoMode).toBe(true);
    expect(config.telegramDeliveryConfigured).toBe(true);
    expect(config.telegramInviteLink).toBeUndefined();
    expect(await requestAffiliateDemo("/remote-jobs/verify-payment", { method: "POST" }))
      .toMatchObject({ paid: false, demoMode: true });

    await expect(requestAffiliateDemo("/remote-jobs/initialize-payment", {
      method: "POST",
      body: JSON.stringify({ fullName: "Ada Okafor" })
    })).rejects.toThrow("No live payment was initiated.");
  });
});
