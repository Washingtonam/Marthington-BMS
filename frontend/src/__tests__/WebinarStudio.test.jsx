// @vitest-environment jsdom

import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import WebinarStudio, {
  clampPipGeometry,
  clampSplitRatio,
  createValidatedPersonMask,
  getPipRect,
  movePipGeometry,
  resolvePersonCategoryIndex,
  resizePipGeometry,
} from "../components/WebinarStudio.jsx";

vi.mock("../api/webinars.js", () => ({
  uploadWebinarVideo: vi.fn(),
}));

afterEach(cleanup);

describe("Webinar browser studio", () => {
  it("uses the model's person label to select the foreground category", () => {
    const labels = new Uint8Array(100).fill(1);
    for (let y = 2; y < 8; y += 1) {
      for (let x = 2; x < 8; x += 1) labels[y * 10 + x] = 0;
    }

    const personLabel = resolvePersonCategoryIndex(["person", "background"]);
    const mask = createValidatedPersonMask(labels, 10, 10, personLabel);

    expect(personLabel).toBe(0);
    expect(mask.data[(5 * 10 + 5) * 4 + 3]).toBe(255);
    expect(mask.data[3]).toBe(0);
  });

  it("uses the documented person category when model metadata omits labels", () => {
    expect(resolvePersonCategoryIndex([])).toBe(1);
    expect(resolvePersonCategoryIndex(["background", "person"])).toBe(1);
    expect(resolvePersonCategoryIndex(["background", "hair"])).toBeNull();
  });

  it("rejects incomplete category masks so the camera can safely remain unsegmented", () => {
    expect(createValidatedPersonMask(new Uint8Array(100), 10, 10, 1)).toBeNull();
  });

  it("clamps normalized camera geometry and preserves its shape while moving and resizing", () => {
    const geometry = clampPipGeometry({ x: 0.9, y: 0.9, width: 0.4 }, 16 / 9);
    expect(geometry.x).toBeCloseTo(0.6);
    expect(geometry.y).toBeCloseTo(0.775);
    const moved = movePipGeometry(geometry, 1, 1, 16 / 9);
    expect(moved.x).toBeCloseTo(0.6);
    expect(moved.y).toBeCloseTo(0.775);
    expect(resizePipGeometry(geometry, 0.9, 16 / 9).width).toBe(0.45);

    const circle = getPipRect({ x: 0.2, y: 0.2, width: 0.3 }, 1600, 900, "circle");
    expect(circle.width).toBe(circle.height);
    expect(circle.x + circle.width).toBeLessThanOrEqual(1600);
    expect(circle.y + circle.height).toBeLessThanOrEqual(900);
  });

  it("limits side-by-side presenter ratios to practical split bounds", () => {
    expect(clampSplitRatio(0.1)).toBe(0.25);
    expect(clampSplitRatio(0.9)).toBe(0.75);
    expect(clampSplitRatio(0.6)).toBe(0.6);
  });

  it("keeps capture unavailable when this browser has no screen-share API", async () => {
    render(<WebinarStudio onClose={vi.fn()} onVideoReady={vi.fn()} />);
    const prepareButton = await screen.findByRole("button", { name: /Share screen and prepare/ });
    expect(prepareButton.disabled).toBe(true);
    expect(screen.getByText(/Record your screen and camera for later playback/)).toBeTruthy();
  });
});
