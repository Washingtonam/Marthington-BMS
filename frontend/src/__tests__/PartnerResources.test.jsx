import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import PartnerTrainingVideos from "../pages/PartnerTrainingVideos.jsx";
import PartnerMarketingMaterials from "../pages/PartnerMarketingMaterials.jsx";
import PartnerWithdrawals from "../pages/PartnerWithdrawals.jsx";

vi.mock("../api/partnerCenter.js", () => ({
  getPartnerResources: vi.fn()
}));
vi.mock("../api/affiliates.js", () => ({
  getPartnerApplicationStatus: vi.fn(),
  getAffiliateDashboard: vi.fn(),
  requestPayout: vi.fn()
}));
vi.mock("../context/AuthContext.jsx", () => ({
  useAuth: () => ({ user: { name: "Ada Partner" } })
}));
vi.mock("qrcode.react", () => ({
  QRCodeSVG: ({ value, includeMargin, ...props }) => <svg data-testid="qr" data-value={value} {...props} />
}));

import { getPartnerApplicationStatus, getAffiliateDashboard } from "../api/affiliates.js";
import { getPartnerResources } from "../api/partnerCenter.js";

describe("partner resource and payout pages", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("embeds validated training videos on the privacy-enhanced host and provides the YouTube source link", async () => {
    getPartnerResources.mockResolvedValue({
      resources: [{
        _id: "video-1",
        title: "Partner overview",
        summary: "BMS basics",
        category: "Training",
        youtubeVideoId: "abcdefghijk",
        updatedAt: "2026-03-01T00:00:00.000Z"
      }]
    });

    render(<PartnerTrainingVideos />);

    const frame = await screen.findByTitle("Partner overview");
    expect(frame.getAttribute("src")).toBe("https://www.youtube-nocookie.com/embed/abcdefghijk?rel=0");
    expect(frame.getAttribute("src")).not.toContain("autoplay");
    expect(screen.getByRole("link", { name: "Watch on YouTube" }).getAttribute("href")).toBe("https://www.youtube.com/watch?v=abcdefghijk");
  });

  it("does not turn a training-resource load failure into an empty-library state", async () => {
    getPartnerResources.mockRejectedValue(new Error("Resource service unavailable"));

    render(<PartnerTrainingVideos />);

    expect((await screen.findByRole("alert")).textContent).toContain("Resource service unavailable");
    expect(screen.queryByText("No approved training materials have been published yet. Please check back later.")).toBeNull();
  });

  it("uses the same personalized referral URL as the visible destination and QR code", async () => {
    getPartnerResources.mockResolvedValue({
      resources: [{
        _id: "flyer-1",
        title: "Launch flyer",
        summary: "Approved launch copy",
        category: "Campaign",
        publishedAt: "2026-03-01T00:00:00.000Z",
        flyer: {
          headline: "Manage your business",
          body: "A single workspace for your team.",
          callToAction: "Start today",
          backgroundColor: "#0f172a",
          accentColor: "#10b981",
          backgroundImageUrl: ""
        }
      }]
    });
    getPartnerApplicationStatus.mockResolvedValue({ status: "active", affiliateCode: "ADA123" });

    render(<PartnerMarketingMaterials />);

    const referralUrl = `${window.location.origin}/#/register?ref=ADA123`;
    await screen.findByRole("button", { name: "Download personalized PNG" });
    expect(screen.getAllByText(referralUrl)).toHaveLength(2);
    expect(screen.getByTestId("qr").getAttribute("data-value")).toBe(referralUrl);
    expect(screen.getByText("Ada Partner")).toBeTruthy();
  });

  it("surfaces payout loading failures instead of showing an empty success state", async () => {
    getAffiliateDashboard.mockRejectedValue(new Error("Service temporarily unavailable"));

    render(<PartnerWithdrawals />);

    expect((await screen.findByRole("alert")).textContent).toContain("Service temporarily unavailable");
    expect(screen.queryByText("No payout requests yet.")).toBeNull();
  });
});
