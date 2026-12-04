// @vitest-environment jsdom

import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AdminWebinars from "../pages/AdminWebinars.jsx";

const api = vi.hoisted(() => ({
  listWebinars: vi.fn(),
  listWebinarAttendees: vi.fn(),
  createWebinar: vi.fn(),
  updateWebinar: vi.fn(),
  deleteWebinar: vi.fn(),
  uploadWebinarVideo: vi.fn(),
}));

vi.mock("../api/webinars.js", () => api);

afterEach(cleanup);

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
    expect(screen.getByText("Record in browser studio")).toBeTruthy();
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
});
