import React, { useEffect, useRef, useState } from "react";
import { FiCamera, FiChevronLeft, FiChevronRight, FiDownload, FiMinus, FiMonitor, FiPause, FiPlay, FiPlus, FiSquare, FiUpload, FiX } from "react-icons/fi";
import { uploadWebinarVideo } from "../api/webinars.js";

const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite";
const WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm";
const MIME_TYPES = [
  "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
  "video/mp4",
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm",
];

const getRecordedVideoExtension = (type) => type?.toLowerCase().includes("mp4") ? "mp4" : "webm";

export const getSupportedRecordingMimeTypes = (isTypeSupported) =>
  MIME_TYPES.filter((type) => typeof isTypeSupported === "function" && isTypeSupported(type));

export const downloadRecordedVideo = (blob, timestamp = new Date()) => {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const filenameTimestamp = timestamp.toISOString().replace(/[:.]/g, "-");
  link.href = objectUrl;
  link.download = `webinar-recording-${filenameTimestamp}.${getRecordedVideoExtension(blob.type)}`;
  link.style.display = "none";
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }
};

const MIN_PIP_WIDTH = 0.16;
const MAX_PIP_WIDTH = 0.45;
const MIN_SPLIT_RATIO = 0.25;
const MAX_SPLIT_RATIO = 0.75;

export const clampPipGeometry = (geometry, aspectRatio, shape = "rounded") => {
  const requestedWidth = Number(geometry.width);
  const maxWidth = Math.max(MIN_PIP_WIDTH, Math.min(
    MAX_PIP_WIDTH,
    shape === "circle" ? 1 / aspectRatio : aspectRatio,
  ));
  const width = Math.min(maxWidth, Math.max(MIN_PIP_WIDTH, Number.isFinite(requestedWidth) ? requestedWidth : 0.25));
  const height = shape === "circle" ? width * aspectRatio : width / aspectRatio;
  return {
    x: Math.min(1 - width, Math.max(0, Number(geometry.x) || 0)),
    y: Math.min(1 - height, Math.max(0, Number(geometry.y) || 0)),
    width,
  };
};

export const movePipGeometry = (geometry, deltaX, deltaY, aspectRatio, shape) =>
  clampPipGeometry({
    ...geometry,
    x: geometry.x + deltaX,
    y: geometry.y + deltaY,
  }, aspectRatio, shape);

export const resizePipGeometry = (geometry, width, aspectRatio, shape) =>
  clampPipGeometry({ ...geometry, width }, aspectRatio, shape);

export const getPipRect = (geometry, canvasWidth, canvasHeight, shape = "rounded") => {
  const rect = clampPipGeometry(geometry, canvasWidth / canvasHeight, shape);
  return {
    x: rect.x * canvasWidth,
    y: rect.y * canvasHeight,
    width: rect.width * canvasWidth,
    height: (shape === "circle"
      ? rect.width * canvasWidth
      : rect.width * canvasWidth * (canvasHeight / canvasWidth)),
  };
};

export const clampSplitRatio = (ratio) => {
  const requestedRatio = Number(ratio);
  return Math.min(MAX_SPLIT_RATIO, Math.max(MIN_SPLIT_RATIO, Number.isFinite(requestedRatio) ? requestedRatio : 0.5));
};

export const SELFIE_PERSON_CATEGORY_INDEX = 1;

export const getPersonCategoryIndex = (labels = []) => {
  const personIndex = labels.findIndex((label) => label.trim().toLowerCase() === "person");
  return personIndex >= 0 ? personIndex : SELFIE_PERSON_CATEGORY_INDEX;
};

const getXmlItems = (parent, key) => {
  const items = parent?.[key];
  if (!items) return [];
  return Array.isArray(items) ? items : [items];
};

const getLatinTypeface = (properties) => properties?.["a:latin"]?.attrs?.typeface;

const normalizeTextBodyStyles = (textBody) => {
  if (!textBody?.paragraphs) return;
  const sourceParagraphs = getXmlItems(textBody.source, "a:p");

  textBody.paragraphs.forEach((paragraph, paragraphIndex) => {
    const sourceParagraph = sourceParagraphs[paragraphIndex];
    const sourceProperties = sourceParagraph?.["a:pPr"]?.["a:defRPr"];
    const defaultProperties = {
      ...paragraph.props?.defRPr,
      ...(getLatinTypeface(sourceProperties)
        ? { typeface: getLatinTypeface(sourceProperties) }
        : {}),
    };
    paragraph.inheritRProps = { ...paragraph.inheritRProps, ...defaultProperties };

    const sourceRuns = getXmlItems(sourceParagraph, "a:r");
    let runIndex = 0;
    paragraph.rows?.forEach((row) => {
      if (row.isBr) return;
      const sourceRun = sourceRuns[runIndex];
      runIndex += 1;
      const typeface = getLatinTypeface(sourceRun?.["a:rPr"]);
      row.props = {
        ...defaultProperties,
        ...row.props,
        ...(typeface ? { typeface } : {}),
      };
    });
  });
};

export const normalizePowerPointTextStyles = (presentation) => {
  const visited = new Set();
  const normalizeNodes = (nodes) => {
    nodes?.forEach((node) => {
      if (!node || visited.has(node)) return;
      visited.add(node);
      normalizeTextBodyStyles(node.textBody);
      normalizeNodes(node.nodes);
    });
  };

  presentation?.slideMaster?.forEach((master) => normalizeNodes(master.nodes));
  presentation?.slideLayouts?.forEach((layout) => normalizeNodes(layout.nodes));
  presentation?.slides?.forEach((slide) => normalizeNodes(slide.nodes));
};

export const createValidatedPersonMask = (labels, width, height, personLabel) => {
  if (!width || !height || labels.length !== width * height
    || !Number.isInteger(personLabel) || personLabel < 0) return null;
  const counts = new Map();
  labels.forEach((label) => counts.set(label, (counts.get(label) || 0) + 1));
  if (!counts.has(personLabel)) return null;
  const rgba = new Uint8ClampedArray(labels.length * 4);
  labels.forEach((label, index) => {
    const offset = index * 4;
    rgba[offset] = 255;
    rgba[offset + 1] = 255;
    rgba[offset + 2] = 255;
    rgba[offset + 3] = label === personLabel ? 255 : 0;
  });
  return { data: rgba, width, height, personLabel };
};

export const createValidatedPersonConfidenceMask = (confidence, width, height) => {
  if (!width || !height || confidence.length !== width * height) return null;
  const rgba = new Uint8ClampedArray(confidence.length * 4);
  let hasForeground = false;
  confidence.forEach((value, index) => {
    const alpha = Math.round(Math.min(1, Math.max(0, value)) * 255);
    if (alpha > 0) hasForeground = true;
    const offset = index * 4;
    rgba[offset] = 255;
    rgba[offset + 1] = 255;
    rgba[offset + 2] = 255;
    rgba[offset + 3] = alpha;
  });
  return hasForeground ? { data: rgba, width, height } : null;
};

const getCoverCrop = (sourceWidth, sourceHeight, targetWidth, targetHeight) => {
  const sourceRatio = sourceWidth / sourceHeight;
  const targetRatio = targetWidth / targetHeight;
  if (sourceRatio > targetRatio) {
    const cropWidth = sourceHeight * targetRatio;
    return { x: (sourceWidth - cropWidth) / 2, y: 0, width: cropWidth, height: sourceHeight };
  }
  const cropHeight = sourceWidth / targetRatio;
  return { x: 0, y: (sourceHeight - cropHeight) / 2, width: sourceWidth, height: cropHeight };
};

const drawCover = (context, source, x, y, width, height) => {
  const sourceWidth = source.videoWidth || source.width;
  const sourceHeight = source.videoHeight || source.height;
  if (!sourceWidth || !sourceHeight) return null;
  const crop = getCoverCrop(sourceWidth, sourceHeight, width, height);
  context.drawImage(source, crop.x, crop.y, crop.width, crop.height, x, y, width, height);
  return crop;
};

const drawAlignedMask = (context, mask, sourceWidth, sourceHeight, crop, width, height) => {
  const scaleX = mask.width / sourceWidth;
  const scaleY = mask.height / sourceHeight;
  context.drawImage(
    mask,
    crop.x * scaleX,
    crop.y * scaleY,
    crop.width * scaleX,
    crop.height * scaleY,
    0,
    0,
    width,
    height,
  );
};

const drawContain = (context, source, x, y, width, height) => {
  const sourceWidth = source.videoWidth || source.width;
  const sourceHeight = source.videoHeight || source.height;
  if (!sourceWidth || !sourceHeight) return;
  const scale = Math.min(width / sourceWidth, height / sourceHeight);
  const drawWidth = sourceWidth * scale;
  const drawHeight = sourceHeight * scale;
  context.drawImage(
    source,
    x + (width - drawWidth) / 2,
    y + (height - drawHeight) / 2,
    drawWidth,
    drawHeight
  );
};

const createSegmenter = async () => {
  const { FilesetResolver, ImageSegmenter } = await import("@mediapipe/tasks-vision");
  const vision = await FilesetResolver.forVisionTasks(WASM_URL);
  const options = {
    baseOptions: { modelAssetPath: MODEL_URL, delegate: "GPU" },
    runningMode: "VIDEO",
    outputCategoryMask: true,
    outputConfidenceMasks: true,
  };
  try {
    return await ImageSegmenter.createFromOptions(vision, options);
  } catch (gpuError) {
    try {
      return await ImageSegmenter.createFromOptions(vision, {
        ...options,
        baseOptions: { ...options.baseOptions, delegate: "CPU" },
      });
    } catch (cpuError) {
      throw new Error(`Virtual background could not start: ${cpuError.message || gpuError.message}`);
    }
  }
};

const formatRecordingTime = (seconds) =>
  `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

export default function WebinarStudio({ onClose, onVideoReady, standalone = false }) {
  const canvasRef = useRef(null);
  const screenVideoRef = useRef(null);
  const cameraVideoRef = useRef(null);
  const recordedVideoRef = useRef(null);
  const screenStreamRef = useRef(null);
  const cameraStreamRef = useRef(null);
  const micStreamRef = useRef(null);
  const mixedStreamRef = useRef(null);
  const audioContextRef = useRef(null);
  const segmenterRef = useRef(null);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const maskCanvasRef = useRef(null);
  const maskImageRef = useRef(null);
  const backgroundImageRef = useRef(null);
  const animationRef = useRef(0);
  const previewUrlRef = useRef("");
  const settingsRef = useRef({});
  const pipDragRef = useRef(null);
  const teleprompterScrollRef = useRef(null);
  const pptxWrapperRef = useRef(null);
  const pptxPreviewerRef = useRef(null);
  const pptSlideCanvasRef = useRef(null);
  const pptGenerationRef = useRef(0);
  const slideNavigationRef = useRef(false);
  const segmentationFailedRef = useRef(false);
  const segmenterLoadRef = useRef(null);
  const captureGenerationRef = useRef(0);

  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [microphoneEnabled, setMicrophoneEnabled] = useState(true);
  const [pictureInPicture, setPictureInPicture] = useState(true);
  const [layoutMode, setLayoutMode] = useState(standalone ? "side-by-side" : "pip");
  const [pipGeometry, setPipGeometry] = useState({ x: 0.72, y: 0.66, width: 0.25 });
  const [pipShape, setPipShape] = useState("rounded");
  const [splitRatio, setSplitRatio] = useState(standalone ? 0.25 : 0.4);
  const [presenterSide, setPresenterSide] = useState(standalone ? "left" : "right");
  const [stageFill, setStageFill] = useState("#111827");
  const [backgroundMode, setBackgroundMode] = useState("original");
  const [blurAmount, setBlurAmount] = useState(22);
  const [backgroundFile, setBackgroundFile] = useState("");
  const [segmentationReady, setSegmentationReady] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [starting, setStarting] = useState(false);
  const [recordingState, setRecordingState] = useState("idle");
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [mimeType, setMimeType] = useState("");
  const [recordedBlob, setRecordedBlob] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState("");
  const [studioNotice, setStudioNotice] = useState("");
  const [activeStudioTab, setActiveStudioTab] = useState(null);
  const [teleprompterScript, setTeleprompterScript] = useState("");
  const [teleprompterPlaying, setTeleprompterPlaying] = useState(false);
  const [teleprompterSpeed, setTeleprompterSpeed] = useState(36);
  const [teleprompterFontSize, setTeleprompterFontSize] = useState(28);
  const [teleprompterOpacity, setTeleprompterOpacity] = useState(80);
  const [teleprompterWidth, setTeleprompterWidth] = useState(70);
  const [teleprompterHeight, setTeleprompterHeight] = useState(32);
  const [powerPointSlideCount, setPowerPointSlideCount] = useState(0);
  const [powerPointCurrentSlide, setPowerPointCurrentSlide] = useState(0);
  const [powerPointLoading, setPowerPointLoading] = useState(false);
  const [powerPointNavigating, setPowerPointNavigating] = useState(false);
  const [powerPointPreviewUrl, setPowerPointPreviewUrl] = useState("");
  const [powerPointError, setPowerPointError] = useState("");
  const [autoAdvance, setAutoAdvance] = useState(false);
  const [slideDuration, setSlideDuration] = useState(30);
  const [slideSecondsRemaining, setSlideSecondsRemaining] = useState(30);
  const [compatibility, setCompatibility] = useState({
    screen: false,
    camera: false,
    recorder: false,
    secure: false,
  });

  settingsRef.current = {
    backgroundMode, pictureInPicture, cameraEnabled, layoutMode, pipGeometry,
    pipShape, splitRatio, presenterSide, stageFill, blurAmount, watermark: standalone,
    presentationCanvas: pptSlideCanvasRef.current,
  };

  useEffect(() => {
    const supportedTypes = typeof MediaRecorder !== "undefined" && typeof MediaRecorder.isTypeSupported === "function"
      ? getSupportedRecordingMimeTypes(MediaRecorder.isTypeSupported.bind(MediaRecorder))
      : [];
    setCompatibility({
      screen: Boolean(navigator.mediaDevices?.getDisplayMedia),
      camera: Boolean(navigator.mediaDevices?.getUserMedia),
      recorder: typeof MediaRecorder !== "undefined",
      secure: window.isSecureContext || window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1",
    });
    setMimeType(supportedTypes[0] || "");
    if (!supportedTypes.length && typeof MediaRecorder !== "undefined") {
      setStudioNotice("This browser will use its default recording format.");
    }
  }, []);

  useEffect(() => {
    if (!recordedBlob || !recordedVideoRef.current) return undefined;
    const objectUrl = URL.createObjectURL(recordedBlob);
    previewUrlRef.current = objectUrl;
    recordedVideoRef.current.src = objectUrl;
    return () => {
      URL.revokeObjectURL(objectUrl);
      if (previewUrlRef.current === objectUrl) previewUrlRef.current = "";
    };
  }, [recordedBlob]);

  useEffect(() => {
    if (recordingState !== "recording") return undefined;
    const timer = window.setInterval(() => setRecordingSeconds((seconds) => seconds + 1), 1000);
    return () => window.clearInterval(timer);
  }, [recordingState]);

  useEffect(() => {
    if (!capturing && teleprompterPlaying) {
      setTeleprompterPlaying(false);
      return undefined;
    }
    if (!capturing || !teleprompterPlaying || !teleprompterScript.trim()) return undefined;

    let frame = 0;
    let previousTimestamp = 0;
    const scroll = (timestamp) => {
      const element = teleprompterScrollRef.current;
      if (!element) return;
      if (previousTimestamp) {
        element.scrollTop += ((timestamp - previousTimestamp) / 1000) * teleprompterSpeed;
        if (element.scrollTop + element.clientHeight >= element.scrollHeight) {
          setTeleprompterPlaying(false);
          return;
        }
      }
      previousTimestamp = timestamp;
      frame = requestAnimationFrame(scroll);
    };
    frame = requestAnimationFrame(scroll);
    return () => cancelAnimationFrame(frame);
  }, [capturing, teleprompterPlaying, teleprompterScript, teleprompterSpeed]);

  useEffect(() => {
    if (!["recording", "paused"].includes(recordingState)) setAutoAdvance(false);
  }, [recordingState]);

  useEffect(() => {
    const handleStudioKeyDown = (event) => {
      const dialog = document.querySelector('[role="dialog"]');
      const settingsOpen = Boolean(dialog && !dialog.closest("[hidden]"));
      if (event.key === "Escape") {
        if (settingsOpen) setActiveStudioTab(null);
        return;
      }
      if (settingsOpen
        || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")
        || event.altKey || event.ctrlKey || event.metaKey || event.repeat) return;
      const target = event.target;
      if (target instanceof Element
        && target.closest("input, textarea, select, [contenteditable='true'], [role='dialog'], canvas")) return;
      if (!powerPointSlideCount || powerPointLoading || powerPointNavigating) return;
      event.preventDefault();
      movePowerPointSlide(event.key === "ArrowLeft" ? -1 : 1);
    };
    document.addEventListener("keydown", handleStudioKeyDown);
    return () => document.removeEventListener("keydown", handleStudioKeyDown);
  }, [powerPointSlideCount, powerPointCurrentSlide, powerPointLoading, powerPointNavigating, slideDuration]);

  useEffect(() => {
    if (!autoAdvance || recordingState !== "recording") return undefined;
    const timer = window.setInterval(() => {
      if (slideNavigationRef.current) return;
      if (slideSecondsRemaining > 1) {
        setSlideSecondsRemaining(slideSecondsRemaining - 1);
      } else if (powerPointCurrentSlide >= powerPointSlideCount - 1) {
        setAutoAdvance(false);
        setSlideSecondsRemaining(slideDuration);
      } else {
        const nextSlide = powerPointCurrentSlide + 1;
        showPowerPointSlide(nextSlide).then((rendered) => {
          if (!rendered) setAutoAdvance(false);
        });
        setSlideSecondsRemaining(slideDuration);
        if (nextSlide >= powerPointSlideCount - 1) setAutoAdvance(false);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [autoAdvance, recordingState, powerPointCurrentSlide, powerPointSlideCount, slideDuration, slideSecondsRemaining]);

  useEffect(() => () => {
    pptGenerationRef.current += 1;
    pptxPreviewerRef.current?.destroy();
    pptxPreviewerRef.current = null;
  }, []);

  useEffect(() => {
    if (
      !capturing
      || backgroundMode === "original"
      || !cameraStreamRef.current
      || segmenterRef.current
      || segmenterLoadRef.current
    ) return undefined;

    const generation = captureGenerationRef.current;
    let loading;
    loading = createSegmenter()
      .then((segmenter) => {
        if (generation !== captureGenerationRef.current || !cameraStreamRef.current) {
          segmenter.close();
          return;
        }
        segmenterRef.current = segmenter;
        setSegmentationReady(true);
      })
      .catch((segmentError) => {
        if (
          generation !== captureGenerationRef.current
          || !cameraStreamRef.current
          || settingsRef.current.backgroundMode === "original"
        ) return;
        segmentationFailedRef.current = true;
        setSegmentationReady(false);
        setBackgroundMode("original");
        setStudioNotice(`${segmentError.message} Continuing with the original camera background.`);
      })
      .finally(() => {
        if (segmenterLoadRef.current === loading) segmenterLoadRef.current = null;
      });
    segmenterLoadRef.current = loading;
    return undefined;
  }, [backgroundMode, capturing]);

  const cleanupCapture = () => {
    captureGenerationRef.current += 1;
    setSegmentationReady(false);
    if (animationRef.current) cancelAnimationFrame(animationRef.current);
    animationRef.current = 0;
    [screenStreamRef.current, cameraStreamRef.current, micStreamRef.current, mixedStreamRef.current]
      .filter(Boolean)
      .forEach((stream) => stream.getTracks().forEach((track) => track.stop()));
    screenStreamRef.current = null;
    cameraStreamRef.current = null;
    micStreamRef.current = null;
    mixedStreamRef.current = null;
    if (audioContextRef.current && audioContextRef.current.state !== "closed") {
      audioContextRef.current.close().catch((audioError) => {
        console.warn("Could not close the webinar studio audio context.", audioError);
      });
    }
    audioContextRef.current = null;
    if (segmenterRef.current) segmenterRef.current.close();
    segmenterRef.current = null;
    setSegmentationReady(false);
    if (screenVideoRef.current) screenVideoRef.current.srcObject = null;
    if (cameraVideoRef.current) cameraVideoRef.current.srcObject = null;
    setCapturing(false);
    setRecordingState((current) => current === "recording" || current === "paused" ? "idle" : current);
  };

  useEffect(() => () => {
    if (recorderRef.current && recorderRef.current.state !== "inactive") recorderRef.current.stop();
    cleanupCapture();
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    if (backgroundImageRef.current?.src?.startsWith("blob:")) URL.revokeObjectURL(backgroundImageRef.current.src);
  }, []);

  const createMask = (result) => {
    const personCategoryIndex = getPersonCategoryIndex(segmenterRef.current?.getLabels?.() || []);
    const confidenceMasks = result.confidenceMasks;
    const confidenceMask = confidenceMasks?.[
      confidenceMasks.length === 1 ? 0 : personCategoryIndex
    ];
    const categoryMask = result.categoryMask;
    const mask = confidenceMask
      ? createValidatedPersonConfidenceMask(
        confidenceMask.getAsFloat32Array(),
        confidenceMask.width,
        confidenceMask.height,
      )
      : null;
    const validatedMask = mask || (categoryMask && createValidatedPersonMask(
      categoryMask.getAsUint8Array(),
      categoryMask.width,
      categoryMask.height,
      personCategoryIndex,
    ));
    if (!validatedMask) return false;
    const { width, height } = validatedMask;
    if (!maskCanvasRef.current || maskCanvasRef.current.width !== width || maskCanvasRef.current.height !== height) {
      maskCanvasRef.current = document.createElement("canvas");
      maskCanvasRef.current.width = width;
      maskCanvasRef.current.height = height;
      maskImageRef.current = maskCanvasRef.current.getContext("2d", { willReadFrequently: true })
        .createImageData(width, height);
    }
    maskImageRef.current.data.set(validatedMask.data);
    maskCanvasRef.current.getContext("2d").putImageData(maskImageRef.current, 0, 0);
    return true;
  };

  const prepareCapture = async () => {
    setStarting(true);
    setError("");
    setStudioNotice("");
    captureGenerationRef.current += 1;
    let display = null;
    let camera = null;
    let microphone = null;
    try {
      if (!compatibility.secure) {
        throw new Error("Screen and camera capture require HTTPS or localhost.");
      }
      const hasPowerPointSlide = Boolean(pptSlideCanvasRef.current);
      if ((!compatibility.screen && !hasPowerPointSlide) || !compatibility.recorder) {
        throw new Error("This browser does not support screen capture or MediaRecorder.");
      }
      if (!hasPowerPointSlide) {
        display = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      }
      if (cameraEnabled) {
        if (!compatibility.camera) throw new Error("Camera capture is not supported by this browser.");
        camera = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
      if (microphoneEnabled) {
        if (!compatibility.camera) throw new Error("Microphone capture is not supported by this browser.");
        microphone = await navigator.mediaDevices.getUserMedia({ video: false, audio: true });
      }
      const screenVideo = screenVideoRef.current;
      const cameraVideo = cameraVideoRef.current;
      if (display) {
        screenVideo.srcObject = display;
        screenVideo.muted = true;
        await screenVideo.play();
      }
      if (camera && cameraVideo) {
        cameraVideo.srcObject = camera;
        cameraVideo.muted = true;
        await cameraVideo.play();
      }
      const canvas = canvasRef.current;
      const trackSettings = display?.getVideoTracks()[0]?.getSettings?.() || {};
      const sourceWidth = pptSlideCanvasRef.current?.width || Number(trackSettings.width) || 1280;
      const sourceHeight = pptSlideCanvasRef.current?.height || Number(trackSettings.height) || 720;
      const scale = Math.min(1, 1920 / sourceWidth, 1080 / sourceHeight);
      canvas.width = Math.round(sourceWidth * scale);
      canvas.height = Math.round(sourceHeight * scale);

      segmentationFailedRef.current = false;

      const audioTracks = [
        ...(display?.getAudioTracks() || []),
        ...(microphone?.getAudioTracks() || []),
      ];
      let mixedAudioTracks = [];
      if (audioTracks.length) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (AudioContextClass) {
          const audioContext = new AudioContextClass();
          audioContextRef.current = audioContext;
          await audioContext.resume();
          const destination = audioContext.createMediaStreamDestination();
          audioTracks.forEach((track) => {
            const source = audioContext.createMediaStreamSource(new MediaStream([track]));
            source.connect(destination);
          });
          mixedAudioTracks = destination.stream.getAudioTracks();
        } else {
          mixedAudioTracks = audioTracks;
        }
      }

      screenStreamRef.current = display;
      cameraStreamRef.current = camera;
      micStreamRef.current = microphone;
      display?.getVideoTracks()[0]?.addEventListener("ended", () => {
        const recorder = recorderRef.current;
        if (recorder && recorder.state !== "inactive") recorder.stop();
        else cleanupCapture();
      }, { once: true });
      const frame = {
        rawCamera: document.createElement("canvas"),
        blurredCamera: document.createElement("canvas"),
        foreground: document.createElement("canvas"),
      };
      const ensureLayerSize = (layer, width, height) => {
        const safeWidth = Math.max(1, Math.round(width));
        const safeHeight = Math.max(1, Math.round(height));
        if (layer.width !== safeWidth || layer.height !== safeHeight) {
          layer.width = safeWidth;
          layer.height = safeHeight;
        }
      };
      const failSegmentation = (reason) => {
        if (segmentationFailedRef.current) return;
        segmentationFailedRef.current = true;
        segmenterRef.current?.close();
        segmenterRef.current = null;
        setBackgroundMode("original");
        setStudioNotice(`Background segmentation could not be validated (${reason}). Continuing with the original camera.`);
      };
      const draw = (timestamp) => {
        const context = canvas.getContext("2d");
        const settings = settingsRef.current;
        context.fillStyle = settings.stageFill;
        context.fillRect(0, 0, canvas.width, canvas.height);
        const showCamera = camera && settings.cameraEnabled && settings.pictureInPicture && cameraVideo.readyState >= 2;
        const sideBySide = settings.layoutMode === "side-by-side" && showCamera;
        let cameraRect = null;
        let screenRect = { x: 0, y: 0, width: canvas.width, height: canvas.height };
        if (sideBySide) {
          const cameraWidth = Math.round(canvas.width * clampSplitRatio(settings.splitRatio));
          cameraRect = {
            x: settings.presenterSide === "left" ? 0 : canvas.width - cameraWidth,
            y: 0,
            width: cameraWidth,
            height: canvas.height,
          };
          screenRect = {
            x: settings.presenterSide === "left" ? cameraWidth : 0,
            y: 0,
            width: canvas.width - cameraWidth,
            height: canvas.height,
          };
        }
        drawContain(
          context,
          settings.presentationCanvas || screenVideo,
          screenRect.x,
          screenRect.y,
          screenRect.width,
          screenRect.height,
        );

        if (showCamera) {
          if (!sideBySide) {
            cameraRect = getPipRect(settings.pipGeometry, canvas.width, canvas.height, settings.pipShape);
          }
          const cameraCanvas = frame.rawCamera;
          ensureLayerSize(cameraCanvas, cameraRect.width, cameraRect.height);
          const cameraContext = cameraCanvas.getContext("2d");
          cameraContext.clearRect(0, 0, cameraCanvas.width, cameraCanvas.height);
          const cameraWidth = cameraVideo.videoWidth || cameraVideo.width;
          const cameraHeight = cameraVideo.videoHeight || cameraVideo.height;
          let cameraCrop = null;
          let maskUpdated = false;

          if (settings.backgroundMode !== "original" && segmenterRef.current && !segmentationFailedRef.current) {
            try {
              segmenterRef.current.segmentForVideo(cameraVideo, timestamp, (result) => {
                try {
                  maskUpdated = createMask(result);
                } finally {
                  result.close();
                }
              });
            } catch (segmentError) {
              failSegmentation(segmentError.message || "the model returned an invalid mask");
            }
          }

          if (
            settings.backgroundMode === "original"
            || !segmenterRef.current
            || segmentationFailedRef.current
            || !maskUpdated
          ) {
            cameraCrop = drawCover(cameraContext, cameraVideo, 0, 0, cameraCanvas.width, cameraCanvas.height);
          } else {
            const layered = frame.blurredCamera;
            const person = frame.foreground;
            ensureLayerSize(layered, cameraCanvas.width, cameraCanvas.height);
            ensureLayerSize(person, cameraCanvas.width, cameraCanvas.height);
            const layeredContext = layered.getContext("2d");
            const personContext = person.getContext("2d");
            layeredContext.clearRect(0, 0, layered.width, layered.height);
            const image = backgroundImageRef.current;
            if (settings.backgroundMode === "virtual" && image?.complete && image.naturalWidth) {
              drawCover(layeredContext, image, 0, 0, layered.width, layered.height);
            } else {
              const blurPadding = Math.ceil(settings.blurAmount * 2);
              layeredContext.save();
              layeredContext.filter = `blur(${settings.blurAmount}px)`;
              drawCover(
                layeredContext,
                cameraVideo,
                -blurPadding,
                -blurPadding,
                layered.width + blurPadding * 2,
                layered.height + blurPadding * 2,
              );
              layeredContext.restore();
            }
            personContext.clearRect(0, 0, person.width, person.height);
            cameraCrop = drawCover(personContext, cameraVideo, 0, 0, person.width, person.height);
            if (maskCanvasRef.current && cameraCrop) {
              personContext.save();
              personContext.globalCompositeOperation = "destination-in";
              personContext.filter = "blur(1px)";
              drawAlignedMask(
                personContext, maskCanvasRef.current, cameraWidth, cameraHeight, cameraCrop,
                person.width, person.height,
              );
              personContext.restore();
            }
            layeredContext.drawImage(person, 0, 0);
            cameraContext.drawImage(layered, 0, 0);
          }

          if (sideBySide) {
            context.drawImage(cameraCanvas, cameraRect.x, cameraRect.y, cameraRect.width, cameraRect.height);
          } else {
            const radius = Math.max(12, Math.round(cameraRect.width * 0.06));
            const shape = settings.pipShape;
            context.save();
            context.beginPath();
            if (shape === "circle") {
              context.ellipse(
                cameraRect.x + cameraRect.width / 2,
                cameraRect.y + cameraRect.height / 2,
                cameraRect.width / 2,
                cameraRect.height / 2,
                0,
                0,
                Math.PI * 2,
              );
            } else if (shape === "square") {
              context.rect(cameraRect.x, cameraRect.y, cameraRect.width, cameraRect.height);
            } else {
              context.roundRect(cameraRect.x, cameraRect.y, cameraRect.width, cameraRect.height, radius);
            }
            context.clip();
            context.drawImage(cameraCanvas, cameraRect.x, cameraRect.y, cameraRect.width, cameraRect.height);
            context.restore();
            context.strokeStyle = "rgba(255,255,255,0.8)";
            context.lineWidth = Math.max(2, Math.round(canvas.width * 0.003));
            context.stroke();
          }
        }
        if (settings.watermark) {
          const fontSize = Math.max(12, Math.round(canvas.width * 0.016));
          const badgeWidth = Math.round(canvas.width * 0.235);
          const badgeHeight = Math.round(fontSize * 2.25);
          const x = canvas.width - badgeWidth - Math.round(canvas.width * 0.018);
          const y = canvas.height - badgeHeight - Math.round(canvas.height * 0.025);
          context.fillStyle = "rgba(11, 18, 22, 0.78)";
          context.fillRect(x, y, badgeWidth, badgeHeight);
          context.fillStyle = "#4ade80";
          context.fillRect(x + Math.round(fontSize * 0.7), y + Math.round(fontSize * 0.65), Math.round(fontSize * 0.38), Math.round(fontSize * 0.75));
          context.fillStyle = "#ffffff";
          context.font = `700 ${fontSize}px sans-serif`;
          context.textBaseline = "middle";
          context.fillText("MARTHINGTON BMS", x + Math.round(fontSize * 1.35), y + badgeHeight / 2);
        }
        animationRef.current = requestAnimationFrame(draw);
      };
      animationRef.current = requestAnimationFrame(draw);
      mixedStreamRef.current = new MediaStream(mixedAudioTracks);
      setCapturing(true);
      setRecordedBlob(null);
      setRecordingState("ready");
    } catch (captureError) {
      captureGenerationRef.current += 1;
      [display, camera, microphone].filter(Boolean).forEach((stream) => stream.getTracks().forEach((track) => track.stop()));
      if (screenVideoRef.current) screenVideoRef.current.srcObject = null;
      if (cameraVideoRef.current) cameraVideoRef.current.srcObject = null;
      if (segmenterRef.current) segmenterRef.current.close();
      segmenterRef.current = null;
      if (audioContextRef.current && audioContextRef.current.state !== "closed") {
        audioContextRef.current.close().catch((audioError) => {
          console.warn("Could not close the webinar studio audio context.", audioError);
        });
      }
      audioContextRef.current = null;
      setError(captureError.message || "Capture could not start. Check your browser permissions and try again.");
    } finally {
      setStarting(false);
    }
  };

  const startRecording = () => {
    let canvasStream;
    let recordingStream;
    let recorder;
    try {
      if (!canvasRef.current?.captureStream) {
        throw new Error("Canvas recording is not supported by this browser.");
      }
      canvasStream = canvasRef.current.captureStream(30);
      const audioTracks = mixedStreamRef.current?.getAudioTracks() || [];
      recordingStream = new MediaStream([...canvasStream.getVideoTracks(), ...audioTracks]);
      recorder = mimeType
        ? new MediaRecorder(recordingStream, { mimeType })
        : new MediaRecorder(recordingStream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      setRecordingSeconds(0);
      recorder.addEventListener("dataavailable", (event) => {
        if (event.data?.size) chunksRef.current.push(event.data);
      });
      recorder.addEventListener("error", (event) => setError(event.error?.message || "The recording stopped unexpectedly."));
      recorder.addEventListener("stop", () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "video/webm" });
        if (blob.size) setRecordedBlob(blob);
        else setError("The recording was empty. Try recording again.");
        recordingStream.getTracks().forEach((track) => track.stop());
        recorderRef.current = null;
        cleanupCapture();
        setRecordingState(blob.size ? "preview" : "idle");
      });
      recorder.start(1000);
      setRecordingState("recording");
      setError("");
    } catch (recorderError) {
      (recordingStream || canvasStream)?.getTracks().forEach((track) => track.stop());
      recorderRef.current = null;
      cleanupCapture();
      setRecordingState("idle");
      setError(recorderError.message || "MediaRecorder could not start a recording.");
    }
  };

  const toggleRecording = () => {
    const recorder = recorderRef.current;
    if (!recorder) return;
    try {
      if (recorder.state === "recording") {
        recorder.pause();
        setRecordingState("paused");
      } else if (recorder.state === "paused") {
        recorder.resume();
        setRecordingState("recording");
      }
    } catch (recorderError) {
      setError(recorderError.message || "The recording control could not be applied.");
    }
  };

  const showPowerPointSlide = async (slideIndex) => {
    const previewer = pptxPreviewerRef.current;
    const generation = pptGenerationRef.current;
    if (!previewer || slideNavigationRef.current || slideIndex < 0 || slideIndex >= previewer.slideCount) return false;

    const previousSlide = powerPointCurrentSlide;
    slideNavigationRef.current = true;
    setPowerPointNavigating(true);
    try {
      previewer.renderSingleSlide(slideIndex);
      await new Promise((resolve) => window.requestAnimationFrame(() => window.requestAnimationFrame(resolve)));
      if (generation !== pptGenerationRef.current) return;

      const slide = pptxWrapperRef.current?.querySelector(`.pptx-preview-slide-wrapper-${slideIndex}`);
      if (!slide) throw new Error("The selected slide could not be rendered.");
      const { default: html2canvas } = await import("html2canvas");
      const slideCanvas = await html2canvas(slide, { backgroundColor: "#ffffff", logging: false, scale: 1 });
      if (generation !== pptGenerationRef.current) return false;

      pptSlideCanvasRef.current = slideCanvas;
      setPowerPointPreviewUrl(slideCanvas.toDataURL("image/png"));
      setPowerPointCurrentSlide(slideIndex);
      setPowerPointError("");
      return true;
    } catch (renderError) {
      if (generation === pptGenerationRef.current) {
        let restoreError = "";
        if (previousSlide >= 0 && previousSlide < previewer.slideCount) {
          try {
            previewer.renderSingleSlide(previousSlide);
          } catch (error) {
            restoreError = ` The previous slide preview could not be restored: ${error.message || "unknown rendering error"}`;
          }
        }
        setPowerPointError(`${renderError.message || "Could not render this PowerPoint slide."}${restoreError}`);
      }
      return false;
    } finally {
      slideNavigationRef.current = false;
      setPowerPointNavigating(false);
    }
  };

  const loadPowerPoint = async (file) => {
    if (!file) return;
    if (!/\.pptx$/i.test(file.name)) {
      setPowerPointError("Choose a PowerPoint .pptx file. Legacy .ppt files are not supported.");
      return;
    }
    if (file.size > 100 * 1024 * 1024) {
      setPowerPointError("PowerPoint files must be smaller than 100 MB.");
      return;
    }

    const generation = pptGenerationRef.current + 1;
    pptGenerationRef.current = generation;
    slideNavigationRef.current = false;
    setPowerPointNavigating(false);
    setPowerPointLoading(true);
    setPowerPointError("");
    setPowerPointPreviewUrl("");
    setAutoAdvance(false);
    setPowerPointSlideCount(0);
    setPowerPointCurrentSlide(0);
    pptSlideCanvasRef.current = null;
    pptxPreviewerRef.current?.destroy();
    pptxPreviewerRef.current = null;
    if (pptxWrapperRef.current) pptxWrapperRef.current.replaceChildren();

    try {
      const { init } = await import("pptx-preview");
      if (generation !== pptGenerationRef.current || !pptxWrapperRef.current) return;
      const previewer = init(pptxWrapperRef.current, {
        width: 960,
        height: 540,
        mode: "slide",
      });
      pptxPreviewerRef.current = previewer;
      await previewer.preview(await file.arrayBuffer());
      if (generation !== pptGenerationRef.current) return;
      if (!previewer.slideCount) throw new Error("This PowerPoint file does not contain any slides.");

      normalizePowerPointTextStyles(previewer.pptx);
      setPowerPointSlideCount(previewer.slideCount);
      setSlideSecondsRemaining(slideDuration);
      if (!await showPowerPointSlide(0)) throw new Error("The first PowerPoint slide could not be rendered.");
    } catch (loadError) {
      if (generation === pptGenerationRef.current) {
        pptxPreviewerRef.current?.destroy();
        pptxPreviewerRef.current = null;
        setPowerPointSlideCount(0);
        pptSlideCanvasRef.current = null;
        setPowerPointError(loadError.message || "Could not open this PowerPoint file.");
      }
    } finally {
      if (generation === pptGenerationRef.current) setPowerPointLoading(false);
    }
  };

  const movePowerPointSlide = (direction) => {
    if (slideNavigationRef.current) return;
    const nextSlide = powerPointCurrentSlide + direction;
    if (nextSlide < 0 || nextSlide >= powerPointSlideCount) return;
    setSlideSecondsRemaining(slideDuration);
    if (nextSlide >= powerPointSlideCount - 1) setAutoAdvance(false);
    showPowerPointSlide(nextSlide);
  };

  const stopRecording = () => {
    setAutoAdvance(false);
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.stop();
      return;
    }
    cleanupCapture();
  };

  const chooseBackground = (file) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Choose an image file for the virtual background.");
      return;
    }
    const image = new Image();
    const imageUrl = URL.createObjectURL(file);
    image.onload = () => {
      if (backgroundImageRef.current?.src?.startsWith("blob:")) URL.revokeObjectURL(backgroundImageRef.current.src);
      backgroundImageRef.current = image;
      setBackgroundFile(file.name);
      setBackgroundMode("virtual");
      setError("");
    };
    image.onerror = () => {
      URL.revokeObjectURL(imageUrl);
      setError("The selected background image could not be opened.");
    };
    image.src = imageUrl;
  };

  const uploadRecording = async () => {
    if (!recordedBlob) return;
    setUploading(true);
    setError("");
    setUploadProgress(0);
    const type = recordedBlob.type || "video/webm";
    const extension = getRecordedVideoExtension(type);
    const file = new File([recordedBlob], `webinar-recording-${Date.now()}.${extension}`, { type });
    try {
      const uploaded = await uploadWebinarVideo(file, setUploadProgress);
      onVideoReady(uploaded);
    } catch (uploadError) {
      const message = uploadError.message || "Could not upload this recording.";
      setError(`${message} Your recording remains available here; download a local copy before closing or retry the upload.`);
    } finally {
      setUploading(false);
    }
  };

  const getCanvasAspect = () => {
    const canvas = canvasRef.current;
    return canvas?.height ? canvas.width / canvas.height : 16 / 9;
  };

  const handleCanvasPointerDown = (event) => {
    const canvas = canvasRef.current;
    const bounds = canvas?.getBoundingClientRect();
    const settings = settingsRef.current;
    if (!capturing || !canvas || !bounds?.width || settings.layoutMode !== "pip"
      || !settings.cameraEnabled || !settings.pictureInPicture) return;
    const rect = getPipRect(settings.pipGeometry, canvas.width, canvas.height, settings.pipShape);
    const x = (event.clientX - bounds.left) * (canvas.width / bounds.width);
    const y = (event.clientY - bounds.top) * (canvas.height / bounds.height);
    if (x < rect.x || x > rect.x + rect.width || y < rect.y || y > rect.y + rect.height) return;
    const handleSize = Math.max(20, rect.width * 0.1);
    const resizing = x >= rect.x + rect.width - handleSize && y >= rect.y + rect.height - handleSize;
    pipDragRef.current = {
      pointerId: event.pointerId,
      mode: resizing ? "resize" : "move",
      startX: event.clientX,
      startY: event.clientY,
      geometry: clampPipGeometry(settings.pipGeometry, getCanvasAspect(), settings.pipShape),
    };
    canvas.setPointerCapture?.(event.pointerId);
    event.preventDefault();
  };

  const handleCanvasPointerMove = (event) => {
    const drag = pipDragRef.current;
    const bounds = canvasRef.current?.getBoundingClientRect();
    if (!drag || drag.pointerId !== event.pointerId || !bounds?.width || !bounds?.height) return;
    const deltaX = (event.clientX - drag.startX) / bounds.width;
    const deltaY = (event.clientY - drag.startY) / bounds.height;
    if (drag.mode === "resize") {
      setPipGeometry(resizePipGeometry(
        drag.geometry,
        drag.geometry.width + deltaX,
        getCanvasAspect(),
        settingsRef.current.pipShape,
      ));
    } else {
      setPipGeometry(movePipGeometry(
        drag.geometry, deltaX, deltaY, getCanvasAspect(), settingsRef.current.pipShape,
      ));
    }
  };

  const handleCanvasPointerEnd = (event) => {
    if (pipDragRef.current?.pointerId !== event.pointerId) return;
    pipDragRef.current = null;
    canvasRef.current?.releasePointerCapture?.(event.pointerId);
  };

  const handleCanvasKeyDown = (event) => {
    if (!capturing || settingsRef.current.layoutMode !== "pip"
      || !settingsRef.current.cameraEnabled || !settingsRef.current.pictureInPicture) return;
    const step = event.shiftKey ? 0.01 : 0.02;
    const aspectRatio = getCanvasAspect();
    const geometry = settingsRef.current.pipGeometry;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      if (event.shiftKey) {
        setPipGeometry(resizePipGeometry(
          geometry,
          geometry.width + (event.key === "ArrowRight" ? step : -step),
          aspectRatio,
          settingsRef.current.pipShape,
        ));
      } else {
        setPipGeometry(movePipGeometry(
          geometry, event.key === "ArrowRight" ? step : -step, 0,
          aspectRatio, settingsRef.current.pipShape,
        ));
      }
    } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      setPipGeometry(movePipGeometry(
        geometry, 0, event.key === "ArrowDown" ? step : -step,
        aspectRatio, settingsRef.current.pipShape,
      ));
    }
  };

  const toggleTeleprompter = () => {
    if (!teleprompterPlaying && teleprompterScrollRef.current
      && teleprompterScrollRef.current.scrollTop + teleprompterScrollRef.current.clientHeight
        >= teleprompterScrollRef.current.scrollHeight) {
      teleprompterScrollRef.current.scrollTop = 0;
    }
    setTeleprompterPlaying((playing) => !playing);
  };

  const resetTeleprompter = () => {
    if (teleprompterScrollRef.current) teleprompterScrollRef.current.scrollTop = 0;
    setTeleprompterPlaying(false);
  };

  const adjustTeleprompterSpeed = (change) => {
    setTeleprompterSpeed((speed) => Math.min(120, Math.max(10, speed + change)));
  };

  const supported = compatibility.recorder && compatibility.secure
    && (compatibility.screen || Boolean(pptSlideCanvasRef.current));
  const isRecording = recordingState === "recording";
  const isPaused = recordingState === "paused";
  const slideControlsDisabled = powerPointLoading || powerPointNavigating;
  const currentPipGeometry = clampPipGeometry(pipGeometry, getCanvasAspect(), pipShape);

  return (
    <div className={standalone ? "presentation-recorder-shell" : "fixed inset-0 z-[90] flex items-center justify-center overflow-hidden bg-slate-950/80 p-3 sm:p-4"}>
      <section className="relative flex h-full w-full min-h-0 max-w-[1800px] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <header className="z-10 flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 sm:px-5">
          <div className="min-w-0"><h2 className="text-xl font-bold text-slate-950">Recording studio</h2><p className="mt-1 text-xs text-slate-500">Record your presentation and camera for later playback; this is not a live broadcast.</p></div>
          <nav role="tablist" aria-label="Recording controls" className="order-3 flex w-full flex-wrap gap-1 rounded-xl bg-slate-50 p-1 sm:order-none sm:w-auto">
            {[
              ["teleprompter", "Script"],
              ["presentation", "Slides"],
              ["camera", "Camera"],
              ["setup", "Setup"],
            ].map(([tab, label]) => (
              <button
                key={tab}
                type="button"
                role="tab"
                id={`studio-tab-${tab}`}
                aria-selected={activeStudioTab === tab}
                aria-controls={`studio-panel-${tab}`}
                aria-label={tab === "presentation" ? "Slides" : undefined}
                onClick={() => setActiveStudioTab(tab)}
                className={`rounded-lg px-3 py-2 text-xs font-bold ${activeStudioTab === tab ? "bg-white text-emerald-800 shadow-sm" : "text-slate-600 hover:bg-white hover:text-slate-900"}`}
              >{label}{tab === "presentation" && powerPointSlideCount > 0 && <span aria-hidden="true" className="ml-1 rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px]">{powerPointSlideCount}</span>}</button>
            ))}
          </nav>
          <button type="button" onClick={onClose} aria-label="Close recording studio" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><FiX /></button>
        </header>
        <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 sm:p-5">
          <div className="flex min-h-0 flex-1 flex-col gap-3">
            {recordedBlob ? (
              <video ref={recordedVideoRef} controls playsInline className="max-h-full w-full flex-1 rounded-xl bg-black object-contain" aria-label="Recording preview" />
            ) : (
              <div className="flex min-h-0 flex-1 items-center justify-center">
                <div className="relative aspect-video max-h-full w-full overflow-hidden rounded-xl bg-slate-950">
                <canvas
                  ref={canvasRef}
                  width="1280"
                  height="720"
                  tabIndex={0}
                  onPointerDown={handleCanvasPointerDown}
                  onPointerMove={handleCanvasPointerMove}
                  onPointerUp={handleCanvasPointerEnd}
                  onPointerCancel={handleCanvasPointerEnd}
                  onKeyDown={handleCanvasKeyDown}
                  style={{ touchAction: "none" }}
                  className="h-auto max-h-full w-full focus:outline focus:outline-2 focus:outline-emerald-600"
                  aria-label="Recording composition preview. Drag the camera to move it; drag its lower-right corner to resize. Use arrow keys to move and Shift plus left or right to resize."
                />
                {capturing && teleprompterScript.trim() && (
                  <div
                    onMouseUp={(event) => {
                      const container = event.currentTarget.parentElement.getBoundingClientRect();
                      const bounds = event.currentTarget.getBoundingClientRect();
                      setTeleprompterWidth(Math.round((bounds.width / container.width) * 100));
                      setTeleprompterHeight(Math.round((bounds.height / container.height) * 100));
                    }}
                    className="absolute top-[4%] flex flex-col overflow-hidden rounded-xl px-3 py-2 text-white shadow-xl sm:px-4 sm:py-3"
                    style={{
                      left: "50%",
                      transform: "translateX(-50%)",
                      width: `${teleprompterWidth}%`,
                      height: `${teleprompterHeight}%`,
                      minWidth: "28%",
                      minHeight: "12%",
                      maxWidth: "94%",
                      maxHeight: "58%",
                      resize: "both",
                      backgroundColor: `rgba(15, 23, 42, ${teleprompterOpacity / 100})`,
                      fontSize: `${teleprompterFontSize}px`
                    }}
                    role="region"
                    aria-label="Teleprompter overlay"
                  >
                    <div className="mb-2 flex shrink-0 flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          disabled={!capturing || !teleprompterScript.trim()}
                          onClick={toggleTeleprompter}
                          className="inline-flex items-center gap-1 rounded bg-emerald-700 px-2 py-1 font-bold text-white disabled:opacity-50"
                          aria-label={teleprompterPlaying ? "Pause teleprompter" : "Start teleprompter"}
                        >
                          {teleprompterPlaying ? <><FiPause />Pause</> : <><FiPlay />Start</>}
                        </button>
                        <button
                          type="button"
                          disabled={!teleprompterScript.trim()}
                          onClick={resetTeleprompter}
                          className="inline-flex items-center gap-1 rounded bg-white/15 px-2 py-1 font-semibold text-white disabled:opacity-50"
                          aria-label="Reset teleprompter"
                        >
                          <FiSquare />Reset
                        </button>
                        {powerPointSlideCount > 0 && (
                          <div className="ml-1 flex items-center gap-1">
                            <button
                              type="button"
                              aria-label="Previous slide"
                              disabled={powerPointCurrentSlide === 0 || slideControlsDisabled}
                              onClick={() => movePowerPointSlide(-1)}
                              className="rounded bg-white/15 p-1 disabled:opacity-40"
                            ><FiChevronLeft /></button>
                            <span role="status" aria-live="polite" className="min-w-[5.5rem] text-center font-semibold">
                              {powerPointNavigating ? "Rendering…" : `Slide ${powerPointCurrentSlide + 1} / ${powerPointSlideCount}`}
                            </span>
                            <button
                              type="button"
                              aria-label="Next slide"
                              disabled={powerPointCurrentSlide >= powerPointSlideCount - 1 || slideControlsDisabled}
                              onClick={() => movePowerPointSlide(1)}
                              className="rounded bg-white/15 p-1 disabled:opacity-40"
                            ><FiChevronRight /></button>
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={teleprompterSpeed <= 10}
                          onClick={() => adjustTeleprompterSpeed(-5)}
                          className="rounded bg-white/15 p-1 disabled:opacity-50"
                          aria-label="Decrease teleprompter speed"
                        ><FiMinus /></button>
                        <span className="min-w-12 text-center" aria-live="polite">{teleprompterSpeed}px/s</span>
                        <button
                          type="button"
                          disabled={teleprompterSpeed >= 120}
                          onClick={() => adjustTeleprompterSpeed(5)}
                          className="rounded bg-white/15 p-1 disabled:opacity-50"
                          aria-label="Increase teleprompter speed"
                        ><FiPlus /></button>
                      </div>
                    </div>
                    <div
                      ref={teleprompterScrollRef}
                      className="min-h-0 flex-1 overflow-y-auto whitespace-pre-wrap text-center font-semibold leading-relaxed"
                    >
                      {teleprompterScript}
                    </div>
                  </div>
                )}
                </div>
              </div>
            )}
            <video ref={screenVideoRef} muted playsInline className="hidden" />
            <video ref={cameraVideoRef} muted playsInline className="hidden" />
            <div className="flex shrink-0 flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2">
              {!capturing && !recordedBlob && <button type="button" disabled={!supported || starting} onClick={prepareCapture} className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"><FiMonitor />{starting ? "Preparing capture…" : pptSlideCanvasRef.current ? "Prepare recording" : "Share screen and prepare"}</button>}
              {capturing && recordingState === "ready" && <button type="button" onClick={startRecording} className="inline-flex items-center gap-2 rounded-xl bg-rose-700 px-4 py-2.5 text-sm font-bold text-white"><span className="h-2 w-2 rounded-full bg-white" />Start recording</button>}
              {(isRecording || isPaused) && <button type="button" onClick={toggleRecording} className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950">{isRecording ? <><FiPause />Pause</> : <><FiPlay />Resume</>}</button>}
              {(capturing || isRecording || isPaused) && <button type="button" onClick={stopRecording} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-bold text-slate-700"><FiSquare />Stop</button>}
              {recordedBlob && (!standalone || window.opener) && <button type="button" disabled={uploading} onClick={uploadRecording} className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"><FiUpload />{uploading ? `Uploading ${uploadProgress}%` : standalone ? "Upload recording" : "Save & upload to webinar"}</button>}
              {recordedBlob && <button type="button" onClick={() => downloadRecordedVideo(recordedBlob)} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50"><FiDownload />{standalone ? "Download Video (.webm/.mp4)" : "Download recording"}</button>}
              {recordedBlob && <button type="button" onClick={() => { setRecordedBlob(null); setRecordingState("idle"); setRecordingSeconds(0); setError(""); }} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700">Discard and record again</button>}
              {(isRecording || isPaused) && <span role="status" className={`inline-flex items-center gap-2 rounded-xl px-3 py-2.5 font-mono text-sm font-bold ${isRecording ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-800"}`}><span className="h-2 w-2 rounded-full bg-current" />{isPaused ? "PAUSED" : "REC"} {formatRecordingTime(recordingSeconds)}</span>}
            </div>
            {powerPointSlideCount > 0 && !recordedBlob && (
              <div
                role="region"
                aria-label="Stage slide controls"
                className="flex shrink-0 flex-wrap items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-2"
              >
                <button
                  type="button"
                  aria-label="Previous slide"
                  disabled={powerPointCurrentSlide === 0 || slideControlsDisabled}
                  onClick={() => movePowerPointSlide(-1)}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-3 py-2 text-sm font-bold disabled:opacity-40"
                ><FiChevronLeft />Previous</button>
                <span role="status" aria-live="polite" className="min-w-28 text-center text-sm font-semibold text-emerald-950">
                  {powerPointNavigating
                    ? "Rendering slide…"
                    : `Slide ${powerPointCurrentSlide + 1} of ${powerPointSlideCount}`}
                </span>
                <button
                  type="button"
                  aria-label="Next slide"
                  disabled={powerPointCurrentSlide >= powerPointSlideCount - 1 || slideControlsDisabled}
                  onClick={() => movePowerPointSlide(1)}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-white px-3 py-2 text-sm font-bold disabled:opacity-40"
                >Next<FiChevronRight /></button>
                {powerPointError && <p role="alert" className="w-full text-center text-xs text-rose-800">{powerPointError}</p>}
              </div>
            )}
            {uploading && <progress className="h-2 w-full" value={uploadProgress} max="100" />}
            {recordedBlob && <p className="text-xs text-slate-500">Preview ready · {(recordedBlob.size / (1024 * 1024)).toFixed(1)} MB · {mimeType || recordedBlob.type || "browser format"}. Download a copy to edit offline; upload the finished MP4 or WebM from the webinar video picker.</p>}
          </div>

          <div
            aria-hidden="true"
            className="pointer-events-none fixed left-0 top-0 -z-10 h-[540px] w-[960px] overflow-hidden"
          >
            <div ref={pptxWrapperRef} className="pptx-preview-controls-hidden" />
          </div>
          <div
            hidden={!activeStudioTab}
            style={{ display: activeStudioTab ? "flex" : "none" }}
            className="absolute inset-0 z-30 items-center justify-center bg-slate-950/70 p-3 sm:p-6"
            onClick={(event) => {
              if (event.target === event.currentTarget) setActiveStudioTab(null);
            }}
          >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="studio-modal-title"
            className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
          >
            <header className="flex shrink-0 items-center justify-between border-b border-slate-200 px-5 py-4">
              <div>
                <h2 id="studio-modal-title" className="text-lg font-bold text-slate-950">
                  {activeStudioTab === "teleprompter" ? "Script" : activeStudioTab === "presentation" ? "Slides" : activeStudioTab === "camera" ? "Camera" : "Setup"}
                </h2>
                <p className="mt-1 text-xs text-slate-500">Adjust your studio settings and return to the recording stage.</p>
              </div>
              <button type="button" onClick={() => setActiveStudioTab(null)} aria-label="Close settings" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><FiX /></button>
            </header>
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
            <section
              id="studio-panel-setup"
              role="tabpanel"
              aria-labelledby="studio-tab-setup"
              hidden={activeStudioTab !== "setup"}
              className="min-h-0 flex-1 overflow-y-auto p-3"
            >
            <div className="rounded-xl border border-slate-200 p-4">
              <h3 className="font-bold text-slate-900">Capture & permissions</h3>
              <ul className="mt-3 space-y-2 text-xs text-slate-600">
                <li className="flex justify-between gap-2"><span>Secure context (HTTPS/localhost)</span><span>{compatibility.secure ? "Supported" : "Required"}</span></li>
                <li className="flex justify-between gap-2"><span>Screen sharing</span><span>{compatibility.screen ? "Supported" : "Unavailable"}</span></li>
                <li className="flex justify-between gap-2"><span>Camera / microphone APIs</span><span>{compatibility.camera ? "Supported" : "Unavailable"}</span></li>
                <li className="flex justify-between gap-2"><span>MediaRecorder</span><span>{compatibility.recorder ? mimeType || "Browser default" : "Unavailable"}</span></li>
              </ul>
              <p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-900">Your browser will ask you to choose a screen/window. Enable shared audio in that picker if your browser offers it. Camera and microphone access are requested separately.</p>
            </div>
            </section>

            <section
              id="studio-panel-teleprompter"
              role="tabpanel"
              aria-labelledby="studio-tab-teleprompter"
              hidden={activeStudioTab !== "teleprompter"}
              className="min-h-0 flex-1 overflow-y-auto p-3"
            >
            <div className="rounded-xl border border-slate-200 p-4">
              <h3 className="font-bold text-slate-900">Teleprompter</h3>
              <label className="mt-3 block text-xs font-semibold text-slate-600">
                Script
                <textarea
                  aria-label="Teleprompter script"
                  value={teleprompterScript}
                  onChange={(event) => {
                    setTeleprompterScript(event.target.value);
                    if (teleprompterScrollRef.current) teleprompterScrollRef.current.scrollTop = 0;
                  }}
                  rows={12}
                  placeholder="Paste or type your script here"
                  className="mt-1 block h-[42vh] min-h-64 w-full resize-y rounded-lg border border-slate-300 bg-white p-3 text-base leading-relaxed"
                />
              </label>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!capturing || !teleprompterScript.trim()}
                  onClick={toggleTeleprompter}
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50"
                  aria-label={teleprompterPlaying ? "Pause teleprompter" : "Start teleprompter"}
                >
                  {teleprompterPlaying ? <><FiPause />Pause</> : <><FiPlay />Start</>}
                </button>
                <button
                  type="button"
                  disabled={!teleprompterScript.trim()}
                  onClick={resetTeleprompter}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50"
                  aria-label="Reset teleprompter"
                >Reset</button>
              </div>
              <label className="mt-3 block text-xs font-semibold text-slate-600">
                Scroll speed
                <input aria-label="Teleprompter speed" type="range" min="10" max="120" value={teleprompterSpeed} onChange={(event) => setTeleprompterSpeed(Number(event.target.value))} className="mt-1 w-full" />
                <span className="font-normal">{teleprompterSpeed} px/s</span>
              </label>
              <label className="mt-3 block text-xs font-semibold text-slate-600">
                Font size
                <input aria-label="Teleprompter font size" type="range" min="18" max="48" value={teleprompterFontSize} onChange={(event) => setTeleprompterFontSize(Number(event.target.value))} className="mt-1 w-full" />
                <span className="font-normal">{teleprompterFontSize}px</span>
              </label>
              <label className="mt-3 block text-xs font-semibold text-slate-600">
                Overlay width
                <input aria-label="Teleprompter overlay width" type="range" min="28" max="94" value={teleprompterWidth} onChange={(event) => setTeleprompterWidth(Number(event.target.value))} className="mt-1 w-full" />
                <span className="font-normal">{teleprompterWidth}% of preview width</span>
              </label>
              <label className="mt-3 block text-xs font-semibold text-slate-600">
                Overlay height
                <input aria-label="Teleprompter overlay height" type="range" min="12" max="58" value={teleprompterHeight} onChange={(event) => setTeleprompterHeight(Number(event.target.value))} className="mt-1 w-full" />
                <span className="font-normal">{teleprompterHeight}% of preview height</span>
              </label>
              <label className="mt-3 block text-xs font-semibold text-slate-600">
                Background transparency
                <input aria-label="Teleprompter transparency" type="range" min="20" max="100" value={teleprompterOpacity} onChange={(event) => setTeleprompterOpacity(Number(event.target.value))} className="mt-1 w-full" />
                <span className="font-normal">{100 - teleprompterOpacity}% transparent</span>
              </label>
              <p className="mt-3 rounded-lg bg-amber-50 p-3 text-xs leading-5 text-amber-900">
                The teleprompter is not part of the recording composition. With an uploaded PowerPoint, its slide is composited directly into the recording; otherwise, share the separate presentation window rather than this studio tab or your entire desktop.
              </p>
            </div>
            </section>

            <section
              id="studio-panel-presentation"
              role="tabpanel"
              aria-labelledby="studio-tab-presentation"
              hidden={activeStudioTab !== "presentation"}
              className="min-h-0 flex-1 overflow-y-auto p-3"
            >
            <div className="rounded-xl border border-slate-200 p-4">
              <h3 className="font-bold text-slate-900">PowerPoint</h3>
              <label className="mt-3 block text-xs font-semibold text-slate-600">
                Upload PowerPoint (.pptx)
                <input
                  aria-label="Upload PowerPoint"
                  type="file"
                  accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation"
                  disabled={capturing || slideControlsDisabled}
                  onChange={(event) => loadPowerPoint(event.target.files?.[0])}
                  className="mt-2 block w-full rounded-lg border border-slate-300 px-2 py-2 text-xs font-normal"
                />
              </label>
              {powerPointLoading && <p role="status" className="mt-2 text-xs text-slate-500">Loading PowerPoint slides…</p>}
              {powerPointError && <p role="alert" className="mt-2 text-xs text-rose-700">{powerPointError}</p>}
              <div
                className="pptx-preview-controls-hidden mt-3 max-h-[35vh] overflow-hidden rounded-lg bg-slate-950"
                tabIndex={0}
                aria-label="PowerPoint slide preview. Use left and right arrow keys to change slides."
                onKeyDown={(event) => {
                  if (event.key === "ArrowLeft") {
                    event.preventDefault();
                    movePowerPointSlide(-1);
                  } else if (event.key === "ArrowRight") {
                    event.preventDefault();
                    movePowerPointSlide(1);
                  }
                }}
              >
                {powerPointPreviewUrl && (
                  <img
                    src={powerPointPreviewUrl}
                    alt={`PowerPoint slide ${powerPointCurrentSlide + 1}`}
                    className="mx-auto max-h-[35vh] max-w-full object-contain"
                  />
                )}
              </div>
              {powerPointSlideCount > 0 && (
                <div className="mt-3 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <button type="button" aria-label="Previous slide" disabled={powerPointCurrentSlide === 0 || slideControlsDisabled} onClick={() => movePowerPointSlide(-1)} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold disabled:opacity-40"><FiChevronLeft />Previous</button>
                    <span role="status" aria-live="polite" className="text-xs font-semibold text-slate-600">Slide {powerPointCurrentSlide + 1} of {powerPointSlideCount}</span>
                    <button type="button" aria-label="Next slide" disabled={powerPointCurrentSlide >= powerPointSlideCount - 1 || slideControlsDisabled} onClick={() => movePowerPointSlide(1)} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-sm font-bold disabled:opacity-40">Next<FiChevronRight /></button>
                  </div>
                  <label className="block text-xs font-semibold text-slate-600">
                    Seconds per slide
                    <input
                      aria-label="Seconds per slide"
                      type="number"
                      min="5"
                      max="600"
                      value={slideDuration}
                      onChange={(event) => {
                        const duration = Math.min(600, Math.max(5, Number(event.target.value) || 5));
                        setSlideDuration(duration);
                        setSlideSecondsRemaining(duration);
                      }}
                      className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </label>
                  <button
                    type="button"
                    disabled={!isRecording || slideControlsDisabled || powerPointSlideCount < 2 || (!autoAdvance && powerPointCurrentSlide === powerPointSlideCount - 1)}
                    onClick={() => {
                      setSlideSecondsRemaining(slideDuration);
                      setAutoAdvance((active) => !active);
                    }}
                    className="w-full rounded-lg bg-emerald-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-50"
                  >
                    {autoAdvance ? `Pause timed slides (${slideSecondsRemaining}s)` : "Start timed slides"}
                  </button>
                  <p className="text-xs leading-5 text-slate-500">Timed slides run only while recording. They pause with the recording and stop when it ends or the final slide is reached. Uploaded slides are rendered as static images; PowerPoint animations and embedded media are not reproduced.</p>
                </div>
              )}
              {powerPointSlideCount === 0 && !powerPointLoading && !powerPointError && <p className="mt-2 text-xs leading-5 text-slate-500">Upload a .pptx file to preview and control its slides here. Legacy .ppt files are not supported.</p>}
            </div>
            </section>

            <section
              id="studio-panel-camera"
              role="tabpanel"
              aria-labelledby="studio-tab-camera"
              hidden={activeStudioTab !== "camera"}
              className="min-h-0 flex-1 overflow-y-auto p-3"
            >
            <div className="rounded-xl border border-slate-200 p-4">
              <h3 className="font-bold text-slate-900">Camera and background</h3>
              <label className="mt-3 flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={cameraEnabled} onChange={(event) => setCameraEnabled(event.target.checked)} disabled={capturing || isRecording || isPaused} /><FiCamera />Include webcam in composition</label>
              <label className="mt-2 flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={microphoneEnabled} onChange={(event) => setMicrophoneEnabled(event.target.checked)} disabled={capturing || isRecording || isPaused} />Include microphone</label>
              <label className="mt-3 flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={pictureInPicture} onChange={(event) => setPictureInPicture(event.target.checked)} disabled={!capturing} />Include presenter camera in composition</label>
              <fieldset className="mt-4 space-y-3 rounded-lg bg-slate-50 p-3">
                <legend className="px-1 text-xs font-bold text-slate-700">Composition layout</legend>
                <div className="grid grid-cols-2 gap-2">
                  {[["pip", "Picture-in-picture"], ["side-by-side", "Side by side"]].map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={layoutMode === value}
                      onClick={() => setLayoutMode(value)}
                      className={`rounded-lg border px-2 py-2 text-xs font-semibold ${layoutMode === value ? "border-emerald-600 bg-emerald-50 text-emerald-900" : "border-slate-200 bg-white text-slate-600"}`}
                    >{label}</button>
                  ))}
                </div>
                {layoutMode === "pip" ? (
                  <div className="space-y-3">
                    <label className="block text-xs font-semibold text-slate-600">
                      Camera shape
                      <select value={pipShape} onChange={(event) => {
                        const shape = event.target.value;
                        setPipShape(shape);
                        setPipGeometry((current) => clampPipGeometry(current, getCanvasAspect(), shape));
                      }} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2 text-sm">
                        <option value="circle">Circle</option>
                        <option value="rounded">Rounded rectangle</option>
                        <option value="square">Square-corner rectangle</option>
                      </select>
                    </label>
                    <label className="block text-xs font-semibold text-slate-600">
                      Camera size
                      <input aria-label="Camera size" type="range" min="16" max="45" value={Math.round(currentPipGeometry.width * 100)} onChange={(event) => setPipGeometry((current) => resizePipGeometry(current, Number(event.target.value) / 100, getCanvasAspect(), pipShape))} className="mt-1 w-full" />
                      <span className="font-normal">{Math.round(currentPipGeometry.width * 100)}% of canvas width</span>
                    </label>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="text-xs font-semibold text-slate-600">
                        Horizontal position
                        <input aria-label="Camera horizontal position" type="range" min="0" max={Math.round((1 - currentPipGeometry.width) * 100)} value={Math.round(currentPipGeometry.x * 100)} onChange={(event) => setPipGeometry((current) => clampPipGeometry({ ...current, x: Number(event.target.value) / 100 }, getCanvasAspect(), pipShape))} className="mt-1 w-full" />
                      </label>
                      <label className="text-xs font-semibold text-slate-600">
                        Vertical position
                        <input aria-label="Camera vertical position" type="range" min="0" max={Math.round((1 - (pipShape === "circle" ? currentPipGeometry.width * getCanvasAspect() : currentPipGeometry.width / getCanvasAspect())) * 100)} value={Math.round(currentPipGeometry.y * 100)} onChange={(event) => setPipGeometry((current) => clampPipGeometry({ ...current, y: Number(event.target.value) / 100 }, getCanvasAspect(), pipShape))} className="mt-1 w-full" />
                      </label>
                    </div>
                    <p className="text-[11px] leading-4 text-slate-500">Drag the camera in the preview; use its lower-right corner to resize. Keyboard: focus the preview, use arrow keys to move and Shift + left/right to resize.</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <label className="block text-xs font-semibold text-slate-600">
                      Presenter panel width
                      <input aria-label="Presenter panel width" type="range" min="25" max="75" value={Math.round(splitRatio * 100)} onChange={(event) => setSplitRatio(clampSplitRatio(Number(event.target.value) / 100))} className="mt-1 w-full" />
                      <span className="font-normal">{Math.round(splitRatio * 100)}% · presentation gets {Math.round((1 - splitRatio) * 100)}%</span>
                    </label>
                    <label className="block text-xs font-semibold text-slate-600">
                      Presenter side
                      <select value={presenterSide} onChange={(event) => setPresenterSide(event.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2 text-sm">
                        <option value="left">Left</option>
                        <option value="right">Right</option>
                      </select>
                    </label>
                  </div>
                )}
                <label className="block text-xs font-semibold text-slate-600">
                  Stage fill
                  <select value={stageFill} onChange={(event) => setStageFill(event.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2 text-sm">
                    <option value="#111827">Neutral slate</option>
                    <option value="#064e3b">Branded emerald</option>
                    <option value="#1e3a8a">Branded blue</option>
                  </select>
                </label>
              </fieldset>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {[["original", "Original"], ["blur", "Blur background"], ["virtual", "Virtual image"]].map(([value, label]) => <button key={value} type="button" disabled={!cameraEnabled || !capturing && starting} onClick={() => { segmentationFailedRef.current = false; setBackgroundMode(value); }} className={`rounded-lg border px-2 py-2 text-xs font-semibold ${backgroundMode === value ? "border-emerald-600 bg-emerald-50 text-emerald-900" : "border-slate-200 text-slate-600"}`}>{label}</button>)}
              </div>
              {backgroundMode === "blur" && (
                <label className="mt-3 block text-xs font-semibold text-slate-600">
                  Blur amount
                  <input
                    aria-label="Background blur amount"
                    type="range"
                    min="0"
                    max="40"
                    step="1"
                    value={blurAmount}
                    onChange={(event) => setBlurAmount(Number(event.target.value))}
                    className="mt-1 w-full"
                  />
                  <span className="font-normal">{blurAmount}px</span>
                </label>
              )}
              {backgroundMode === "virtual" && <label className="mt-3 block text-xs font-semibold text-slate-600">Choose virtual background<input type="file" accept="image/*" onChange={(event) => chooseBackground(event.target.files?.[0])} className="mt-1 block w-full text-xs" />{backgroundFile && <span className="mt-1 block font-normal">{backgroundFile}</span>}</label>}
              <p className="mt-2 text-[11px] leading-4 text-slate-500">Background effects are applied behind the presenter. If a frame has no usable person mask, that frame keeps the original camera while segmentation retries.</p>
              {capturing && backgroundMode !== "original" && !segmentationReady && <p className="mt-2 text-xs text-slate-500">Preparing background segmentation…</p>}
            </div>
            </section>
            </div>
          </section>
            </div>
        </div>
        {(error || studioNotice) && <div className="space-y-2 px-5 pb-5">{error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}{studioNotice && <p role="status" className="rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-700">{studioNotice}</p>}</div>}
      </section>
    </div>
  );
}
