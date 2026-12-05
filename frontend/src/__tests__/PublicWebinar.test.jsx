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
        videoUrl: "https://res.cloudinary.com/demo/video/upload/training.webm",
        startMode: "immediate",
        jitDelaySeconds: 0,
        pinnedPrompts: [],
        offer: { enabled: false, actionType: "external_link", revealAtSec: 0 },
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

    fireEvent.change(await screen.findByLabelText("Full name"), { target: { value: "Ada Okafor" } });
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "ada@example.com" } });
    fireEvent.change(screen.getByLabelText("WhatsApp number"), { target: { value: "+2348000000000" } });
    const promotionalConsent = screen.getByRole("checkbox", { name: /promotional webinar follow-ups/i });
    expect(promotionalConsent.checked).toBe(false);
    fireEvent.click(promotionalConsent);
    fireEvent.click(screen.getByRole("button", { name: "Register and continue" }));
    fireEvent.click(await screen.findByRole("button", { name: "Start webinar muted" }));

    expect(await screen.findByLabelText("Partner onboarding video")).toBeTruthy();
    await waitFor(() => expect(HTMLMediaElement.prototype.play).toHaveBeenCalled());
    expect(api.registerWebinarAttendee).toHaveBeenCalledWith(
      "partner-onboarding",
      expect.objectContaining({ promotionalConsent: true })
    );
    await waitFor(() => expect(api.recordWebinarActivity).toHaveBeenCalledWith(
      "partner-onboarding",
      "attendee-1",
      "a-secure-attendee-token-that-is-long-enough",
      expect.objectContaining({ event: "session_started" })
    ));
    expect(JSON.parse(localStorage.getItem("marthington-webinar:partner-onboarding")).attendeeId).toBe("attendee-1");
  });
});
