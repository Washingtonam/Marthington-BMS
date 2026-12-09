// @vitest-environment jsdom

import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("../components/layout/AppShell.jsx", () => ({ default: () => null }));
vi.mock("../components/AdminLayout.jsx", () => ({ default: () => null }));
vi.mock("../components/PartnerLayout.jsx", () => ({ default: () => null }));
vi.mock("../components/ProtectedRoute.jsx", () => ({ default: ({ children }) => children }));
vi.mock("../components/shop/ShopLayout.jsx", () => ({ default: () => null }));

vi.mock("../context/AuthContext.jsx", () => ({
  AuthProvider: ({ children }) => children,
}));

vi.mock("../context/BrandingContext.jsx", () => ({
  BrandingProvider: ({ children }) => children,
}));

vi.mock("../context/ShopCartContext.jsx", () => ({
  ShopCartProvider: ({ children }) => children,
}));

vi.mock("../pages/Landing.jsx", () => ({
  default: () => "BMS landing page",
}));

vi.mock("../pages/PublicPresentation.jsx", () => ({
  default: () => "Executive briefing",
}));

import App from "../App.jsx";

describe("public routes", () => {
  afterEach(() => {
    cleanup();
    window.history.replaceState({}, "", "/");
  });

  it("shows the BMS landing page at the root and keeps /home as an alias", async () => {
    render(<App />);
    expect(await screen.findByText("BMS landing page")).toBeTruthy();

    cleanup();
    window.history.replaceState({}, "", "/#/home");
    render(<App />);
    expect(await screen.findByText("BMS landing page")).toBeTruthy();
  });

  it("opens the briefing from a direct /briefing URL", async () => {
    window.history.replaceState({}, "", "/briefing");

    render(<App />);

    expect(await screen.findByText("Executive briefing")).toBeTruthy();
  });

  it("also supports the hash-based briefing route", async () => {
    window.history.replaceState({}, "", "/#/briefing");

    render(<App />);

    expect(await screen.findByText("Executive briefing")).toBeTruthy();
  });
});
