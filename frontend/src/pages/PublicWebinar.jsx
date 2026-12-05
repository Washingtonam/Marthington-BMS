import React, { useEffect, useMemo, useRef, useState } from "react";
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
  const [activeViewerCount, setActiveViewerCount] = useState(0);
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState([]);
  const [unlockedUrl, setUnlockedUrl] = useState("");
  const [roomStarted, setRoomStarted] = useState(false);
  const [muted, setMuted] = useState(true);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState("");
  const [paymentNotice, setPaymentNotice] = useState("");
  const sessionKey = `marthington-webinar:${slug}`;
  const sessionStartAt = attendee?.startAt ? new Date(attendee.startAt).getTime() : 0;
  const offer = webinar?.offer;

  const reportActivity = async (event, playbackSec = 0) => {
    if (!attendee) return;
    try {
      await recordWebinarActivity(slug, attendee.attendeeId, attendee.attendeeToken, {
        event,
        playbackSec: Math.floor(Number(playbackSec) || 0),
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
        const response = await webinarHeartbeat(slug, attendee.attendeeId, attendee.attendeeToken);
        if (!cancelled) setActiveViewerCount(Number(response.activeViewerCount) || 0);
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
    if (!attendee || !webinar || !offer?.enabled || offer.actionType !== "paystack") return undefined;
    let cancelled = false;
    let attempts = 0;
    let reference = searchParams.get("reference") || searchParams.get("trxref") || "";
    const verify = async () => {
      try {
        const response = await verifyWebinarAccess(
          slug,
          attendee.attendeeId,
          attendee.attendeeToken,
          reference
        );
        reference = "";
        if (!cancelled && response.unlocked) {
          setUnlockedUrl(response.destinationUrl);
          setPaymentNotice("Payment confirmed. Your access is ready.");
        }
      } catch (verifyError) {
        if (!cancelled && verifyError.status !== 502) setError(verifyError.message);
      }
      attempts += 1;
    };
    verify();
    const timer = window.setInterval(() => {
      if (attempts >= 20 || cancelled) {
        window.clearInterval(timer);
        return;
      }
      verify();
    }, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [attendee, offer, searchParams, slug]);

  const visiblePrompts = useMemo(
    () => (webinar?.pinnedPrompts || []).filter((prompt) => prompt.timestampSec <= currentTime),
    [currentTime, webinar]
  );
  const offerVisible = Boolean(offer?.enabled && currentTime >= Number(offer.revealAtSec || 0));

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

  const startSession = () => {
    setMuted(true);
    setRoomStarted(true);
    void reportActivity("session_started", currentTime);
  };

  const startSessionWithAudio = () => {
    setMuted(false);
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
        setError("Audio playback was blocked. The session started muted; use the audio control to try again.");
      } else {
        setError("Playback could not start. Tap play again and check your browser settings.");
      }
    });
    return undefined;
  }, [muted, roomStarted, webinar]);

  const handleVideoLoaded = () => {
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

  const handleOffer = async () => {
    if (!offer || !webinar) return;
    if (offer.actionType === "external_link") {
      window.open(offer.destinationUrl, "_blank", "noopener,noreferrer");
      return;
    }
    if (!attendee || paying) return;
    setPaying(true);
    setError("");
    try {
      const response = await initializeWebinarPayment(slug, attendee.attendeeId, attendee.attendeeToken);
      window.location.assign(response.authorizationUrl);
    } catch (paymentError) {
      setPaying(false);
      setError(paymentError.message || "Could not start Paystack checkout.");
    }
  };

  if (loading) {
    return <main className="min-h-screen bg-slate-950 p-8 text-slate-200">Loading session…</main>;
  }
  if (!webinar) {
    return <main className="flex min-h-screen items-center justify-center bg-slate-950 p-6 text-center text-slate-100"><div><h1 className="text-2xl font-bold">Webinar unavailable</h1><p className="mt-2 text-slate-400">{error || "This session may have ended or its link may be incorrect."}</p></div></main>;
  }

  return (
    <main className="min-h-screen bg-[#070b14] px-4 py-8 text-slate-100 sm:px-6 lg:py-12">
      <div className="mx-auto max-w-7xl">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <a href="/" className="text-sm font-bold tracking-wide text-emerald-300">MARTHINGTON</a>
          <span className="rounded-full border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-300">{webinar.sessionLabel}</span>
        </header>

        {!attendee ? (
          <section className="mx-auto grid max-w-5xl overflow-hidden rounded-3xl border border-slate-800 bg-slate-900 shadow-2xl md:grid-cols-[1.1fr_0.9fr]">
            <div className="flex flex-col justify-center bg-gradient-to-br from-emerald-950 via-slate-900 to-indigo-950 p-8 sm:p-12">
              <span className="w-fit rounded-full border border-emerald-700/70 bg-emerald-950/70 px-3 py-1 text-xs font-semibold text-emerald-200">{webinar.sessionLabel}</span>
              <h1 className="mt-5 text-3xl font-bold leading-tight sm:text-4xl">{webinar.title}</h1>
              <p className="mt-4 leading-7 text-slate-300">{webinar.presenterName}{webinar.presenterRole ? ` · ${webinar.presenterRole}` : ""}</p>
              <p className="mt-8 max-w-lg text-sm leading-6 text-slate-400">Register to join this guided webinar replay. You can follow the presentation, view host notes, and send questions for the team to follow up on.</p>
            </div>
            <form onSubmit={handleRegister} className="space-y-4 p-7 sm:p-10">
              <div><h2 className="text-xl font-bold">Join the session</h2><p className="mt-1 text-sm text-slate-400">Your details are used to register you for this webinar.</p></div>
              <label className="block text-sm font-medium text-slate-300">Full name<input required autoComplete="name" value={registration.fullName} onChange={(event) => setRegistration({ ...registration, fullName: event.target.value })} className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-white outline-none focus:border-emerald-500" /></label>
              <label className="block text-sm font-medium text-slate-300">Email<input required type="email" autoComplete="email" value={registration.email} onChange={(event) => setRegistration({ ...registration, email: event.target.value })} className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-white outline-none focus:border-emerald-500" /></label>
              <label className="block text-sm font-medium text-slate-300">WhatsApp number<input required type="tel" autoComplete="tel" value={registration.whatsapp} onChange={(event) => setRegistration({ ...registration, whatsapp: event.target.value })} className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-3 text-white outline-none focus:border-emerald-500" /></label>
              <label className="flex items-start gap-2 text-xs leading-5 text-slate-400">
                <input
                  type="checkbox"
                  checked={registration.promotionalConsent}
                  onChange={(event) => setRegistration({ ...registration, promotionalConsent: event.target.checked })}
                  className="mt-1 accent-emerald-500"
                />
                <span>Yes, email me promotional webinar follow-ups and relevant offers. This is optional; you can unsubscribe at any time.</span>
              </label>
              {error && <p role="alert" className="rounded-lg bg-rose-950 px-3 py-2 text-sm text-rose-200">{error}</p>}
              <button type="submit" disabled={submitting} className="w-full rounded-xl bg-emerald-500 px-4 py-3 font-bold text-emerald-950 transition hover:bg-emerald-400 disabled:opacity-60">{submitting ? "Registering…" : "Register and continue"}</button>
              <p className="text-center text-xs text-slate-500">This is an automated webinar session, not a live broadcast.</p>
            </form>
          </section>
        ) : remainingSeconds > 0 && !roomStarted ? (
          <section className="mx-auto max-w-3xl rounded-3xl border border-slate-800 bg-slate-900 px-6 py-14 text-center shadow-xl sm:px-12">
            <span className="rounded-full bg-emerald-950 px-3 py-1 text-xs font-bold uppercase tracking-wider text-emerald-300">Registration confirmed</span>
            <h1 className="mt-5 text-3xl font-bold">{webinar.title}</h1>
            <p className="mt-3 text-slate-400">{webinar.presenterName} · {webinar.sessionLabel}</p>
            <p className="mt-10 text-sm font-semibold uppercase tracking-widest text-slate-500">Your session begins in</p>
            <p aria-live="polite" className="mt-2 font-mono text-6xl font-bold tabular-nums text-emerald-300">{formatClock(remainingSeconds)}</p>
            <p className="mt-5 text-sm text-slate-400">Keep this page open. You’ll be able to start playback when the countdown ends.</p>
          </section>
        ) : !roomStarted ? (
          <section className="mx-auto max-w-3xl rounded-3xl border border-slate-800 bg-slate-900 px-6 py-14 text-center shadow-xl sm:px-12">
            <span className="rounded-full bg-emerald-950 px-3 py-1 text-xs font-bold uppercase tracking-wider text-emerald-300">Ready when you are</span>
            <h1 className="mt-5 text-3xl font-bold">{webinar.title}</h1>
            <p className="mt-3 text-slate-400">{webinar.presenterName} · {webinar.sessionLabel}</p>
            <p className="mt-7 text-sm text-slate-400">Press play to start the guided session. Playback begins muted so you can enable audio when ready.</p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button type="button" onClick={startSession} className="rounded-xl bg-emerald-500 px-7 py-3 font-bold text-emerald-950 hover:bg-emerald-400">Start webinar muted</button>
              <button type="button" onClick={toggleMute} className="rounded-xl border border-slate-600 px-7 py-3 font-bold text-slate-100 hover:bg-slate-800">Click to unmute audio</button>
            </div>
          </section>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
            <section className="min-w-0">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                <h1 className="text-xl font-bold sm:text-2xl">{webinar.title}</h1>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-2 rounded-full bg-rose-950/70 px-3 py-1.5 text-xs font-bold text-rose-200"><span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" />IN SESSION</span>
                  <span className="rounded-full border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-slate-300">{activeViewerCount} watching</span>
                </div>
              </div>
              <div className="relative overflow-hidden rounded-2xl border border-slate-800 bg-black shadow-xl">
                <video
                  ref={videoRef}
                  src={webinar.videoUrl}
                  playsInline
                  preload="metadata"
                  controls={false}
                  muted={muted}
                  onLoadedMetadata={handleVideoLoaded}
                  onTimeUpdate={handleVideoTime}
                  onEnded={handleVideoEnded}
                  onSeeking={preventSeeking}
                  onContextMenu={(event) => event.preventDefault()}
                  className="aspect-video w-full object-contain"
                  aria-label={`${webinar.title} video`}
                />
                <div className="absolute bottom-4 left-4 flex items-center gap-3 rounded-xl border border-white/10 bg-slate-950/85 px-3 py-2 backdrop-blur">
                  <button type="button" onClick={toggleMute} aria-label={muted ? "Unmute audio" : "Mute audio"} className="text-sm font-semibold text-white">{muted ? "Unmute audio" : "Mute audio"}</button>
                  <input aria-label="Volume" type="range" min="0" max="1" step="0.05" defaultValue="0.8" onChange={(event) => { if (videoRef.current) videoRef.current.volume = Number(event.target.value); }} className="w-20 accent-emerald-400" />
                </div>
                <span className="absolute right-4 top-4 rounded-lg bg-black/70 px-2.5 py-1 font-mono text-xs text-white">{formatClock(currentTime)}</span>
              </div>
              {offerVisible && offer && <div className="mt-4 rounded-2xl border border-emerald-500/40 bg-gradient-to-r from-emerald-950 to-slate-900 p-5 shadow-lg shadow-emerald-950/30">
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-300">Next step</p>
                <h2 className="mt-2 text-xl font-bold">{offer.headline || "Continue after the session"}</h2>
                {offer.description && <p className="mt-2 text-sm leading-6 text-slate-300">{offer.description}</p>}
                <OfferActionButton offer={offer} paying={paying} unlockedUrl={unlockedUrl} onClick={handleOffer} />
              </div>}
              {paymentNotice && <p role="status" className="mt-3 rounded-xl bg-emerald-950 px-4 py-3 text-sm text-emerald-200">{paymentNotice}</p>}
              {error && <p role="alert" className="mt-3 rounded-xl bg-rose-950 px-4 py-3 text-sm text-rose-200">{error}</p>}
            </section>

            <aside className="flex min-h-[480px] flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900">
              <header className="border-b border-slate-800 px-4 py-4"><h2 className="font-bold">Session notes & Q&A</h2><p className="mt-1 text-xs text-slate-400">Timed host notes and your messages.</p></header>
              {offerVisible && offer && <div className="border-b border-emerald-900 bg-emerald-950/60 p-4"><p className="text-xs font-bold uppercase text-emerald-300">Offer available</p><p className="mt-1 text-sm font-semibold">{offer.headline || "Continue after the session"}</p><OfferActionButton offer={offer} paying={paying} unlockedUrl={unlockedUrl} onClick={handleOffer} compact /></div>}
              <div className="flex-1 space-y-3 overflow-y-auto p-4">
                {visiblePrompts.map((prompt, index) => <article key={`${prompt.timestampSec}-${index}`} className="rounded-xl border border-indigo-900/80 bg-indigo-950/50 p-3"><div className="flex items-center justify-between gap-2"><span className="rounded-full bg-indigo-900 px-2 py-1 text-[10px] font-bold uppercase text-indigo-200">{prompt.label || "Host Note"}</span><span className="font-mono text-[11px] text-slate-400">{formatClock(prompt.timestampSec)}</span></div><p className="mt-2 text-sm leading-6 text-slate-200">{prompt.message}</p></article>)}
                {messages.map((message, index) => <article key={`${message.createdAt}-${index}`} className="rounded-xl border border-slate-700 bg-slate-800/80 p-3"><div className="flex justify-between text-[11px] text-slate-400"><span>{attendee.fullName || "You"}</span><span>{formatClock(message.timestampSec)}</span></div><p className="mt-1 text-sm text-slate-200">{message.text}</p></article>)}
                {visiblePrompts.length === 0 && messages.length === 0 && <p className="py-8 text-center text-sm text-slate-500">Host notes will appear here as the session progresses.</p>}
              </div>
              <form onSubmit={sendQuestion} className="border-t border-slate-800 p-3">
                <label htmlFor="webinar-question" className="sr-only">Ask a question</label>
                <textarea id="webinar-question" value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={1000} rows={2} placeholder="Ask a question for the host…" className="w-full resize-none rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-emerald-500" />
                <button type="submit" disabled={!question.trim()} className="mt-2 w-full rounded-lg bg-slate-100 px-3 py-2 text-sm font-bold text-slate-900 hover:bg-white disabled:opacity-50">Send question</button>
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
