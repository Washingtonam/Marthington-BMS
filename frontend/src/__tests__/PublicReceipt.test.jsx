// @vitest-environment jsdom

import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import request from "../api/client.js";
import PublicReceipt from "../pages/PublicReceipt.jsx";

vi.mock("../api/client.js", () => ({
  default: vi.fn()
}));

describe("public receipt loading", () => {
  afterEach(() => {
    cleanup();
    request.mockReset();
  });

  it("shows a clear error when the receipt cannot be loaded", async () => {
    request.mockRejectedValue(new Error("Receipt is unavailable."));

    render(
      <MemoryRouter initialEntries={["/r/receipt-1"]}>
        <Routes>
          <Route path="/r/:id" element={<PublicReceipt />} />
        </Routes>
      </MemoryRouter>
    );

    expect((await screen.findByRole("alert")).textContent).toContain("Receipt is unavailable.");
  });
});
