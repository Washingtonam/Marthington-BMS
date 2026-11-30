// @vitest-environment jsdom

import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AdminRemoteJobs from "../pages/AdminRemoteJobs.jsx";

const mockRequest = vi.fn();

vi.mock("../api/client.js", () => ({
  default: (...args) => mockRequest(...args)
}));

const testConfig = {
  channelTitle: "Marthington Remote Jobs",
  subheadline: "Find verified openings",
  accessFeeNgn: 2500,
  anchorPriceNgn: 10000,
  isActive: true,
  telegramInviteLink: "https://t.me/private-link",
  telegramBackupHandle: "@helpdesk",
  linkRevealLimit: 5,
  sendEmailReceipt: true,
  totalSlots: 50,
  remainingSlots: 15,
  autoDecrementSlots: true,
  countdownMode: "evergreen",
  countdownMinutes: 15,
  countdownDeadline: null,
  showSocialProof: true,
  socialProofPool: [{ name: "Amaka", city: "Abuja" }],
  whatsappNumber: "2348179736442",
  whatsappMessage: "I would like access",
  showWhatsappButton: true,
  metaPixelId: "",
  tiktokPixelId: ""
};

const subscriber = {
  _id: "access-1",
  fullName: "Ada Okafor",
  email: "ada@example.com",
  whatsappPhone: "08012345678",
  amountNgn: 2500,
  paymentReference: "remote-jobs-ref-1",
  status: "PENDING",
  revealCount: 0,
  paidAt: null
};

describe("Remote Jobs Super Admin page", () => {
  afterEach(cleanup);

  beforeEach(() => {
    mockRequest.mockReset();
    mockRequest.mockImplementation((path) => {
      if (path === "/admin/remote-jobs/config") return Promise.resolve(testConfig);
      if (path.startsWith("/admin/remote-jobs/subscribers")) {
        return Promise.resolve({ subscribers: [subscriber] });
      }
      if (path === "/admin/remote-jobs/reset-slots") {
        return Promise.resolve({ totalSlots: 50, remainingSlots: 50 });
      }
      return Promise.resolve({ access: { ...subscriber, status: "PAID" } });
    });
  });

  it("loads the offer and saves configuration through the shared API client", async () => {
    render(<MemoryRouter><AdminRemoteJobs /></MemoryRouter>);

    const title = await screen.findByDisplayValue("Marthington Remote Jobs");
    fireEvent.change(title, { target: { value: "Remote Careers" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Remote Jobs Settings" }));

    await waitFor(() => {
      expect(mockRequest).toHaveBeenCalledWith(
        "/admin/remote-jobs/config",
        expect.objectContaining({
          method: "PUT",
          body: expect.stringContaining('"channelTitle":"Remote Careers"')
        })
      );
    });
    expect((await screen.findByRole("status")).textContent).toContain("Remote Jobs configuration saved.");
  });

  it("shows subscriber payment details and manually approves pending access", async () => {
    render(<MemoryRouter><AdminRemoteJobs /></MemoryRouter>);

    expect(await screen.findByText("remote-jobs-ref-1")).toBeTruthy();
    expect(screen.getByText("₦2,500")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Manual Approve" }));

    await waitFor(() => {
      expect(mockRequest).toHaveBeenCalledWith(
        "/admin/remote-jobs/subscribers/access-1/approve",
        { method: "POST" }
      );
    });
    expect((await screen.findByRole("status")).textContent).toContain("Ada Okafor has been approved.");
  });
});

