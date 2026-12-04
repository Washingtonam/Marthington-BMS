// @vitest-environment jsdom

import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import WebinarStudio from "../components/WebinarStudio.jsx";

vi.mock("../api/webinars.js", () => ({
  uploadWebinarVideo: vi.fn(),
}));

afterEach(cleanup);

describe("Webinar browser studio", () => {
  it("keeps capture unavailable when this browser has no screen-share API", async () => {
    render(<WebinarStudio onClose={vi.fn()} onVideoReady={vi.fn()} />);
    const prepareButton = await screen.findByRole("button", { name: /Share screen and prepare/ });
    expect(prepareButton.disabled).toBe(true);
    expect(screen.getByText(/Record your screen and camera for later playback/)).toBeTruthy();
  });
});
