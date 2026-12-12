// @vitest-environment jsdom

import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AdminWebinars from "../pages/AdminWebinars.jsx";

const api = vi.hoisted(() => ({
  listWebinars: vi.fn(),
  listWebinarAttendees: vi.fn(),
  getWebinarFollowUps: vi.fn(),
  saveWebinarFollowUp: vi.fn(),
  sendWebinarFollowUpTest: vi.fn(),
  getWebinarFollowUpContacts: vi.fn(),
  getWebinarFollowUpReviewQueue: vi.fn(),
  listWebinarFollowUpTemplates: vi.fn(),
  approveWebinarFollowUpDeliveries: vi.fn(),
  saveWebinarFollowUpTemplate: vi.fn(),
  deleteWebinarFollowUpTemplate: vi.fn(),
  createWebinar: vi.fn(),
  updateWebinar: vi.fn(),
  deleteWebinar: vi.fn(),
  uploadWebinarVideo: vi.fn(),
  uploadWebinarCover: vi.fn(),
}));

vi.mock("../api/webinars.js", () => api);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("Super Admin webinars", () => {
  beforeEach(() => {
    Object.values(api).forEach((mock) => mock.mockReset());
    api.listWebinars.mockResolvedValue({
      webinars: [{
        _id: "webinar-1",
        title: "Partner onboarding",
        slug: "partner-onboarding",
        sessionLabel: "On-Demand Training",
        isActive: true,
        attendeeCount: 12,
        paidConversions: 3,
        submittedQuestions: 5,
      }],
    });
    api.getWebinarFollowUps.mockResolvedValue({
      segments: [
        { segment: "registered_not_started", label: "Registered, session not started", attendeeCount: 12, sequence: { _id: "sequence-1", enabled: false, purpose: "promotional", delayMinutes: 60, subject: "", messageTemplate: "" }, deliveries: { sent: 0, failed: 0, skipped: 0, pending: 0, sending: 0 } },
        { segment: "started_not_completed", label: "Started, session not completed", attendeeCount: 0, sequence: { enabled: false, purpose: "promotional", delayMinutes: 60, subject: "", messageTemplate: "" }, deliveries: { sent: 0, failed: 0, skipped: 0, pending: 0, sending: 0 } },
        { segment: "completed_unpaid", label: "Completed, not paid", attendeeCount: 0, sequence: { enabled: false, purpose: "promotional", delayMinutes: 60, subject: "", messageTemplate: "" }, deliveries: { sent: 0, failed: 0, skipped: 0, pending: 0, sending: 0 } },
        { segment: "checkout_started_unpaid", label: "Checkout started, not paid", attendeeCount: 0, sequence: { enabled: false, purpose: "promotional", delayMinutes: 60, subject: "", messageTemplate: "" }, deliveries: { sent: 0, failed: 0, skipped: 0, pending: 0, sending: 0 } },
        { segment: "paid", label: "Paid", attendeeCount: 0, sequence: { enabled: false, purpose: "operational", delayMinutes: 60, subject: "", messageTemplate: "" }, deliveries: { sent: 0, failed: 0, skipped: 0, pending: 0, sending: 0 } },
      ],
    });
    api.saveWebinarFollowUp.mockResolvedValue({ sequence: { _id: "sequence-1" } });
    api.getWebinarFollowUpContacts.mockResolvedValue({ attendees: [], total: 0 });
    api.getWebinarFollowUpReviewQueue.mockResolvedValue({ deliveries: [], total: 0 });
    api.listWebinarFollowUpTemplates.mockResolvedValue({ templates: [] });
  });

  it("shows webinar metrics and offers a create flow", async () => {
    render(<MemoryRouter><AdminWebinars /></MemoryRouter>);
    expect(await screen.findByText("Partner onboarding")).toBeTruthy();
    expect(screen.getByText("On-Demand Training · /live/partner-onboarding")).toBeTruthy();
    expect(screen.getByText("12")).toBeTruthy();
    expect(screen.getByText("3")).toBeTruthy();
    expect(screen.getByText("5")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Create webinar" }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "New partner briefing" } });
    expect(screen.getByLabelText("URL slug").value).toBe("new-partner-briefing");
    expect(screen.getByRole("button", { name: "Open recording studio" })).toBeTruthy();
  });

  it("adds multiple timed offers to the webinar payload", async () => {
    api.uploadWebinarVideo.mockResolvedValue({
      videoUrl: "https://res.cloudinary.com/demo/video/upload/training.webm",
      duration: 75,
    });

    api.createWebinar.mockImplementation(async (payload) => ({
      webinar: { _id: "webinar-new", ...payload },
    }));
    render(<MemoryRouter><AdminWebinars /></MemoryRouter>);
    await screen.findByText("Partner onboarding");
    fireEvent.click(screen.getByRole("button", { name: "Create webinar" }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Offer test webinar" } });

    fireEvent.change(screen.getAllByLabelText("Reveal at (mm:ss)")[0], { target: { value: "00:20" } });
    fireEvent.change(screen.getAllByLabelText("Offer headline")[0], { target: { value: "Starter plan" } });
    fireEvent.change(screen.getAllByLabelText("Destination URL")[0], { target: { value: "https://example.com/starter" } });
    fireEvent.click(screen.getByRole("button", { name: "Add offer" }));
    fireEvent.change(screen.getAllByLabelText("Reveal at (mm:ss)")[1], { target: { value: "01:10" } });
    fireEvent.change(screen.getAllByLabelText("Offer headline")[1], { target: { value: "Premium plan" } });
    fireEvent.change(screen.getAllByLabelText("Destination URL")[1], { target: { value: "https://example.com/premium" } });

    const videoFile = new File(["video"], "training.webm", { type: "video/webm" });
    fireEvent.change(document.querySelector('input[type="file"][accept*=".mp4"]'), {
      target: { files: [videoFile] },
    });
    await waitFor(() => expect(api.uploadWebinarVideo).toHaveBeenCalledWith(videoFile, expect.any(Function)));
    await screen.findByText("Video attached · 1:15");
    expect(document.querySelector('form button[type="submit"]').disabled).toBe(false);
    fireEvent.click(document.querySelector('form button[type="submit"]'));

    await waitFor(() => expect(api.createWebinar).toHaveBeenCalledWith(expect.objectContaining({
      offers: [
        expect.objectContaining({ revealAtSec: 20, headline: "Starter plan", destinationUrl: "https://example.com/starter" }),
        expect.objectContaining({ revealAtSec: 70, headline: "Premium plan", destinationUrl: "https://example.com/premium" }),
      ],
    })));
  });

  it("previews and saves the custom registration page and countdown reminder", async () => {
    api.uploadWebinarCover.mockResolvedValue({
      imageUrl: "https://res.cloudinary.com/demo/image/upload/guide.webp",
    });
    api.createWebinar.mockImplementation(async (payload) => ({
      webinar: { _id: "webinar-new", ...payload },
    }));
    render(<MemoryRouter><AdminWebinars /></MemoryRouter>);
    await screen.findByText("Partner onboarding");
    fireEvent.click(screen.getByRole("button", { name: "Create webinar" }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "New partner briefing" } });
    fireEvent.change(screen.getByLabelText("Destination URL"), {
      target: { value: "https://example.com/session" },
    });
    fireEvent.change(screen.getByLabelText("Registration page introduction"), {
      target: { value: "Learn the practical steps to get started." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add section" }));
    fireEvent.change(screen.getByLabelText("Section heading"), { target: { value: "What you will learn" } });
    fireEvent.change(screen.getByLabelText("Section text"), { target: { value: "A clear step-by-step guide." } });
    const sectionImage = new File(["image"], "guide.webp", { type: "image/webp" });
    fireEvent.change(document.querySelectorAll('input[type="file"][accept*=".jpg"]')[1], {
      target: { files: [sectionImage] },
    });
    await screen.findByText("Landing page image uploaded.");
    fireEvent.change(screen.getByLabelText("Image description (alt text)"), {
      target: { value: "Illustrated onboarding steps" },
    });
    fireEvent.change(screen.getByLabelText("Countdown reminder"), {
      target: { value: "Keep a notebook nearby." },
    });

    fireEvent.click(screen.getByRole("button", { name: "Preview registration page" }));
    const preview = screen.getByRole("dialog", { name: "Registration page preview" });
    expect(preview.textContent).toContain("Learn the practical steps to get started.");
    expect(preview.textContent).toContain("What you will learn");
    expect(preview.textContent).toContain("A clear step-by-step guide.");
    fireEvent.click(screen.getByRole("button", { name: "Close registration page preview" }));

    fireEvent.submit(document.querySelector("form"));
    await waitFor(() => expect(api.createWebinar).toHaveBeenCalledWith(expect.objectContaining({
      landingDescription: "Learn the practical steps to get started.",
      landingSections: [{
        heading: "What you will learn",
        body: "A clear step-by-step guide.",
        imageUrl: "https://res.cloudinary.com/demo/image/upload/guide.webp",
        imageAlt: "Illustrated onboarding steps",
      }],
      countdownReminder: "Keep a notebook nearby.",
    })));
  });

  it("opens the dedicated studio and attaches its uploaded recording to the open webinar form", async () => {
    const studioWindow = { focus: vi.fn(), closed: false };
    vi.spyOn(window, "open").mockReturnValue(studioWindow);
    render(<MemoryRouter><AdminWebinars /></MemoryRouter>);
    await screen.findByText("Partner onboarding");

    fireEvent.click(screen.getByRole("button", { name: "Create webinar" }));
    fireEvent.click(screen.getByRole("button", { name: "Open recording studio" }));
    expect(window.open).toHaveBeenCalledWith(
      `${window.location.origin}/studio?attach=webinar-recording`,
      "marthington-recording-studio",
    );
    expect(studioWindow.focus).toHaveBeenCalled();

    const message = new Event("message");
    Object.defineProperties(message, {
      origin: { value: window.location.origin },
      source: { value: studioWindow },
      data: { value: { type: "marthington:studio-video-ready", uploaded: { videoUrl: "https://cdn.example/video.webm", duration: 75 } } },
    });
    window.dispatchEvent(message);

    expect((await screen.findByRole("status")).textContent).toContain("Studio recording uploaded and attached to the webinar.");
    expect(screen.getByText("Video attached · 1:15")).toBeTruthy();
  });

  it("refreshes the private attendee drawer with attendee messages", async () => {
    api.listWebinarAttendees.mockResolvedValue({
      attendees: [{
        _id: "attendee-1",
        fullName: "Ada Okafor",
        email: "ada@example.com",
        whatsapp: "+2348000000000",
        paymentStatus: "paid",
        messages: [{ _id: "message-1", timestampSec: 92, text: "How do I get started?" }],
      }],
    });
    render(<MemoryRouter><AdminWebinars /></MemoryRouter>);
    await screen.findByText("Partner onboarding");
    fireEvent.click(screen.getByRole("button", { name: "View attendees for Partner onboarding" }));
    expect(await screen.findByText("Ada Okafor")).toBeTruthy();
    expect(screen.getByText("How do I get started?")).toBeTruthy();
    expect(api.listWebinarAttendees).toHaveBeenCalledWith("webinar-1");
  });

  it("shows follow-up email stages without implying that all registrants attended", async () => {
    render(<MemoryRouter><AdminWebinars /></MemoryRouter>);
    await screen.findByText("Partner onboarding");
    fireEvent.click(screen.getByRole("button", { name: "Follow-up emails for Partner onboarding" }));

    expect(await screen.findByRole("dialog", { name: "Follow-up emails" })).toBeTruthy();
    expect(screen.getByText(/they do not imply that every registrant attended/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Registered, session not started 12/ })).toBeTruthy();
    expect(screen.getByText(/Promotional \(consented attendees only\)/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "Continue your webinar" } });
    fireEvent.change(screen.getByLabelText("Message template"), { target: { value: "Hello {{attendeeName}}" } });
    await waitFor(() => {
      expect(screen.getByLabelText("Subject").value).toBe("Continue your webinar");
      expect(screen.getByLabelText("Message template").value).toBe("Hello {{attendeeName}}");
    });
    fireEvent.click(screen.getByRole("button", { name: "Save follow-up sequence" }));
    await waitFor(() => expect(api.saveWebinarFollowUp).toHaveBeenCalledWith(
      "webinar-1",
      "registered_not_started",
      expect.objectContaining({
        purpose: "promotional",
        steps: [{
          stepId: "legacy",
          delayMinutes: 60,
          subject: "Continue your webinar",
          messageTemplate: "Hello {{attendeeName}}",
        }],
      })
    ));
  });
});
