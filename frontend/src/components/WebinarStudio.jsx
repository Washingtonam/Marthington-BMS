import React, { useEffect, useRef, useState } from "react";
import { FiCamera, FiMonitor, FiPause, FiPlay, FiSquare, FiUpload, FiX } from "react-icons/fi";
import { uploadWebinarVideo } from "../api/webinars.js";

const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite";
const WASM_URL = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm";
const MIME_TYPES = [
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm",
  "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
  "video/mp4",
];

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

const drawCover = (context, source, x, y, width, height) => {
  const sourceWidth = source.videoWidth || source.width;
  const sourceHeight = source.videoHeight || source.height;
  if (!sourceWidth || !sourceHeight) return;
  const scale = Math.max(width / sourceWidth, height / sourceHeight);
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
    outputConfidenceMasks: false,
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

export default function WebinarStudio({ onClose, onVideoReady }) {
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

  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [microphoneEnabled, setMicrophoneEnabled] = useState(true);
  const [pictureInPicture, setPictureInPicture] = useState(true);
  const [backgroundMode, setBackgroundMode] = useState("original");
  const [backgroundFile, setBackgroundFile] = useState("");
  const [capturing, setCapturing] = useState(false);
  const [starting, setStarting] = useState(false);
  const [recordingState, setRecordingState] = useState("idle");
  const [mimeType, setMimeType] = useState("");
  const [recordedBlob, setRecordedBlob] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState("");
  const [studioNotice, setStudioNotice] = useState("");
  const [compatibility, setCompatibility] = useState({
    screen: false,
    camera: false,
    recorder: false,
    secure: false,
  });

  settingsRef.current = { backgroundMode, pictureInPicture, cameraEnabled };

  useEffect(() => {
    const supportedTypes = typeof MediaRecorder !== "undefined" && typeof MediaRecorder.isTypeSupported === "function"
      ? MIME_TYPES.filter((type) => MediaRecorder.isTypeSupported(type))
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

  const cleanupCapture = () => {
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

  const createMask = (categoryMask) => {
    const width = categoryMask.width;
    const height = categoryMask.height;
    if (!width || !height) return;
    if (!maskCanvasRef.current || maskCanvasRef.current.width !== width || maskCanvasRef.current.height !== height) {
      maskCanvasRef.current = document.createElement("canvas");
      maskCanvasRef.current.width = width;
      maskCanvasRef.current.height = height;
      maskImageRef.current = maskCanvasRef.current.getContext("2d", { willReadFrequently: true })
        .createImageData(width, height);
    }
    const labels = categoryMask.getAsUint8Array();
    const pixels = maskImageRef.current.data;
    for (let pixel = 0, offset = 0; pixel < labels.length; pixel += 1, offset += 4) {
      const foreground = labels[pixel] > 0;
      pixels[offset] = 255;
      pixels[offset + 1] = 255;
      pixels[offset + 2] = 255;
      pixels[offset + 3] = foreground ? 255 : 0;
    }
    maskCanvasRef.current.getContext("2d").putImageData(maskImageRef.current, 0, 0);
  };

  const prepareCapture = async () => {
    setStarting(true);
    setError("");
    setStudioNotice("");
    let display = null;
    let camera = null;
    let microphone = null;
    try {
      if (!compatibility.secure) {
        throw new Error("Screen and camera capture require HTTPS or localhost.");
      }
      if (!compatibility.screen || !compatibility.recorder) {
        throw new Error("This browser does not support screen capture or MediaRecorder.");
      }
      display = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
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
      screenVideo.srcObject = display;
      screenVideo.muted = true;
      await screenVideo.play();
      if (camera && cameraVideo) {
        cameraVideo.srcObject = camera;
        cameraVideo.muted = true;
        await cameraVideo.play();
      }
      const canvas = canvasRef.current;
      const trackSettings = display.getVideoTracks()[0]?.getSettings?.() || {};
      const sourceWidth = Number(trackSettings.width) || 1280;
      const sourceHeight = Number(trackSettings.height) || 720;
      const scale = Math.min(1, 1920 / sourceWidth, 1080 / sourceHeight);
      canvas.width = Math.max(640, Math.round(sourceWidth * scale));
      canvas.height = Math.max(360, Math.round(sourceHeight * scale));

      if (camera && backgroundMode !== "original") {
        try {
          segmenterRef.current = await createSegmenter();
        } catch (segmentError) {
          setBackgroundMode("original");
          setStudioNotice(`${segmentError.message} Continuing with the original camera background.`);
        }
      }

      const audioTracks = [
        ...(display.getAudioTracks() || []),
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
      display.getVideoTracks()[0].addEventListener("ended", () => {
        const recorder = recorderRef.current;
        if (recorder && recorder.state !== "inactive") recorder.stop();
        else cleanupCapture();
      }, { once: true });
      const pictureWidth = Math.round(canvas.width * 0.25);
      const pictureHeight = Math.round(pictureWidth * (canvas.height / canvas.width));
      const frame = {
        rawCamera: document.createElement("canvas"),
        blurredCamera: document.createElement("canvas"),
        foreground: document.createElement("canvas"),
      };
      Object.values(frame).forEach((layer) => {
        layer.width = pictureWidth;
        layer.height = pictureHeight;
      });
      const draw = (timestamp) => {
        const context = canvas.getContext("2d");
        context.fillStyle = "#111827";
        context.fillRect(0, 0, canvas.width, canvas.height);
        drawContain(context, screenVideo, 0, 0, canvas.width, canvas.height);

        if (camera && settingsRef.current.cameraEnabled && settingsRef.current.pictureInPicture && cameraVideo.readyState >= 2) {
          const width = Math.round(canvas.width * 0.25);
          const height = Math.round(width * (canvas.height / canvas.width));
          const margin = Math.round(canvas.width * 0.025);
          const left = canvas.width - width - margin;
          const top = canvas.height - height - margin;
          const cameraCanvas = frame.rawCamera;
          const cameraContext = cameraCanvas.getContext("2d");

          if (settingsRef.current.backgroundMode === "original" || !segmenterRef.current) {
            cameraContext.clearRect(0, 0, cameraCanvas.width, cameraCanvas.height);
            drawCover(cameraContext, cameraVideo, 0, 0, cameraCanvas.width, cameraCanvas.height);
          } else {
            try {
              segmenterRef.current.segmentForVideo(cameraVideo, timestamp, (result) => {
                if (result.categoryMask) createMask(result.categoryMask);
                result.close();
              });
            } catch (segmentError) {
              setStudioNotice(`Background segmentation stopped: ${segmentError.message}`);
              setBackgroundMode("original");
            }
            const layered = frame.blurredCamera;
            const layeredContext = layered.getContext("2d");
            layeredContext.clearRect(0, 0, layered.width, layered.height);
            const image = backgroundImageRef.current;
            if (settingsRef.current.backgroundMode === "virtual" && image?.complete && image.naturalWidth) {
              drawCover(layeredContext, image, 0, 0, layered.width, layered.height);
            } else {
              layeredContext.save();
              layeredContext.filter = "blur(18px)";
              drawCover(layeredContext, cameraVideo, -20, -20, layered.width + 40, layered.height + 40);
              layeredContext.restore();
            }
            const person = frame.foreground;
            const personContext = person.getContext("2d");
            personContext.clearRect(0, 0, person.width, person.height);
            drawCover(personContext, cameraVideo, 0, 0, person.width, person.height);
            if (maskCanvasRef.current) {
              personContext.globalCompositeOperation = "destination-in";
              personContext.drawImage(maskCanvasRef.current, 0, 0, person.width, person.height);
              personContext.globalCompositeOperation = "source-over";
            }
            layeredContext.drawImage(person, 0, 0);
            cameraContext.clearRect(0, 0, cameraCanvas.width, cameraCanvas.height);
            cameraContext.drawImage(layered, 0, 0);
          }

          const radius = Math.max(12, Math.round(width * 0.06));
          context.save();
          context.beginPath();
          context.roundRect(left, top, width, height, radius);
          context.clip();
          context.drawImage(cameraCanvas, left, top, width, height);
          context.restore();
          context.strokeStyle = "rgba(255,255,255,0.8)";
          context.lineWidth = Math.max(2, Math.round(canvas.width * 0.003));
          context.beginPath();
          context.roundRect(left, top, width, height, radius);
          context.stroke();
        }
        animationRef.current = requestAnimationFrame(draw);
      };
      animationRef.current = requestAnimationFrame(draw);
      mixedStreamRef.current = new MediaStream(mixedAudioTracks);
      setCapturing(true);
      setRecordedBlob(null);
      setRecordingState("ready");
    } catch (captureError) {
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
    const canvasStream = canvasRef.current.captureStream(30);
    const audioTracks = mixedStreamRef.current?.getAudioTracks() || [];
    const recordingStream = new MediaStream([...canvasStream.getVideoTracks(), ...audioTracks]);
    let recorder;
    try {
      recorder = mimeType
        ? new MediaRecorder(recordingStream, { mimeType })
        : new MediaRecorder(recordingStream);
    } catch (recorderError) {
      recordingStream.getTracks().forEach((track) => track.stop());
      setError(recorderError.message || "MediaRecorder could not create a recording.");
      return;
    }
    recorderRef.current = recorder;
    chunksRef.current = [];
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
  };

  const toggleRecording = () => {
    const recorder = recorderRef.current;
    if (!recorder) return;
    if (recorder.state === "recording") {
      recorder.pause();
      setRecordingState("paused");
    } else if (recorder.state === "paused") {
      recorder.resume();
      setRecordingState("recording");
    }
  };

  const stopRecording = () => {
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
    const extension = type.toLowerCase().includes("mp4") ? "mp4" : "webm";
    const file = new File([recordedBlob], `webinar-recording-${Date.now()}.${extension}`, { type });
    try {
      const uploaded = await uploadWebinarVideo(file, setUploadProgress);
      onVideoReady(uploaded);
    } catch (uploadError) {
      setError(uploadError.message || "Could not upload this recording.");
    } finally {
      setUploading(false);
    }
  };

  const supported = compatibility.screen && compatibility.recorder && compatibility.secure;
  const isRecording = recordingState === "recording";
  const isPaused = recordingState === "paused";

  return (
    <div className="fixed inset-0 z-[90] flex items-start justify-center overflow-y-auto bg-slate-950/80 p-3 sm:p-6">
      <section className="my-4 w-full max-w-6xl overflow-hidden rounded-2xl bg-white shadow-2xl">
        <header className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div><h2 className="text-xl font-bold text-slate-950">Browser recording studio</h2><p className="mt-1 text-xs text-slate-500">Record your screen and camera for later playback; this is not a live broadcast.</p></div>
          <button type="button" onClick={onClose} aria-label="Close recording studio" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><FiX /></button>
        </header>
        <div className="grid gap-5 p-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(280px,0.65fr)]">
          <div className="space-y-3">
            {recordedBlob ? (
              <video ref={recordedVideoRef} controls playsInline className="aspect-video w-full rounded-xl bg-black" aria-label="Recording preview" />
            ) : (
              <canvas ref={canvasRef} width="1280" height="720" className="aspect-video w-full rounded-xl bg-slate-950 object-contain" aria-label="Recording composition preview" />
            )}
            <video ref={screenVideoRef} muted playsInline className="hidden" />
            <video ref={cameraVideoRef} muted playsInline className="hidden" />
            <div className="flex flex-wrap gap-2">
              {!capturing && !recordedBlob && <button type="button" disabled={!supported || starting} onClick={prepareCapture} className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"><FiMonitor />{starting ? "Preparing capture…" : "Share screen and prepare"}</button>}
              {capturing && recordingState === "ready" && <button type="button" onClick={startRecording} className="inline-flex items-center gap-2 rounded-xl bg-rose-700 px-4 py-2.5 text-sm font-bold text-white"><span className="h-2 w-2 rounded-full bg-white" />Start recording</button>}
              {(isRecording || isPaused) && <button type="button" onClick={toggleRecording} className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950">{isRecording ? <><FiPause />Pause</> : <><FiPlay />Resume</>}</button>}
              {(capturing || isRecording || isPaused) && <button type="button" onClick={stopRecording} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-bold text-slate-700"><FiSquare />Stop</button>}
              {recordedBlob && <button type="button" disabled={uploading} onClick={uploadRecording} className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"><FiUpload />{uploading ? `Uploading ${uploadProgress}%` : "Save & upload to webinar"}</button>}
              {recordedBlob && <button type="button" onClick={() => { setRecordedBlob(null); setRecordingState("idle"); setError(""); }} className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700">Discard and record again</button>}
            </div>
            {uploading && <progress className="h-2 w-full" value={uploadProgress} max="100" />}
            {recordedBlob && <p className="text-xs text-slate-500">Preview ready · {(recordedBlob.size / (1024 * 1024)).toFixed(1)} MB · {mimeType || recordedBlob.type || "browser format"}</p>}
          </div>

          <aside className="space-y-4">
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

            <div className="rounded-xl border border-slate-200 p-4">
              <h3 className="font-bold text-slate-900">Camera and background</h3>
              <label className="mt-3 flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={cameraEnabled} onChange={(event) => setCameraEnabled(event.target.checked)} disabled={capturing || isRecording || isPaused} /><FiCamera />Include webcam picture-in-picture</label>
              <label className="mt-2 flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={microphoneEnabled} onChange={(event) => setMicrophoneEnabled(event.target.checked)} disabled={capturing || isRecording || isPaused} />Include microphone</label>
              <label className="mt-3 flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={pictureInPicture} onChange={(event) => setPictureInPicture(event.target.checked)} disabled={!capturing} />Show camera bubble in composition</label>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {[["original", "Original"], ["blur", "Blur"], ["virtual", "Virtual image"]].map(([value, label]) => <button key={value} type="button" disabled={!cameraEnabled || !capturing && starting} onClick={() => setBackgroundMode(value)} className={`rounded-lg border px-2 py-2 text-xs font-semibold ${backgroundMode === value ? "border-emerald-600 bg-emerald-50 text-emerald-900" : "border-slate-200 text-slate-600"}`}>{label}</button>)}
              </div>
              {backgroundMode === "virtual" && <label className="mt-3 block text-xs font-semibold text-slate-600">Choose virtual background<input type="file" accept="image/*" onChange={(event) => chooseBackground(event.target.files?.[0])} className="mt-1 block w-full text-xs" />{backgroundFile && <span className="mt-1 block font-normal">{backgroundFile}</span>}</label>}
              {capturing && backgroundMode !== "original" && !segmenterRef.current && <p className="mt-2 text-xs text-slate-500">Preparing background segmentation…</p>}
            </div>
          </aside>
        </div>
        {(error || studioNotice) && <div className="space-y-2 px-5 pb-5">{error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}{studioNotice && <p role="status" className="rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-700">{studioNotice}</p>}</div>}
      </section>
    </div>
  );
}
