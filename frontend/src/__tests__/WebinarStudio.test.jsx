// @vitest-environment jsdom

import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import WebinarStudio, {
  clampPipGeometry,
  clampSplitRatio,
  createValidatedPersonConfidenceMask,
  createValidatedPersonMask,
  downloadRecordedVideo,
  getPersonCategoryIndex,
  getPipRect,
  getSupportedRecordingMimeTypes,
  movePipGeometry,
  normalizePowerPointTextStyles,
  resizePipGeometry,
} from "../components/WebinarStudio.jsx";

vi.mock("../api/webinars.js", () => ({
  uploadWebinarVideo: vi.fn(),
}));

const segmentationApi = vi.hoisted(() => ({
  createFromOptions: vi.fn(),
}));

const powerPointApi = vi.hoisted(() => ({
  init: vi.fn(),
  render: vi.fn(),
}));

vi.mock("pptx-preview", () => ({
  init: powerPointApi.init,
}));

vi.mock("html2canvas", () => ({
  default: powerPointApi.render,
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
  it("prefers native MP4 recording and keeps WebM as a fallback", () => {
    const mp4AndWebmSupported = getSupportedRecordingMimeTypes(
      (type) => type.startsWith("video/mp4") || type.startsWith("video/webm")
    );
    expect(mp4AndWebmSupported[0]).toBe("video/mp4;codecs=avc1.42E01E,mp4a.40.2");

    const onlyWebmSupported = getSupportedRecordingMimeTypes(
      (type) => type.startsWith("video/webm")
    );
    expect(onlyWebmSupported[0]).toBe("video/webm;codecs=vp9,opus");
  });

  it("keeps the Selfie Segmenter's person category and removes its background category", () => {
    const labels = new Uint8Array(100).fill(0);
    for (let y = 2; y < 8; y += 1) {
      for (let x = 2; x < 8; x += 1) labels[y * 10 + x] = 1;
    }

    const mask = createValidatedPersonMask(labels, 10, 10, 1);

    expect(mask.data[(5 * 10 + 5) * 4 + 3]).toBe(255);
    expect(mask.data[3]).toBe(0);
  });

  it("uses the model label order to find the person category", () => {
    expect(getPersonCategoryIndex(["background", "person"])).toBe(1);
    expect(getPersonCategoryIndex(["Person", "background"])).toBe(0);
    expect(getPersonCategoryIndex([])).toBe(1);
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

  it("uses person confidence as a soft foreground alpha and rejects empty masks", () => {
    const mask = createValidatedPersonConfidenceMask(new Float32Array([0, 0.25, 0.5, 1]), 2, 2);

    expect(Array.from(mask.data).filter((_value, index) => index % 4 === 3))
      .toEqual([0, 64, 128, 255]);
    expect(createValidatedPersonConfidenceMask(new Float32Array(4), 2, 2)).toBeNull();
    expect(createValidatedPersonConfidenceMask(new Float32Array(3), 2, 2)).toBeNull();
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

  it("preserves paragraph default formatting and Latin typefaces in PowerPoint text", () => {
    const textBody = {
      source: {
        "a:p": {
          "a:pPr": {
            "a:defRPr": {
              attrs: { b: "1", sz: "2400" },
              "a:latin": { attrs: { typeface: "Aptos Display" } },
            },
          },
          "a:r": [
            { "a:rPr": {}, "a:t": "Default styled title" },
            {
              "a:rPr": { "a:latin": { attrs: { typeface: "Aptos" } } },
              "a:t": "Body font",
            },
          ],
        },
      },
      paragraphs: [{
        props: { defRPr: { bold: true, size: 24 } },
        inheritRProps: { color: "#123456" },
        rows: [
          { text: "Default styled title", props: {} },
          { text: "Body font", props: {} },
        ],
      }],
    };
    const presentation = {
      slides: [{ nodes: [{ textBody }] }],
      slideLayouts: [],
      slideMaster: [],
    };

    normalizePowerPointTextStyles(presentation);

    expect(textBody.paragraphs[0].rows[0].props).toMatchObject({
      bold: true,
      size: 24,
      typeface: "Aptos Display",
    });
    expect(textBody.paragraphs[0].rows[1].props).toMatchObject({
      bold: true,
      typeface: "Aptos",
    });
    expect(textBody.paragraphs[0].inheritRProps.color).toBe("#123456");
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
    expect(screen.getByText(/Record your presentation and camera for later playback/)).toBeTruthy();
  });

  it("rejects legacy PowerPoint files with a clear format message", async () => {
    render(<WebinarStudio onClose={vi.fn()} onVideoReady={vi.fn()} />);
    fireEvent.click(screen.getByRole("tab", { name: "Slides" }));
    fireEvent.change(screen.getByLabelText("Upload PowerPoint"), {
      target: { files: [new File(["legacy"], "slides.ppt")] },
    });

    expect((await screen.findByRole("alert")).textContent).toMatch(/Legacy .ppt files are not supported/);
  });

  it("loads a PPTX preview, navigates slides, and enables recording without screen sharing", async () => {
    powerPointApi.init.mockReset();
    powerPointApi.render.mockReset();
    let previewer;
    powerPointApi.init.mockImplementation((container) => {
      previewer = {
        wrapper: container,
        slideCount: 4,
        currentIndex: -1,
        preview: vi.fn(async () => previewer.renderSingleSlide(0)),
        renderSingleSlide: vi.fn((index) => {
          previewer.currentIndex = index;
          const slide = document.createElement("div");
          slide.className = `pptx-preview-slide-wrapper-${index}`;
          container.replaceChildren(slide);
        }),
        destroy: vi.fn(),
      };
      return previewer;
    });
    powerPointApi.render.mockImplementation(async (slide) => {
      expect(slide.closest("[hidden]")).toBeNull();
      const canvas = document.createElement("canvas");
      canvas.width = 960;
      canvas.height = 540;
      canvas.toDataURL = vi.fn(() => "data:image/png;base64,c2xpZGU=");
      return canvas;
    });
    vi.stubGlobal("MediaRecorder", class MediaRecorder {
      static isTypeSupported() { return true; }
      constructor() {
        this.state = "inactive";
        this.mimeType = "video/webm";
        this.listeners = {};
      }
      addEventListener(type, listener) { this.listeners[type] = listener; }
      start() { this.state = "recording"; }
      pause() { this.state = "paused"; }
      resume() { this.state = "recording"; }
      stop() {
        this.state = "inactive";
        this.listeners.stop?.();
      }
    });
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      if (callback.name !== "draw") callback(0);
      return 1;
    });
    const streamDescriptor = Object.getOwnPropertyDescriptor(window, "MediaStream");
    const captureStreamDescriptor = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, "captureStream");
    vi.stubGlobal("MediaStream", class MediaStream {
      constructor(tracks = []) { this.tracks = tracks; }
      getTracks() { return this.tracks; }
      getAudioTracks() { return this.tracks.filter((track) => track.kind === "audio"); }
      getVideoTracks() { return this.tracks.filter((track) => track.kind === "video"); }
    });
    Object.defineProperty(HTMLCanvasElement.prototype, "captureStream", {
      configurable: true,
      value: vi.fn()
        .mockImplementationOnce(() => { throw new Error("Canvas capture failed."); })
        .mockImplementation(() => ({ getVideoTracks: () => [{ kind: "video", stop: vi.fn() }] })),
    });

    render(<WebinarStudio onClose={vi.fn()} onVideoReady={vi.fn()} />);
    fireEvent.click(screen.getByRole("tab", { name: "Slides" }));
    const presentation = new File(["pptx"], "presentation.pptx");
    Object.defineProperty(presentation, "arrayBuffer", {
      value: vi.fn(async () => new ArrayBuffer(4)),
    });
    fireEvent.change(screen.getByLabelText("Upload PowerPoint"), {
      target: { files: [presentation] },
    });

    expect(await within(screen.getByRole("dialog")).findByText("Slide 1 of 4")).toBeTruthy();
    expect(within(screen.getByRole("dialog")).getByRole("img", { name: "PowerPoint slide 1" }).getAttribute("src"))
      .toBe("data:image/png;base64,c2xpZGU=");
    expect(screen.getByRole("button", { name: "Prepare recording" }).disabled).toBe(false);

    fireEvent.keyDown(document, { key: "Escape" });
    const stageControls = within(screen.getByRole("region", { name: "Stage slide controls" }));
    let rejectSlideRender;
    powerPointApi.render.mockImplementationOnce(() => new Promise((_resolve, reject) => {
      rejectSlideRender = reject;
    }));
    fireEvent.click(stageControls.getByRole("button", { name: "Next slide" }));
    await waitFor(() => expect(powerPointApi.render).toHaveBeenCalledTimes(2));
    expect(stageControls.getByRole("button", { name: "Next slide" }).disabled).toBe(true);
    await act(async () => { rejectSlideRender(new Error("Slide rendering failed.")); });
    expect(stageControls.getByText("Slide 1 of 4")).toBeTruthy();
    expect(previewer.renderSingleSlide).toHaveBeenLastCalledWith(0);
    fireEvent.click(screen.getByRole("tab", { name: "Slides" }));
    expect((await within(screen.getByRole("dialog")).findByRole("alert")).textContent)
      .toMatch(/Slide rendering failed/);
    fireEvent.keyDown(document, { key: "Escape" });

    fireEvent.click(stageControls.getByRole("button", { name: "Next slide" }));
    expect(await stageControls.findByText("Slide 2 of 4")).toBeTruthy();
    fireEvent.click(stageControls.getByRole("button", { name: "Previous slide" }));
    expect(await stageControls.findByText("Slide 1 of 4")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Slides" }));

    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Next slide" }));

    expect(await within(screen.getByRole("dialog")).findByText("Slide 2 of 4")).toBeTruthy();
    expect(previewer.renderSingleSlide).toHaveBeenLastCalledWith(1);
    expect(within(screen.getByRole("dialog")).getByRole("button", { name: "Previous slide" }).disabled).toBe(false);
    fireEvent.keyDown(document.body, { key: "ArrowRight" });
    expect(within(screen.getByRole("dialog")).getByText("Slide 2 of 4")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.keyDown(document.body, { key: "ArrowRight" });
    await waitFor(() => expect(previewer.renderSingleSlide).toHaveBeenLastCalledWith(2));
    fireEvent.click(screen.getByRole("tab", { name: "Slides" }));
    expect(await within(screen.getByRole("dialog")).findByText("Slide 3 of 4")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.keyDown(document.body, { key: "ArrowLeft" });
    await waitFor(() => expect(previewer.renderSingleSlide).toHaveBeenLastCalledWith(1));
    fireEvent.click(screen.getByRole("tab", { name: "Camera" }));
    fireEvent.click(screen.getByLabelText("Include webcam in composition"));
    fireEvent.click(screen.getByLabelText("Include microphone"));
    fireEvent.click(screen.getByRole("tab", { name: "Slides" }));
    fireEvent.click(screen.getByRole("button", { name: "Prepare recording" }));
    fireEvent.click(await screen.findByRole("button", { name: "Start recording" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Canvas capture failed/);
    fireEvent.click(screen.getByRole("button", { name: "Prepare recording" }));
    fireEvent.click(await screen.findByRole("button", { name: "Start recording" }));
    fireEvent.change(screen.getByLabelText("Seconds per slide"), { target: { value: "5" } });
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: /Start timed slides/ }));

    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(screen.getByRole("button", { name: "Pause timed slides (4s)" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(screen.getByRole("button", { name: "Pause timed slides (4s)" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    for (let second = 0; second < 4; second += 1) {
      await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    }
    expect(within(screen.getByRole("dialog")).getByText("Slide 3 of 4")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Stop" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(within(screen.getByRole("dialog")).getByText("Slide 3 of 4")).toBeTruthy();
    if (streamDescriptor) {
      Object.defineProperty(window, "MediaStream", streamDescriptor);
    } else {
      delete window.MediaStream;
    }
    if (captureStreamDescriptor) {
      Object.defineProperty(HTMLCanvasElement.prototype, "captureStream", captureStreamDescriptor);
    } else {
      delete HTMLCanvasElement.prototype.captureStream;
    }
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
      fireEvent.click(screen.getByRole("tab", { name: "Script" }));
      fireEvent.change(screen.getByLabelText("Teleprompter script"), {
        target: { value: "Opening remarks\nSecond line" },
      });
      fireEvent.click(await screen.findByRole("button", { name: /Share screen and prepare/ }));
      fireEvent.click(screen.getByRole("tab", { name: "Camera" }));
      fireEvent.click(await screen.findByRole("button", { name: "Blur background" }));
      const blurSlider = screen.getByLabelText("Background blur amount");
      expect(blurSlider.value).toBe("22");
      fireEvent.change(blurSlider, { target: { value: "32" } });
      expect(screen.getByText("32px")).toBeTruthy();

      await waitFor(() => expect(segmentationApi.createFromOptions).toHaveBeenCalled());
      await waitFor(() => expect(screen.queryByText(/Preparing background segmentation/)).toBeNull());
      fireEvent.click(screen.getByRole("tab", { name: "Script" }));
      const overlay = await screen.findByRole("region", { name: "Teleprompter overlay" });
      const overlayControls = within(overlay);
      expect(document.querySelector("canvas").contains(overlay)).toBe(false);
      expect(overlay.lastElementChild.className).toContain("overflow-y-auto");
      expect(overlayControls.getByRole("button", { name: "Start teleprompter" })).toBeTruthy();
      expect(overlayControls.getByRole("button", { name: "Reset teleprompter" })).toBeTruthy();
      fireEvent.click(overlayControls.getByRole("button", { name: "Increase teleprompter speed" }));
      expect(screen.getByLabelText("Teleprompter speed").value).toBe("41");

      fireEvent.change(screen.getByLabelText("Teleprompter speed"), { target: { value: "72" } });
      fireEvent.change(screen.getByLabelText("Teleprompter font size"), { target: { value: "38" } });
      fireEvent.change(screen.getByLabelText("Teleprompter transparency"), { target: { value: "60" } });
      fireEvent.change(screen.getByLabelText("Teleprompter overlay width"), { target: { value: "82" } });
      fireEvent.change(screen.getByLabelText("Teleprompter overlay height"), { target: { value: "45" } });
      expect(overlay.style.fontSize).toBe("38px");
      expect(overlay.style.backgroundColor).toBe("rgba(15, 23, 42, 0.6)");
      expect(overlay.style.width).toBe("82%");
      expect(overlay.style.height).toBe("45%");

      fireEvent.click(overlayControls.getByRole("button", { name: "Start teleprompter" }));
      expect(overlayControls.getByRole("button", { name: "Pause teleprompter" })).toBeTruthy();
      fireEvent.click(overlayControls.getByRole("button", { name: "Pause teleprompter" }));
      expect(overlayControls.getByRole("button", { name: "Start teleprompter" })).toBeTruthy();
      fireEvent.click(screen.getByRole("tab", { name: "Slides" }));
      expect(screen.getByText(/Upload a \.pptx file to preview and control its slides here/)).toBeTruthy();
    } finally {
      cleanup();
      if (mediaDevicesDescriptor) {
        Object.defineProperty(navigator, "mediaDevices", mediaDevicesDescriptor);
      } else {
        delete navigator.mediaDevices;
      }
    }
  });

  it("closes settings with Escape and backdrop clicks", () => {
    render(<WebinarStudio onClose={vi.fn()} onVideoReady={vi.fn()} />);
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: "Script" }));
    expect(screen.getByRole("dialog", { name: "Script" })).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(screen.getByRole("tab", { name: "Setup" }));
    expect(screen.getByRole("heading", { name: "Capture & permissions" })).toBeTruthy();
    fireEvent.click(screen.getByRole("dialog").parentElement);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
