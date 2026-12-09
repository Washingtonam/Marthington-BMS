// @vitest-environment jsdom

import React from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import AdminDashboard from "../pages/AdminDashboard.jsx";
import request from "../api/client.js";

vi.mock("../api/client.js", () => ({ default: vi.fn() }));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Super admin dashboard navigation", () => {
  it("shows six priority cards and keeps secondary modules in collapsed quick links", async () => {
    request.mockImplementation((path) => {
      if (path === "/admin/overview") {
        return Promise.resolve({
          stats: {
            totalBusinesses: 8,
            totalUsers: 12,
            activeSubscriptions: 6,
            affiliateSummary: {
              totalPartners: 4,
              pendingPayouts: 250,
              availableBalance: 900,
              currentRate: 20,
              totalEarned: 1000,
              paidPayouts: 500
            }
          }
        });
      }
      if (path === "/admin/wild-thoughts?limit=3") {
        return Promise.resolve({
          total: 1,
          thoughts: [{
            _id: "thought-1",
            title: "Improve onboarding",
            thought: "Make first setup easier.",
            venture: "Marthington BMS"
          }]
        });
      }
      return Promise.reject(new Error("Unexpected request"));
    });

    render(<MemoryRouter><AdminDashboard /></MemoryRouter>);

    const priority = screen.getByRole("region", { name: "Priority operations" });
    expect(within(priority).getAllByRole("link")).toHaveLength(6);
    expect(within(priority).getByRole("link", { name: /Businesses/ }).getAttribute("href")).toBe("/admin/tenants");
    expect(within(priority).getByRole("link", { name: /Subscriptions/ }).getAttribute("href")).toBe("/admin/subscriptions");
    expect(within(priority).getByRole("link", { name: /Webinars/ }).getAttribute("href")).toBe("/admin/webinars");
    expect(within(priority).getByRole("link", { name: /Affiliate Partners/ }).getAttribute("href")).toBe("/admin/affiliate-network");
    expect(within(priority).getByRole("link", { name: /Pending Payouts/ }).getAttribute("href")).toBe("/admin/payouts");
    expect(within(priority).getByRole("link", { name: /Affiliate Settlement Snapshot/ }).getAttribute("href")).toBe("/admin/affiliate-network");
    expect(await within(priority).findByText("20%")).toBeTruthy();

    const quickLinksDisclosure = screen.getByText("More Modules / Quick Links").closest("details");
    expect(quickLinksDisclosure.open).toBe(false);
    fireEvent.click(screen.getByText("More Modules / Quick Links"));
    expect(quickLinksDisclosure.open).toBe(true);
    expect(await screen.findByRole("link", { name: /Users/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Users/ }).getAttribute("href")).toBe("/admin/users");
    expect(screen.getByRole("link", { name: /Storefront/ }).getAttribute("href")).toBe("/admin/shop");
    expect(screen.getByRole("link", { name: /Campaigns/ }).getAttribute("href")).toBe("/admin/campaigns");
    expect(screen.getByRole("link", { name: /Partner Ledger/ }).getAttribute("href")).toBe("/admin/affiliates");
    expect(await screen.findByRole("heading", { name: "Wild Thoughts" })).toBeTruthy();
    expect(await screen.findByText("Improve onboarding")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Capture or update a thought" })).toBeTruthy();
  });
});
