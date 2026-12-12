import React, { useEffect, useMemo, useRef, useState } from "react";
import { FiVolume2, FiVolumeX } from "react-icons/fi";
import { useParams, useSearchParams } from "react-router-dom";
import {
  getPublicWebinar,
  initializeWebinarPayment,
  postWebinarMessage,
  recordWebinarActivity,
  registerWebinarAttendee,
  verifyWebinarAccess,
  webinarHeartbeat,
} from "../api/webinars.js";

const formatClock = (seconds = 0) => {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
};

const getWebinarPlaybackUrl = (videoUrl) => {
  const uploadPath = "/video/upload/";
  if (typeof videoUrl !== "string" || !videoUrl.includes(uploadPath)) return videoUrl;
  return videoUrl.replace(uploadPath, `${uploadPath}f_mp4,vc_auto/`);
};

const safeReadSession = (key) => {
  try {
    const stored = JSON.parse(localStorage.getItem(key) || "null");
    return stored && typeof stored === "object" ? stored : null;
  } catch {
    return null;
  }
};

export default function PublicWebinar() {
  const { slug = "" } = useParams();
  const [searchParams] = useSearchParams();
  const videoRef = useRef(null);
  const lastAcceptedTime = useRef(0);
  const lastProgressReportedAt = useRef(0);
  const offerReported = useRef(false);
  const [webinar, setWebinar] = useState(null);
  const [attendee, setAttendee] = useState(null);
  const [registration, setRegistration] = useState({
    fullName: "",
    email: "",
    whatsapp: "",
    promotionalConsent: false,
  });
  const [currentTime, setCurrentTime] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState([]);
  const [unlockedOffers, setUnlockedOffers] = useState({});
  const [roomStarted, setRoomStarted] = useState(false);
  const [muted, setMuted] = useState(true);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [coverImageFailed, setCoverImageFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [payingOfferId, setPayingOfferId] = useState("");
  const [error, setError] = useState("");
  const [paymentNotice, setPaymentNotice] = useState("");
  const [paymentState, setPaymentState] = useState({ status: "idle", message: "" });
  const [paymentRetryCount, setPaymentRetryCount] = useState(0);
  const sessionKey = `marthington-webinar:${slug}`;
  const sessionStartAt = attendee?.startAt ? new Date(attendee.startAt).getTime() : 0;
  const offers = webinar?.offers?.length
    ? webinar.offers
    : webinar?.offer ? [{ ...webinar.offer, offerId: "legacy" }] : [];
  const callbackOfferId = searchParams.get("offerId") || attendee?.checkoutOfferId || "";
  const paymentOffer = offers.find((item) => String(item.offerId || "legacy") === callbackOfferId)
    || (!callbackOfferId ? offers.find((item) => item.enabled && item.actionType === "paystack") : null);
  const paymentReference = searchParams.get("reference")
    || searchParams.get("trxref")
    || attendee?.checkoutReference
    || "";
  const paymentOfferId = String(paymentOffer?.offerId || "legacy");
  const unlockedUrl = unlockedOffers[paymentOfferId] || "";

  const reportActivity = async (event, playbackSec = 0, offerId = "") => {
    if (!attendee) return;
    try {
      await recordWebinarActivity(slug, attendee.attendeeId, attendee.attendeeToken, {
        event,
        playbackSec: Math.floor(Number(playbackSec) || 0),
        ...(offerId ? { offerId } : {}),
      });
    } catch (activityError) {
      setError(activityError.message || "Session activity could not be saved.");
    }
  };

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const response = await getPublicWebinar(slug);
        if (!active) return;
        const publicWebinar = response.webinar;
        setWebinar(publicWebinar);
        const stored = safeReadSession(`marthington-webinar:${slug}`);
        if (
          stored?.attendeeId
          && stored?.attendeeToken
          && stored?.startAt
        ) {
          setAttendee(stored);
          setCurrentTime(Number(stored.elapsedSeconds) || 0);
          lastAcceptedTime.current = Number(stored.elapsedSeconds) || 0;
        }
      } catch (loadError) {
        if (active) setError(loadError.message || "This webinar could not be loaded.");
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => { active = false; };
  }, [slug]);

  useEffect(() => {
    if (!attendee || !webinar) return undefined;
    const updateCountdown = () => {
      const startAt = sessionStartAt;
      const remaining = Math.max(0, Math.ceil((startAt - Date.now()) / 1000));
      setRemainingSeconds(remaining);
    };
    updateCountdown();
    const timer = window.setInterval(updateCountdown, 1000);
    return () => window.clearInterval(timer);
  }, [attendee, webinar, sessionStartAt]);

  useEffect(() => {
    if (!attendee || !webinar || !roomStarted) return undefined;
    let cancelled = false;
    const ping = async () => {
      try {
        await webinarHeartbeat(slug, attendee.attendeeId, attendee.attendeeToken);
      } catch (heartbeatError) {
        if (!cancelled && heartbeatError.status === 401) setError(heartbeatError.message);
      }
    };
    ping();
    const timer = window.setInterval(ping, 20000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [attendee, roomStarted, slug, webinar]);

  useEffect(() => {
    if (!attendee || !webinar || !paymentOffer?.enabled
      || paymentOffer.actionType !== "paystack" || !paymentReference) {
      return undefined;
    }
    let cancelled = false;
    let attempts = 0;
    let timer;
    let lastAttemptNetworkError = false;
    const retryDelays = [1500, 3000, 6000, 10000, 15000];
    const scheduleRetry = () => {
      if (cancelled) return;
      if (attempts >= retryDelays.length + 1) {
        setPaymentState({
          status: lastAttemptNetworkError ? "unavailable" : "processing",
          message: lastAttemptNetworkError
            ? "We can’t reach the payment service right now. Your payment status is not confirmed."
            : "Your payment is still processing. Access will appear after Paystack confirmation.",
          retryable: true,
        });
        return;
      }
      timer = window.setTimeout(verify, retryDelays[attempts - 1] || 1500);
    };
    const verify = async () => {
      attempts += 1;
      if (!cancelled) setPaymentState({ status: "checking", message: "Checking your payment securely…" });
      try {
        const response = await verifyWebinarAccess(
          slug,
          attendee.attendeeId,
          attendee.attendeeToken,
          paymentReference,
          String(paymentOffer.offerId || "legacy"),
        );
        lastAttemptNetworkError = false;
        if (cancelled) return;
        if (response.status === "paid" || response.unlocked) {
          setUnlockedOffers((current) => ({
            ...current,
            [String(paymentOffer.offerId || "legacy")]: response.destinationUrl,
          }));
          setPaymentNotice("Payment confirmed. Your access is ready.");
          setPaymentState({ status: "paid", message: "" });
          return;
        }
        if (response.status === "failed") {
          setPaymentState({
            status: "failed",
            message: "Paystack confirmed that this checkout did not complete. You can try payment again or contact support.",
          });
          return;
        }
        setPaymentState({
          status: "processing",
          message: "Your payment is being confirmed. This page will check again shortly.",
        });
      } catch (verifyError) {
        if (cancelled) return;
        if ([400, 401, 404].includes(verifyError.status)) {
          setPaymentState({
            status: "unavailable",
            message: "We couldn’t verify this webinar session. Please return to the webinar or contact support.",
            retryable: false,
          });
          return;
        }
        lastAttemptNetworkError = Boolean(verifyError.isNetworkError || !verifyError.status || verifyError.status >= 500);
        setPaymentState({
          status: "unavailable",
          message: "We couldn’t reach the payment service to check your status. Your payment has not been marked as failed.",
          retryable: true,
        });
      }
      scheduleRetry();
    };
    verify();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [attendee, paymentOffer, paymentReference, paymentRetryCount, slug]);

  const visiblePrompts = useMemo(
    () => (webinar?.pinnedPrompts || []).filter((prompt) => prompt.timestampSec <= currentTime),
    [currentTime, webinar]
  );
  const visibleOffers = offers.filter((offer) =>
    offer.enabled && currentTime >= Number(offer.revealAtSec || 0));
  const offerVisible = visibleOffers.length > 0;

  const handleRegister = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const response = await registerWebinarAttendee(slug, registration);
      const startAt = webinar.startMode === "immediate"
        ? new Date(response.registeredAt || Date.now()).getTime()
        : new Date(response.registeredAt || Date.now()).getTime() + Number(webinar.jitDelaySeconds || 0) * 1000;
      const session = {
        attendeeId: response.attendeeId,
        attendeeToken: response.attendeeToken,
        fullName: registration.fullName.trim(),
        startAt: new Date(startAt).toISOString(),
        elapsedSeconds: 0,
      };
      localStorage.setItem(sessionKey, JSON.stringify(session));
      setAttendee(session);
      setCurrentTime(0);
      lastAcceptedTime.current = 0;
      lastProgressReportedAt.current = 0;
      offerReported.current = false;
      setMessages([]);
    } catch (registerError) {
      setError(registerError.message || "Registration failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const startSessionWithAudio = () => {
    setMuted(false);
    setAudioBlocked(false);
    setRoomStarted(true);
    void reportActivity("session_started", currentTime);
  };

  useEffect(() => {
    if (!roomStarted || !webinar) return undefined;
    const video = videoRef.current;
    if (!video) return undefined;
    video.muted = muted;
    video.play().catch(() => {
      if (!muted) {
        setMuted(true);
        setAudioBlocked(true);
      }
    });
    return undefined;
  }, [muted, roomStarted, webinar]);

  const handleVideoLoaded = () => {
    setVideoError(false);
    const video = videoRef.current;
    if (!video || !attendee) return;
    const stored = safeReadSession(sessionKey);
    const resumeAt = Math.max(0, Number(stored?.elapsedSeconds) || 0);
    if (Number.isFinite(video.duration) && video.duration > 0) {
      video.currentTime = Math.min(resumeAt, Math.max(0, video.duration - 0.1));
      lastAcceptedTime.current = video.currentTime;
      setCurrentTime(video.currentTime);
    }
  };

  const handleVideoTime = () => {
    const video = videoRef.current;
    if (!video) return;
    const elapsedSeconds = Math.floor(video.currentTime);
    lastAcceptedTime.current = video.currentTime;
    setCurrentTime(video.currentTime);
    try {
      const stored = safeReadSession(sessionKey);
      if (stored) localStorage.setItem(sessionKey, JSON.stringify({ ...stored, elapsedSeconds }));
    } catch {
      setError("Playback progress could not be saved in this browser.");
    }
    if (elapsedSeconds - lastProgressReportedAt.current >= 15) {
      lastProgressReportedAt.current = elapsedSeconds;
      void reportActivity("progress", elapsedSeconds);
    }
  };

  const handleVideoEnded = () => {
    const video = videoRef.current;
    if (!video) return;
    void reportActivity("session_completed", video.currentTime);
  };

  useEffect(() => {
    if (!attendee || !roomStarted || !offerVisible || offerReported.current) return;
    offerReported.current = true;
    void reportActivity("offer_viewed", currentTime);
  }, [attendee, currentTime, offerVisible, roomStarted]);

  const preventSeeking = () => {
    const video = videoRef.current;
    if (!video || Math.abs(video.currentTime - lastAcceptedTime.current) <= 1.5) return;
    video.currentTime = lastAcceptedTime.current;
  };

  const toggleMute = () => {
    const video = videoRef.current;
    if (!roomStarted) {
      startSessionWithAudio();
      return;
    }
    if (!video) return;
    const nextMuted = !muted;
    setMuted(nextMuted);
    setAudioBlocked(false);
    video.muted = nextMuted;
  };

  const sendQuestion = async (event) => {
    event.preventDefault();
    const text = question.trim();
    if (!text || !attendee) return;
    setError("");
    try {
      const response = await postWebinarMessage(slug, attendee.attendeeId, attendee.attendeeToken, {
        text,
        timestampSec: Math.floor(currentTime),
      });
      setMessages((current) => [...current, response.message]);
      setQuestion("");
    } catch (messageError) {
      setError(messageError.message || "Your question could not be sent.");
    }
  };

  const handleOffer = async (offer) => {
    if (!offer || !webinar) return;
    if (offer.actionType === "external_link") {
      window.open(offer.destinationUrl, "_blank", "noopener,noreferrer");
      return;
    }
    if (!attendee || payingOfferId) return;
    setPayingOfferId(String(offer.offerId || "legacy"));
    setError("");
    try {
      const offerId = String(offer.offerId || "legacy");
      const response = await initializeWebinarPayment(
        slug, attendee.attendeeId, attendee.attendeeToken, offerId,
      );
      const sessionWithCheckout = {
        ...attendee,
        checkoutReference: response.reference,
        checkoutOfferId: response.offerId || offerId,
      };
      localStorage.setItem(sessionKey, JSON.stringify(sessionWithCheckout));
      setAttendee(sessionWithCheckout);
      window.location.assign(response.authorizationUrl);
    } catch (paymentError) {
      setPayingOfferId("");
      setError(paymentError.message || "Could not start Paystack checkout.");
    }
  };

  if (loading) {
    return     <main className="min-h-screen bg-slate-50 p-8 text-slate-700">Loading session…</main>;
  }
  if (!webinar) {
    return <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6 text-center text-slate-900"><div><img src="/logo-icon.png" alt="Marthington" className="mx-auto mb-5 h-12 w-12 rounded-xl" /><h1 className="text-2xl font-bold">Webinar unavailable</h1><p className="mt-2 text-slate-600">{error || "This session may have ended or its link may be incorrect."}</p></div></main>;
  }
  const supportWhatsapp = String(webinar.supportWhatsapp || "").replace(/\D/g, "");
  const paymentHelpMessage = encodeURIComponent(
    `Hi, I tried to pay for ${webinar.title}, but the payment did not complete. Could you help me?`
  );

  return (
    <main className="min-h-screen bg-gradient-to-br from-slate-50 via-emerald-50/40 to-slate-100 px-4 py-8 text-slate-900 sm:px-6 lg:py-12">
      <div className="mx-auto max-w-7xl">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <a href="/" aria-label="Marthington home" className="inline-flex items-center gap-3">
            <img src="/logo-full.png" alt="Marthington" className="h-9 max-w-[190px] object-contain" />
          </a>
          <span className="rounded-full border border-emerald-200 bg-white/80 px-3 py-1.5 text-xs font-semibold text-emerald-900 shadow-sm">{webinar.sessionLabel}</span>
        </header>
        {(paymentNotice || paymentState.status !== "idle") && (
          <section
            role={paymentState.status === "failed" ? "alert" : "status"}
            className={`mb-5 rounded-2xl border px-4 py-4 shadow-sm ${
              paymentState.status === "failed"
                ? "border-rose-200 bg-rose-50 text-rose-950"
                : paymentState.status === "paid"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-950"
                  : "border-sky-200 bg-white text-slate-800"
            }`}
          >
            {paymentNotice && <p className="font-semibold">{paymentNotice}</p>}
            {paymentState.message && <p className="text-sm">{paymentState.message}</p>}
            {unlockedUrl && <a href={unlockedUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex rounded-lg bg-emerald-700 px-4 py-2 text-sm font-bold text-white hover:bg-emerald-800">Open your access link</a>}
            {paymentState.retryable && <button type="button" onClick={() => setPaymentRetryCount((count) => count + 1)} className="mt-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-50">Check payment again</button>}
            {paymentState.status === "failed" && supportWhatsapp && <a href={`https://wa.me/${supportWhatsapp}?text=${paymentHelpMessage}`} target="_blank" rel="noreferrer" className="ml-2 inline-flex rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-bold text-rose-900 hover:bg-rose-100">Contact us on WhatsApp</a>}
          </section>
        )}

        {!attendee ? (
          <>
            <section className="mx-auto grid max-w-5xl overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl md:grid-cols-[1.1fr_0.9fr]">
              <div className="relative flex min-h-[360px] flex-col justify-center overflow-hidden bg-gradient-to-br from-emerald-900 via-slate-900 to-indigo-950 p-8 text-white sm:p-12">
                {webinar.coverImageUrl && !coverImageFailed && <img src={webinar.coverImageUrl} alt={webinar.coverImageAlt || ""} onError={() => setCoverImageFailed(true)} className="absolute inset-0 h-full w-full object-cover" />}
                {webinar.coverImageUrl && !coverImageFailed && <div className="absolute inset-0 bg-slate-950/65" />}
                <div className="relative z-10">
                  <span className="w-fit rounded-full border border-white/30 bg-slate-950/30 px-3 py-1 text-xs font-semibold text-emerald-100">{webinar.sessionLabel}</span>
                  <h1 className="mt-5 text-3xl font-bold leading-tight sm:text-4xl">{webinar.title}</h1>
                  <p className="mt-4 leading-7 text-slate-100">{webinar.presenterName}{webinar.presenterRole ? ` · ${webinar.presenterRole}` : ""}</p>
                  <p className="mt-8 max-w-lg whitespace-pre-wrap text-sm leading-6 text-slate-200">{webinar.landingDescription || "Join the presentation, follow the host notes, and send questions for the team."}</p>
                </div>
              </div>
              <form onSubmit={handleRegister} className="space-y-4 bg-white p-7 sm:p-10">
                <div><h2 className="text-xl font-bold">Join the session</h2><p className="mt-1 text-sm text-slate-600">Your details are used to register you for this webinar.</p></div>
                <label className="block text-sm font-medium text-slate-700">Full name<input required autoComplete="name" value={registration.fullName} onChange={(event) => setRegistration({ ...registration, fullName: event.target.value })} className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" /></label>
                <label className="block text-sm font-medium text-slate-700">Email<input required type="email" autoComplete="email" value={registration.email} onChange={(event) => setRegistration({ ...registration, email: event.target.value })} className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" /></label>
                <label className="block text-sm font-medium text-slate-700">WhatsApp number<input required type="tel" autoComplete="tel" value={registration.whatsapp} onChange={(event) => setRegistration({ ...registration, whatsapp: event.target.value })} className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-slate-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100" /></label>
                <label className="flex items-start gap-2 text-xs leading-5 text-slate-600">
                  <input
                    type="checkbox"
                    checked={registration.promotionalConsent}
                    onChange={(event) => setRegistration({ ...registration, promotionalConsent: event.target.checked })}
                    className="mt-1 accent-emerald-500"
                  />
                  <span>Yes, email me promotional webinar follow-ups and relevant offers. This is optional; you can unsubscribe at any time.</span>
                </label>
                {error && <p role="alert" className="rounded-lg bg-rose-950 px-3 py-2 text-sm text-rose-200">{error}</p>}
                <button type="submit" disabled={submitting} className="w-full rounded-xl bg-emerald-700 px-4 py-3 font-bold text-white transition hover:bg-emerald-800 disabled:opacity-60">{submitting ? "Registering…" : "Register and continue"}</button>
                <details className="rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-600">
                  <summary className="cursor-pointer font-semibold">About this session</summary>
                  <p className="mt-2 leading-5">This is a recorded webinar, not a live broadcast. We save registration, payment status, playback progress, and questions to manage access and the session. Your camera and microphone are not accessed.</p>
                </details>
              </form>
            </section>
            {webinar.landingSections?.length > 0 && (
              <section aria-label="About the webinar" className="mx-auto mt-6 grid max-w-5xl gap-5">
                {webinar.landingSections.map((section, index) => (
                  <article key={`${section.heading}-${index}`} className="grid overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm md:grid-cols-2">
                    {section.imageUrl && <img src={section.imageUrl} alt={section.imageAlt || ""} loading="lazy" className={`h-64 w-full object-cover md:h-full ${index % 2 ? "md:order-2" : ""}`} />}
                    <div className="p-6 sm:p-8">
                      {section.heading && <h2 className="text-xl font-bold text-slate-900">{section.heading}</h2>}
                      {section.body && <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-slate-600">{section.body}</p>}
                    </div>
                  </article>
                ))}
              </section>
            )}
          </>
        ) : remainingSeconds > 0 && !roomStarted ? (
          <section className="mx-auto max-w-3xl rounded-3xl border border-slate-200 bg-white px-6 py-14 text-center shadow-xl sm:px-12">
            <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold uppercase tracking-wider text-emerald-800">Registration confirmed</span>
            <h1 className="mt-5 text-3xl font-bold">{webinar.title}</h1>
            <p className="mt-3 text-slate-600">{webinar.presenterName} · {webinar.sessionLabel}</p>
            <p className="mt-10 text-sm font-semibold uppercase tracking-widest text-slate-500">Your session begins in</p>
            <p aria-live="polite" className="mt-2 font-mono text-6xl font-bold tabular-nums text-emerald-700">{formatClock(remainingSeconds)}</p>
            <p className="mt-5 text-sm text-slate-600">Keep this page open. You’ll be able to start playback when the countdown ends.</p>
            {webinar.countdownReminder && <p className="mx-auto mt-5 max-w-xl rounded-xl bg-emerald-50 px-5 py-4 text-sm leading-6 text-emerald-950">{webinar.countdownReminder}</p>}
          </section>
        ) : !roomStarted ? (
          <section className="mx-auto max-w-3xl rounded-3xl border border-slate-200 bg-white px-6 py-14 text-center shadow-xl sm:px-12">
            <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold uppercase tracking-wider text-emerald-800">Ready when you are</span>
            <h1 className="mt-5 text-3xl font-bold">{webinar.title}</h1>
            <p className="mt-3 text-slate-600">{webinar.presenterName} · {webinar.sessionLabel}</p>
            <p className="mt-7 text-sm text-slate-600">Press start when you’re ready. Audio will play if your browser permits it.</p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button type="button" onClick={startSessionWithAudio} className="rounded-xl bg-emerald-700 px-7 py-3 font-bold text-white hover:bg-emerald-800">Start session</button>
            </div>
          </section>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
            <section className="min-w-0">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <h1 className="text-xl font-bold sm:text-2xl">{webinar.title}</h1>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-2 rounded-full bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-900"><span className="h-2 w-2 rounded-full bg-emerald-600" />RECORDED SESSION</span>
                </div>
              </div>
              <div className="relative overflow-hidden rounded-2xl border border-slate-800 bg-black shadow-xl">
                <video
                  ref={videoRef}
                  src={getWebinarPlaybackUrl(webinar.videoUrl)}
                  playsInline
                  preload="metadata"
                  controls={false}
                  muted={muted}
                  onLoadedMetadata={handleVideoLoaded}
                  onError={() => setVideoError(true)}
                  onTimeUpdate={handleVideoTime}
                  onEnded={handleVideoEnded}
                  onSeeking={preventSeeking}
                  onContextMenu={(event) => event.preventDefault()}
                  className="aspect-video w-full object-contain"
                  aria-label={`${webinar.title} video`}
                />
                <div className="absolute bottom-3 left-3 flex items-center gap-2">
                  <button type="button" onClick={toggleMute} aria-label={muted ? "Unmute audio" : "Mute audio"} title={muted ? "Unmute audio" : "Mute audio"} className="grid h-9 w-9 place-items-center rounded-full border border-white/20 bg-slate-950/85 text-white shadow backdrop-blur">
                    {muted ? <FiVolumeX aria-hidden="true" /> : <FiVolume2 aria-hidden="true" />}
                  </button>
                  {audioBlocked && <span role="status" className="rounded-lg bg-slate-950/85 px-2.5 py-1.5 text-xs text-white">Sound was blocked. Tap the speaker to retry.</span>}
                </div>
                <span className="absolute right-4 top-4 rounded-lg bg-black/70 px-2.5 py-1 font-mono text-xs text-white">{formatClock(currentTime)}</span>
              </div>
              {videoError && <p role="alert" className="mt-3 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-800">This replay could not be played. The browser-compatible video version could not be loaded; please refresh or contact the webinar host if the problem continues.</p>}
              {visibleOffers.map((offer) => {
                const offerId = String(offer.offerId || "legacy");
                return <div key={offerId} className="mt-4 rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50 to-white p-5 shadow-sm">
                  <p className="text-xs font-bold uppercase tracking-wider text-emerald-800">Next step</p>
                  <h2 className="mt-2 text-xl font-bold">{offer.headline || "Continue after the session"}</h2>
                  {offer.description && <p className="mt-2 text-sm leading-6 text-slate-600">{offer.description}</p>}
                  <OfferActionButton
                    offer={offer}
                    paying={Boolean(payingOfferId)}
                    unlockedUrl={unlockedOffers[offerId]}
                    onClick={() => handleOffer(offer)}
                  />
                </div>;
              })}
              {error && <p role="alert" className="mt-3 rounded-xl bg-rose-950 px-4 py-3 text-sm text-rose-200">{error}</p>}
            </section>

            <aside className="flex min-h-[480px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <header className="border-b border-slate-200 px-4 py-4"><h2 className="font-bold text-slate-900">Session notes & Q&A</h2><p className="mt-1 text-xs text-slate-600">Timed host notes and your messages.</p></header>
              {visibleOffers.map((offer) => {
                const offerId = String(offer.offerId || "legacy");
                return <div key={offerId} className="border-b border-emerald-100 bg-emerald-50 p-4">
                  <p className="text-xs font-bold uppercase text-emerald-800">Offer available</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">{offer.headline || "Continue after the session"}</p>
                  <OfferActionButton
                    offer={offer}
                    paying={Boolean(payingOfferId)}
                    unlockedUrl={unlockedOffers[offerId]}
                    onClick={() => handleOffer(offer)}
                    compact
                  />
                </div>;
              })}
              <div className="flex-1 space-y-3 overflow-y-auto p-4">
                {visiblePrompts.map((prompt, index) => <article key={`${prompt.timestampSec}-${index}`} className="rounded-xl border border-indigo-100 bg-indigo-50 p-3"><div className="flex items-center justify-between gap-2"><span className="rounded-full bg-indigo-100 px-2 py-1 text-[10px] font-bold uppercase text-indigo-800">{prompt.label || "Host Note"}</span><span className="font-mono text-[11px] text-slate-500">{formatClock(prompt.timestampSec)}</span></div><p className="mt-2 text-sm leading-6 text-slate-800">{prompt.message}</p></article>)}
                {messages.map((message, index) => <article key={`${message.createdAt}-${index}`} className="rounded-xl border border-slate-200 bg-slate-50 p-3"><div className="flex justify-between text-[11px] text-slate-500"><span>{attendee.fullName || "You"}</span><span>{formatClock(message.timestampSec)}</span></div><p className="mt-1 text-sm text-slate-800">{message.text}</p></article>)}
                {visiblePrompts.length === 0 && messages.length === 0 && <p className="py-8 text-center text-sm text-slate-500">Host notes will appear here as the session progresses.</p>}
              </div>
              <form onSubmit={sendQuestion} className="border-t border-slate-800 p-3">
                <label htmlFor="webinar-question" className="sr-only">Ask a question</label>
                <textarea id="webinar-question" value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={1000} rows={2} placeholder="Ask a question for the host…" className="w-full resize-none rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-emerald-600" />
                <button type="submit" disabled={!question.trim()} className="mt-2 w-full rounded-lg bg-slate-900 px-3 py-2 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50">Send question</button>
              </form>
            </aside>
          </div>
        )}
      </div>
    </main>
  );
}

function OfferActionButton({ offer, paying, unlockedUrl, onClick, compact = false }) {
  if (offer.actionType === "paystack" && unlockedUrl) {
    return <a href={unlockedUrl} target="_blank" rel="noreferrer" className={`mt-4 inline-flex rounded-xl bg-emerald-400 px-5 py-3 text-sm font-bold text-emerald-950 hover:bg-emerald-300 ${compact ? "w-full justify-center" : ""}`}>Access unlocked — continue now</a>;
  }
  return <button type="button" onClick={onClick} disabled={paying} className={`mt-4 rounded-xl bg-emerald-400 px-5 py-3 text-sm font-bold text-emerald-950 hover:bg-emerald-300 disabled:opacity-60 ${compact ? "w-full" : ""}`}>{paying ? "Opening checkout…" : offer.buttonText || (offer.actionType === "paystack" ? "Get Instant Access" : "Continue")}</button>;
}
