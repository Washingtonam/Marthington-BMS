// @vitest-environment jsdom

import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import WebinarStudio, {
  clampPipGeometry,
  clampSplitRatio,
  createValidatedPersonMask,
  downloadRecordedVideo,
  getPipRect,
  movePipGeometry,
  resolvePersonCategoryIndex,
  resizePipGeometry,
} from "../components/WebinarStudio.jsx";

vi.mock("../api/webinars.js", () => ({
  uploadWebinarVideo: vi.fn(),
}));

const segmentationApi = vi.hoisted(() => ({
  createFromOptions: vi.fn(),
}));

vi.mock("@mediapipe/tasks-vision", () => ({
  FilesetResolver: { forVisionTasks: vi.fn(async () => ({})) },
  ImageSegmenter: { createFromOptions: segmentationApi.createFromOptions },
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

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

  it("accepts foreground masks with additional non-person categories", () => {
    const labels = new Uint8Array([0, 1, 2, 1]);
    const mask = createValidatedPersonMask(labels, 2, 2, 1);

    expect(Array.from(mask.data).filter((_value, index) => index % 4 === 3))
      .toEqual([0, 255, 0, 255]);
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

  it("downloads local MP4 and WebM copies with matching extensions and revokes their URLs", () => {
    const mp4 = new Blob(["mp4"], { type: "video/mp4" });
    const webm = new Blob(["webm"], { type: "video/webm;codecs=vp9,opus" });
    const createObjectURL = vi.fn()
      .mockReturnValueOnce("blob:recording-mp4")
      .mockReturnValueOnce("blob:recording-webm");
    const revokeObjectURL = vi.fn();
    const downloads = [];

    vi.useFakeTimers();
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function click() {
      downloads.push({ href: this.href, filename: this.download });
    });

    const savedAt = new Date("2026-12-05T19:00:00.000Z");
    downloadRecordedVideo(mp4, savedAt);
    downloadRecordedVideo(webm, savedAt);

    expect(downloads).toEqual([
      { href: "blob:recording-mp4", filename: "webinar-recording-2026-12-05T19-00-00-000Z.mp4" },
      { href: "blob:recording-webm", filename: "webinar-recording-2026-12-05T19-00-00-000Z.webm" },
    ]);

    vi.runAllTimers();
    expect(revokeObjectURL.mock.calls).toEqual([["blob:recording-mp4"], ["blob:recording-webm"]]);
  });

  it("keeps capture unavailable when this browser has no screen-share API", async () => {
    render(<WebinarStudio onClose={vi.fn()} onVideoReady={vi.fn()} />);
    const prepareButton = await screen.findByRole("button", { name: /Share screen and prepare/ });
    expect(prepareButton.disabled).toBe(true);
    expect(screen.getByText(/Record your screen and camera for later playback/)).toBeTruthy();
  });

  it("loads segmentation when blur is selected after capture has started", async () => {
    const makeStream = (track) => ({
      getTracks: () => [track],
      getVideoTracks: () => track.kind === "video" ? [track] : [],
      getAudioTracks: () => track.kind === "audio" ? [track] : [],
    });
    const screenTrack = {
      kind: "video",
      getSettings: () => ({ width: 1280, height: 720 }),
      addEventListener: vi.fn(),
      stop: vi.fn(),
    };
    const cameraTrack = { kind: "video", stop: vi.fn() };
    const microphoneTrack = { kind: "audio", stop: vi.fn() };
    const mediaDevicesDescriptor = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getDisplayMedia: vi.fn(async () => makeStream(screenTrack)),
        getUserMedia: vi.fn(async ({ video }) => makeStream(video ? cameraTrack : microphoneTrack)),
      },
    });
    vi.stubGlobal("MediaRecorder", class MediaRecorder {
      static isTypeSupported() { return true; }
    });
    vi.stubGlobal("MediaStream", class MediaStream {
      constructor(tracks) { this.tracks = tracks; }
      getTracks() { return this.tracks; }
    });
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    vi.spyOn(window, "requestAnimationFrame").mockReturnValue(1);
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
    const segmenter = { close: vi.fn(), getLabels: () => ["background", "person"] };
    segmentationApi.createFromOptions.mockResolvedValue(segmenter);

    try {
      render(<WebinarStudio onClose={vi.fn()} onVideoReady={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Teleprompter script"), {
      target: { value: "Opening remarks\nSecond line" }
    });
      fireEvent.click(await screen.findByRole("button", { name: /Share screen and prepare/ }));
      fireEvent.click(await screen.findByRole("button", { name: "Blur background" }));

      await waitFor(() => expect(segmentationApi.createFromOptions).toHaveBeenCalled());
      await waitFor(() => expect(screen.queryByText(/Preparing background segmentation/)).toBeNull());
    const overlay = await screen.findByRole("region", { name: "Teleprompter overlay" });
    expect(document.querySelector("canvas").contains(overlay)).toBe(false);
    expect(screen.getByRole("button", { name: "Start teleprompter" }).disabled).toBe(false);

    fireEvent.change(screen.getByLabelText("Teleprompter speed"), { target: { value: "72" } });
    fireEvent.change(screen.getByLabelText("Teleprompter font size"), { target: { value: "38" } });
    fireEvent.change(screen.getByLabelText("Teleprompter transparency"), { target: { value: "60" } });
    expect(overlay.style.fontSize).toBe("38px");
    expect(overlay.style.backgroundColor).toBe("rgba(15, 23, 42, 0.6)");

    fireEvent.click(screen.getByRole("button", { name: "Start teleprompter" }));
    expect(screen.getByRole("button", { name: "Pause teleprompter" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Pause teleprompter" }));
    expect(screen.getByRole("button", { name: "Start teleprompter" })).toBeTruthy();
    expect(screen.getByText(/PowerPoint.*no connection/s)).toBeTruthy();
    } finally {
      cleanup();
      if (mediaDevicesDescriptor) {
        Object.defineProperty(navigator, "mediaDevices", mediaDevicesDescriptor);
      } else {
        delete navigator.mediaDevices;
      }
    }
  });
});
