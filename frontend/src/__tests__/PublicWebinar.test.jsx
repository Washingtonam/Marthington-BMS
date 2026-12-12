// @vitest-environment jsdom

import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import PublicWebinar from "../pages/PublicWebinar.jsx";

const api = vi.hoisted(() => ({
  getPublicWebinar: vi.fn(),
  registerWebinarAttendee: vi.fn(),
  recordWebinarActivity: vi.fn(),
  webinarHeartbeat: vi.fn(),
  verifyWebinarAccess: vi.fn(),
}));

vi.mock("../api/webinars.js", () => ({
  ...api,
  initializeWebinarPayment: vi.fn(),
  postWebinarMessage: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe("public webinar room", () => {
  it("registers an attendee and mounts the player when the session starts", async () => {
    api.getPublicWebinar.mockResolvedValue({
      webinar: {
        _id: "webinar-1",
        title: "Partner onboarding",
        slug: "partner-onboarding",
        presenterName: "Mr. Marso",
        presenterRole: "Founder",
        sessionLabel: "On-Demand Training",
        videoUrl: "https://res.cloudinary.com/demo/video/upload/training.mp4",
        coverImageUrl: "https://res.cloudinary.com/demo/image/upload/cover.webp",
        coverImageAlt: "Presenter welcoming webinar attendees",
        landingDescription: "Learn practical onboarding steps.",
        landingSections: [{
          heading: "What you will learn",
          body: "A clear step-by-step guide.",
          imageUrl: "",
          imageAlt: "",
        }],
        startMode: "immediate",
        jitDelaySeconds: 0,
        pinnedPrompts: [],
        offers: [
          { offerId: "starter", enabled: true, actionType: "external_link", revealAtSec: 0, headline: "Starter package", buttonText: "Choose starter", destinationUrl: "https://example.com/starter" },
          { offerId: "premium", enabled: true, actionType: "external_link", revealAtSec: 0, headline: "Premium package", buttonText: "Choose premium", destinationUrl: "https://example.com/premium" },
        ],
      },
    });
    api.registerWebinarAttendee.mockResolvedValue({
      attendeeId: "attendee-1",
      attendeeToken: "a-secure-attendee-token-that-is-long-enough",
      registeredAt: new Date().toISOString(),
    });
    api.webinarHeartbeat.mockResolvedValue({ activeViewerCount: 1 });
    api.recordWebinarActivity.mockResolvedValue({ recorded: true });
    api.verifyWebinarAccess.mockResolvedValue({ unlocked: false });
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();

    render(
      <MemoryRouter initialEntries={["/live/partner-onboarding"]}>
        <Routes><Route path="/live/:slug" element={<PublicWebinar />} /></Routes>
      </MemoryRouter>
    );

    const coverImage = await screen.findByAltText("Presenter welcoming webinar attendees");
    fireEvent.error(coverImage);
    expect(screen.queryByAltText("Presenter welcoming webinar attendees")).toBeNull();
    expect(screen.getByText("Partner onboarding")).toBeTruthy();
    expect(screen.getByText("Learn practical onboarding steps.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "What you will learn" })).toBeTruthy();
    expect(screen.getByText("A clear step-by-step guide.")).toBeTruthy();

    fireEvent.change(await screen.findByLabelText("Full name"), { target: { value: "Ada Okafor" } });
    const emailInput = screen.getByLabelText("Email");
    expect(emailInput.required).toBe(true);
    fireEvent.change(emailInput, { target: { value: "ada@example.com" } });
    fireEvent.change(screen.getByLabelText("WhatsApp number"), { target: { value: "+2348000000000" } });
    const promotionalConsent = screen.getByRole("checkbox", { name: /promotional webinar follow-ups/i });
    expect(promotionalConsent.checked).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Register and continue" }));
    fireEvent.click(await screen.findByRole("button", { name: "Start session" }));

    const video = await screen.findByLabelText("Partner onboarding video");
    expect(video.getAttribute("src"))
      .toBe("https://res.cloudinary.com/demo/video/upload/f_mp4,vc_auto/training.mp4");
    fireEvent.error(video);
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByText("RECORDED SESSION")).toBeTruthy();
    expect(await screen.findByRole("heading", { name: "Starter package" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Premium package" })).toBeTruthy();
    await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalled());
    expect(screen.getByLabelText("Mute audio")).toBeTruthy();
    expect(api.registerWebinarAttendee).toHaveBeenCalledWith(
      "partner-onboarding",
      expect.objectContaining({ promotionalConsent: false })
    );
    await waitFor(() => expect(api.recordWebinarActivity).toHaveBeenCalledWith(
      "partner-onboarding",
      "attendee-1",
      "a-secure-attendee-token-that-is-long-enough",
      expect.objectContaining({ event: "session_started" })
    ));
    expect(JSON.parse(localStorage.getItem("marthington-webinar:partner-onboarding")).attendeeId).toBe("attendee-1");
  });

  it("shows the configured reminder after registration while the session countdown runs", async () => {
    api.getPublicWebinar.mockResolvedValue({
      webinar: {
        _id: "webinar-1",
        title: "Partner onboarding",
        slug: "partner-onboarding",
        presenterName: "Mr. Marso",
        sessionLabel: "Guided session",
        videoUrl: "https://res.cloudinary.com/demo/video/upload/training.webm",
        startMode: "just_in_time",
        jitDelaySeconds: 120,
        countdownReminder: "Keep a notebook nearby.",
        pinnedPrompts: [],
        offers: [],
      },
    });
    api.registerWebinarAttendee.mockResolvedValue({
      attendeeId: "attendee-1",
      attendeeToken: "a-secure-attendee-token-that-is-long-enough",
      registeredAt: new Date().toISOString(),
    });

    render(
      <MemoryRouter initialEntries={["/live/partner-onboarding"]}>
        <Routes><Route path="/live/:slug" element={<PublicWebinar />} /></Routes>
      </MemoryRouter>
    );
    fireEvent.change(await screen.findByLabelText("Full name"), { target: { value: "Ada Okafor" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "ada@example.com" } });
    fireEvent.change(screen.getByLabelText("WhatsApp number"), { target: { value: "+2348000000000" } });
    fireEvent.click(screen.getByRole("button", { name: "Register and continue" }));

    expect(await screen.findByText("Keep a notebook nearby.")).toBeTruthy();
    expect(screen.getByText(/your session begins in/i)).toBeTruthy();
  });

  it("uses a compact audio fallback when the browser blocks unmuted playback", async () => {
    api.getPublicWebinar.mockResolvedValue({
      webinar: {
        _id: "webinar-1",
        title: "Partner onboarding",
        slug: "partner-onboarding",
        presenterName: "Mr. Marso",
        sessionLabel: "Guided session",
        videoUrl: "https://res.cloudinary.com/demo/video/upload/training.webm",
        startMode: "immediate",
        pinnedPrompts: [],
        offer: { enabled: false, actionType: "external_link" },
      },
    });
    api.webinarHeartbeat.mockResolvedValue({ activeViewerCount: 1 });
    api.recordWebinarActivity.mockResolvedValue({ recorded: true });
    vi.spyOn(HTMLMediaElement.prototype, "play")
      .mockRejectedValueOnce(new Error("NotAllowedError"))
      .mockResolvedValue(undefined);
    localStorage.setItem("marthington-webinar:partner-onboarding", JSON.stringify({
      attendeeId: "attendee-1",
      attendeeToken: "a-secure-attendee-token-that-is-long-enough",
      fullName: "Ada Okafor",
      startAt: new Date(Date.now() - 1000).toISOString(),
      elapsedSeconds: 0,
    }));

    render(
      <MemoryRouter initialEntries={["/live/partner-onboarding"]}>
        <Routes><Route path="/live/:slug" element={<PublicWebinar />} /></Routes>
      </MemoryRouter>
    );

    fireEvent.click(await screen.findByRole("button", { name: "Start session" }));
    expect(await screen.findByText(/sound was blocked/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Unmute audio" })).toBeTruthy();
    expect(screen.queryByLabelText("Volume")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Unmute audio" }));
    await waitFor(() => expect(screen.queryByText(/sound was blocked/i)).toBeNull());
  });

  it("keeps payment status separate from transient network errors and allows retry", async () => {
    api.getPublicWebinar.mockResolvedValue({
      webinar: {
        _id: "webinar-1",
        title: "Partner onboarding",
        slug: "partner-onboarding",
        presenterName: "Mr. Marso",
        sessionLabel: "Guided session",
        videoUrl: "https://res.cloudinary.com/demo/video/upload/training.webm",
        startMode: "immediate",
        pinnedPrompts: [],
        offer: {
          enabled: true,
          actionType: "paystack",
          amountNgn: 2500,
          revealAtSec: 0,
        },
      },
    });
    api.verifyWebinarAccess
      .mockRejectedValueOnce(Object.assign(new TypeError("Failed to fetch"), { isNetworkError: true }))
      .mockResolvedValueOnce({
        status: "paid",
        unlocked: true,
        destinationUrl: "https://example.com/private-access",
      });
    localStorage.setItem("marthington-webinar:partner-onboarding", JSON.stringify({
      attendeeId: "attendee-1",
      attendeeToken: "a-secure-attendee-token-that-is-long-enough",
      fullName: "Ada Okafor",
      checkoutReference: "checkout-ref-1",
      startAt: new Date(Date.now() - 1000).toISOString(),
      elapsedSeconds: 0,
    }));
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();

    render(
      <MemoryRouter initialEntries={["/live/partner-onboarding?reference=checkout-ref-1&attendeeId=attendee-1"]}>
        <Routes><Route path="/live/:slug" element={<PublicWebinar />} /></Routes>
      </MemoryRouter>
    );

    expect((await screen.findByRole("link", { name: "Open your access link" })).getAttribute("href"))
      .toBe("https://example.com/private-access");
    expect(api.verifyWebinarAccess).toHaveBeenCalledWith(
      "partner-onboarding",
      "attendee-1",
      "a-secure-attendee-token-that-is-long-enough",
      "checkout-ref-1",
      "legacy"
    );
  });

  it("verifies and unlocks the offer identified by the Paystack return", async () => {
    api.getPublicWebinar.mockResolvedValue({
      webinar: {
        _id: "webinar-1",
        title: "Partner onboarding",
        slug: "partner-onboarding",
        presenterName: "Mr. Marso",
        videoUrl: "https://res.cloudinary.com/demo/video/upload/training.webm",
        startMode: "immediate",
        offers: [
          { offerId: "starter", enabled: true, actionType: "paystack", revealAtSec: 0, amountNgn: 1000 },
          { offerId: "premium", enabled: true, actionType: "paystack", revealAtSec: 30, amountNgn: 2500 },
        ],
        pinnedPrompts: [],
      },
    });
    api.verifyWebinarAccess.mockResolvedValue({
      status: "paid",
      unlocked: true,
      destinationUrl: "https://example.com/premium",
    });
    localStorage.setItem("marthington-webinar:partner-onboarding", JSON.stringify({
      attendeeId: "attendee-1",
      attendeeToken: "a-secure-attendee-token-that-is-long-enough",
      fullName: "Ada Okafor",
      checkoutReference: "premium-ref",
      checkoutOfferId: "premium",
      startAt: new Date(Date.now() - 1000).toISOString(),
      elapsedSeconds: 0,
    }));

    render(
      <MemoryRouter initialEntries={["/live/partner-onboarding?reference=premium-ref&offerId=premium"]}>
        <Routes><Route path="/live/:slug" element={<PublicWebinar />} /></Routes>
      </MemoryRouter>
    );

    const accessLink = await screen.findByRole("link", { name: "Open your access link" });
    expect(accessLink.getAttribute("href")).toBe("https://example.com/premium");
    expect(api.verifyWebinarAccess).toHaveBeenCalledWith(
      "partner-onboarding",
      "attendee-1",
      "a-secure-attendee-token-that-is-long-enough",
      "premium-ref",
      "premium",
    );
  });

  it("offers a configured WhatsApp draft only after a confirmed unsuccessful checkout", async () => {
    api.getPublicWebinar.mockResolvedValue({
      webinar: {
        _id: "webinar-1",
        title: "Partner onboarding",
        slug: "partner-onboarding",
        presenterName: "Mr. Marso",
        sessionLabel: "Guided session",
        videoUrl: "https://res.cloudinary.com/demo/video/upload/training.webm",
        supportWhatsapp: "2348000000000",
        startMode: "immediate",
        pinnedPrompts: [],
        offer: { enabled: true, actionType: "paystack", amountNgn: 2500, revealAtSec: 0 },
      },
    });
    api.verifyWebinarAccess.mockResolvedValue({ status: "failed", unlocked: false });
    localStorage.setItem("marthington-webinar:partner-onboarding", JSON.stringify({
      attendeeId: "attendee-1",
      attendeeToken: "a-secure-attendee-token-that-is-long-enough",
      fullName: "Ada Okafor",
      checkoutReference: "checkout-ref-1",
      startAt: new Date(Date.now() - 1000).toISOString(),
      elapsedSeconds: 0,
    }));

    render(
      <MemoryRouter initialEntries={["/live/partner-onboarding?reference=checkout-ref-1&attendeeId=attendee-1"]}>
        <Routes><Route path="/live/:slug" element={<PublicWebinar />} /></Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText(/paystack confirmed that this checkout did not complete/i)).toBeTruthy();
    const contactLink = screen.getByRole("link", { name: "Contact us on WhatsApp" });
    expect(contactLink.getAttribute("href")).toContain("https://wa.me/2348000000000?text=");
    expect(screen.queryByRole("link", { name: "Open your access link" })).toBeNull();
  });
});
