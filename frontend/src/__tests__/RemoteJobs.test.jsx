// @vitest-environment jsdom

import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import RemoteJobs from "../pages/RemoteJobs.jsx";

const mockRequest = vi.fn();

vi.mock("../api/client.js", () => ({
  default: (...args) => mockRequest(...args)
}));

const publicConfig = {
  channelTitle: "Marthinsen Remote Jobs",
  subheadline: "Verified remote links every day",
  accessFeeNgn: 2500,
  anchorPriceNgn: 10000,
  isActive: true,
  telegramDeliveryConfigured: true,
  linkRevealLimit: 5,
  totalSlots: 50,
  remainingSlots: 12,
  countdownMode: "none",
  countdownMinutes: 15,
  showSocialProof: true,
  socialProof: [{ name: "Amaka", city: "Abuja" }],
  whatsappNumber: "2348179736442",
  whatsappMessage: "I would like to ask about access",
  showWhatsappButton: true,
  metaPixelId: "",
  tiktokPixelId: ""
};

const renderPage = (initialEntry = "/remote-jobs") => render(
  <MemoryRouter initialEntries={[initialEntry]}>
    <Routes>
      <Route path="/remote-jobs" element={<RemoteJobs />} />
    </Routes>
  </MemoryRouter>
);

describe("Marthinsen Remote Jobs public page", () => {
  afterEach(() => {
    cleanup();
    window.sessionStorage.clear();
    delete window.fbq;
    delete window._fbq;
    delete window.ttq;
    delete window.__marthinsenRemoteJobsPixels;
    document.querySelectorAll("[data-marthinsen-meta-pixel], [data-marthinsen-tik-tok-pixel]").forEach((script) => script.remove());
  });

  beforeEach(() => {
    mockRequest.mockReset();
    mockRequest.mockImplementation((path) => {
      if (path === "/remote-jobs/public-config") return Promise.resolve(publicConfig);
      if (path === "/remote-jobs/verify-payment") return Promise.resolve({ paid: false });
      if (path.startsWith("/remote-jobs/access/")) {
        const error = new Error("Access is locked");
        error.status = 403;
        return Promise.reject(error);
      }
      return Promise.resolve({});
    });
  });

  it("loads the public offer and displays its WhatsApp inquiry link", async () => {
    renderPage();

    expect(await screen.findByRole("heading", { name: "Marthinsen Remote Jobs" })).toBeTruthy();
    expect(screen.getByText("Verified remote links every day")).toBeTruthy();
    expect(screen.getByText("₦2,500")).toBeTruthy();
    expect(screen.getByText("₦10,000")).toBeTruthy();
    expect(screen.getByText("Only 12 slots left in this batch")).toBeTruthy();
    expect(screen.getByText("Amaka from Abuja")).toBeTruthy();
    expect(mockRequest).toHaveBeenCalledWith("/remote-jobs/public-config");
    expect(screen.getByRole("link", { name: /Have a question\? Chat on WhatsApp/ }).getAttribute("href"))
      .toBe("https://wa.me/2348179736442?text=I%20would%20like%20to%20ask%20about%20access");
  });

  it("keeps Telegram links hidden until the access endpoint explicitly unlocks", async () => {
    let unlock = false;
    mockRequest.mockImplementation((path) => {
      if (path === "/remote-jobs/public-config") return Promise.resolve(publicConfig);
      if (path === "/remote-jobs/verify-payment") return Promise.resolve({ paid: false });
      if (path.startsWith("/remote-jobs/access/")) {
        if (unlock) {
          return Promise.resolve({
            unlocked: true,
            telegramInviteLink: "https://t.me/private-channel",
            telegramBackupHandle: "@remotejobshelp",
            channelTitle: "Marthinsen Remote Jobs"
          });
        }
        const error = new Error("Payment not confirmed");
        error.status = 403;
        return Promise.reject(error);
      }
      return Promise.resolve({});
    });

    renderPage("/remote-jobs?ref=remote-jobs-test-reference");

    expect(await screen.findByRole("heading", { name: "Payment Not Yet Confirmed" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Join Marthinsen Remote Jobs on Telegram/ })).toBeNull();
    expect(document.body.innerHTML).not.toContain("private-channel");
    expect(mockRequest).toHaveBeenCalledWith("/remote-jobs/verify-payment", {
      method: "POST",
      body: JSON.stringify({ reference: "remote-jobs-test-reference" })
    });

    unlock = true;
    fireEvent.click(await screen.findByRole("button", { name: "Verify Payment Now" }));
    const joinLink = await screen.findByRole("link", { name: /Join Marthinsen Remote Jobs on Telegram/ });
    expect(joinLink.getAttribute("href")).toBe("https://t.me/private-channel");
    expect(screen.getByText("@remotejobshelp")).toBeTruthy();
  });

  it("shows a paused-batch card with WhatsApp contact instead of checkout", async () => {
    mockRequest.mockImplementation((path) => path === "/remote-jobs/public-config"
      ? Promise.resolve({ ...publicConfig, isActive: false, showWhatsappButton: false })
      : Promise.resolve({}));

    renderPage();

    expect(await screen.findByRole("heading", { name: "Current Batch Full / Paused" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Chat with us on WhatsApp/ })).toBeTruthy();
    expect(screen.queryByLabelText("Full Name")).toBeNull();
  });

  it("does not offer checkout when Telegram delivery is not configured", async () => {
    mockRequest.mockImplementation((path) => path === "/remote-jobs/public-config"
      ? Promise.resolve({ ...publicConfig, telegramDeliveryConfigured: false })
      : Promise.resolve({}));

    renderPage();

    expect(await screen.findByText("Checkout temporarily unavailable")).toBeTruthy();
    expect(screen.queryByLabelText("Full Name")).toBeNull();
    expect(screen.getByRole("link", { name: /Ask us on WhatsApp/ })).toBeTruthy();
  });

  it("initializes configured pixels and records page views", async () => {
    mockRequest.mockImplementation((path) => path === "/remote-jobs/public-config"
      ? Promise.resolve({ ...publicConfig, metaPixelId: "meta-123", tiktokPixelId: "tt-456" })
      : Promise.resolve({}));

    renderPage();

    await waitFor(() => {
      expect(window.fbq.queue).toContainEqual(["track", "PageView"]);
      expect(window.ttq.queue).toContainEqual(["page"]);
    });
    expect(window.fbq.queue).toContainEqual(["init", "meta-123"]);
    expect(document.querySelector('script[src*="fbevents.js"]')).toBeTruthy();
    expect(document.querySelector('script[src*="sdkid=tt-456"]')).toBeTruthy();
  });
});

