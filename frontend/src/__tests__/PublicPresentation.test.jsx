// @vitest-environment jsdom

import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import PublicPresentation from "../pages/PublicPresentation.jsx";

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

describe("public Marthington presentation", () => {
  it("reveals configured offers on request and toggles the page theme", () => {
    render(<PublicPresentation />);

    expect(document.querySelector(".offer-section").getAttribute("aria-hidden")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "View offer details" }));
    expect(document.querySelector(".offer-section").getAttribute("aria-hidden")).toBe("false");
    expect(screen.getByText("BMS Certified Partner Community")).toBeTruthy();
    expect(screen.getByText("1-on-1 SaaS Builder Mentorship")).toBeTruthy();
    expect(screen.getByText("₦10,000")).toBeTruthy();
    expect(screen.getByText("₦100,000")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Switch to dark mode" }));
    expect(document.querySelector(".presentation-shell").classList.contains("presentation-dark")).toBe(true);
  });

  it("opens a real WhatsApp draft for submitted questions without publishing them", () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    render(<PublicPresentation />);

    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Ada Okafor" } });
    fireEvent.change(screen.getByLabelText("Your question"), { target: { value: "Can the system support multiple branches?" } });
    fireEvent.click(screen.getByRole("button", { name: /continue to whatsapp/i }));

    expect(open).toHaveBeenCalledOnce();
    const draftUrl = new URL(open.mock.calls[0][0]);
    expect(draftUrl.origin + draftUrl.pathname).toBe("https://wa.me/2348179736442");
    expect(draftUrl.searchParams.get("text")).toContain("Ada Okafor");
    expect(draftUrl.searchParams.get("text")).toContain("Can the system support multiple branches?");
    expect(screen.getByText(/not posted publicly or saved on this website/i)).toBeTruthy();
  });
});
