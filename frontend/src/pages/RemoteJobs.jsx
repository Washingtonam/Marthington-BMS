import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { FiArrowUpRight, FiCheck, FiClock, FiShield, FiUsers } from "react-icons/fi";
import request from "../api/client.js";

const loadPixelRegistry = () => {
  if (!window.__marthinsenRemoteJobsPixels) {
    window.__marthinsenRemoteJobsPixels = {
      metaIds: new Set(),
      tiktokIds: new Set()
    };
  }
  return window.__marthinsenRemoteJobsPixels;
};

const initializeMetaPixel = (pixelId) => {
  const registry = loadPixelRegistry();
  if (typeof window.fbq !== "function") {
    const fbq = (...args) => {
      if (fbq.callMethod) fbq.callMethod.apply(fbq, args);
      else fbq.queue.push(args);
    };
    fbq.queue = [];
    fbq.loaded = true;
    fbq.version = "2.0";
    window.fbq = fbq;
    window._fbq = fbq;
    if (!document.querySelector("script[data-marthinsen-meta-pixel]")) {
      const script = document.createElement("script");
      script.async = true;
      script.src = "https://connect.facebook.net/en_US/fbevents.js";
      script.dataset.marthinsenMetaPixel = "true";
      document.head.appendChild(script);
    }
  }

  if (!registry.metaIds.has(pixelId)) {
    window.fbq("init", pixelId);
    registry.metaIds.add(pixelId);
  }
  window.fbq("track", "PageView");
};

const initializeTikTokPixel = (pixelId) => {
  const registry = loadPixelRegistry();
  if (!window.ttq || typeof window.ttq.load !== "function") {
    const ttq = function (...args) {
      ttq.queue.push(args);
    };
    ttq.queue = [];
    const methods = ["page", "track", "identify", "debug", "on", "off", "once", "ready", "alias", "group"];
    methods.forEach((method) => {
      ttq[method] = (...args) => ttq.queue.push([method, ...args]);
    });
    ttq.load = (id) => {
      const script = document.createElement("script");
      script.async = true;
      script.src = `https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=${encodeURIComponent(id)}&lib=ttq`;
      script.dataset.marthinsenTikTokPixel = "true";
      document.head.appendChild(script);
    };
    window.ttq = ttq;
  }

  if (!registry.tiktokIds.has(pixelId)) {
    window.ttq.load(pixelId);
    registry.tiktokIds.add(pixelId);
  }
  window.ttq.page();
};

const trackRemoteJobsEvent = (config, eventName, value) => {
  const payload = { value: Number(value || 0), currency: "NGN" };
  if (config?.metaPixelId && typeof window.fbq === "function") {
    window.fbq("track", eventName, payload);
  }
  if (config?.tiktokPixelId && typeof window.ttq?.track === "function") {
    window.ttq.track(eventName, payload);
  }
};

const trackRemoteJobsPurchaseOnce = (config, reference, amount) => {
  const storageKey = `marthinsen_remote_jobs_purchase:${reference}`;
  try {
    if (window.sessionStorage.getItem(storageKey)) return;
    window.sessionStorage.setItem(storageKey, "1");
  } catch {
    // Continue tracking even if browser storage is unavailable.
  }
  trackRemoteJobsEvent(config, "Purchase", amount);
};

const formatNaira = (amount) => `₦${Number(amount || 0).toLocaleString("en-NG")}`;

const formatCountdown = (seconds) => {
  const safeSeconds = Math.max(0, Number(seconds) || 0);
  const days = Math.floor(safeSeconds / 86400);
  const hours = Math.floor((safeSeconds % 86400) / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const remainingSeconds = safeSeconds % 60;
  const clock = [hours, minutes, remainingSeconds].map((value) => String(value).padStart(2, "0")).join(":");
  return days ? `${days}d ${clock}` : clock;
};

const getWhatsAppUrl = (config) => {
  const number = String(config?.whatsappNumber || "").replace(/\D/g, "");
  if (!number) return "";
  return `https://wa.me/${number}?text=${encodeURIComponent(config?.whatsappMessage || "")}`;
};

const RemoteJobs = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const urlReference = (searchParams.get("ref") || "").trim();
  const [config, setConfig] = useState(null);
  const [configLoading, setConfigLoading] = useState(true);
  const [configError, setConfigError] = useState("");
  const [countdownSeconds, setCountdownSeconds] = useState(null);
  const [socialProofIndex, setSocialProofIndex] = useState(0);
  const [socialProofVisible, setSocialProofVisible] = useState(true);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [whatsappPhone, setWhatsappPhone] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");
  const [reference, setReference] = useState(urlReference);
  const [accessState, setAccessState] = useState(null);
  const [verifying, setVerifying] = useState(false);
  const [referenceError, setReferenceError] = useState("");
  const verifyPromises = useRef(new Map());
  const pixelConfig = useRef(config);
  const initializedPixelKey = useRef("");

  pixelConfig.current = config;

  const loadPublicConfig = useCallback(async () => {
    try {
      setConfigLoading(true);
      setConfigError("");
      const data = await request("/remote-jobs/public-config");
      if (!data || typeof data !== "object") {
        throw new Error("Remote Jobs settings could not be loaded.");
      }
      setConfig(data);
    } catch (error) {
      setConfigError(error.message || "Remote Jobs settings could not be loaded.");
    } finally {
      setConfigLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPublicConfig();
  }, [loadPublicConfig]);

  useEffect(() => {
    if (!config) return;
    const pixelKey = `${config.metaPixelId || ""}:${config.tiktokPixelId || ""}`;
    if (initializedPixelKey.current === pixelKey) return;
    initializedPixelKey.current = pixelKey;
    try {
      if (config.metaPixelId) initializeMetaPixel(String(config.metaPixelId).trim());
      if (config.tiktokPixelId) initializeTikTokPixel(String(config.tiktokPixelId).trim());
    } catch (error) {
      console.warn("Remote Jobs pixel initialization failed:", error.message);
    }
  }, [config]);

  useEffect(() => {
    if (!config || config.countdownMode === "none") {
      setCountdownSeconds(null);
      return undefined;
    }

    let deadline = 0;
    if (config.countdownMode === "deadline") {
      deadline = new Date(config.countdownDeadline).getTime();
    } else if (config.countdownMode === "evergreen") {
      const storageKey = "marthinsen_remote_jobs_evergreen_deadline";
      try {
        const savedDeadline = Number(window.sessionStorage.getItem(storageKey));
        deadline = savedDeadline > Date.now()
          ? savedDeadline
          : Date.now() + Math.max(0, Number(config.countdownMinutes) || 0) * 60 * 1000;
        window.sessionStorage.setItem(storageKey, String(deadline));
      } catch {
        deadline = Date.now() + Math.max(0, Number(config.countdownMinutes) || 0) * 60 * 1000;
      }
    }

    if (!Number.isFinite(deadline) || deadline <= 0) {
      setCountdownSeconds(null);
      return undefined;
    }

    const updateCountdown = () => {
      setCountdownSeconds(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
    };
    updateCountdown();
    const timer = window.setInterval(updateCountdown, 1000);
    return () => window.clearInterval(timer);
  }, [config?.countdownMode, config?.countdownMinutes, config?.countdownDeadline, config]);

  const socialProof = useMemo(
    () => (config?.showSocialProof && Array.isArray(config.socialProof) ? config.socialProof.filter((item) => item?.name) : []),
    [config]
  );
  const activeSocialProof = socialProof.length ? socialProof[socialProofIndex % socialProof.length] : null;
  const whatsappUrl = getWhatsAppUrl(config);
  const telegramDeliveryConfigured = config?.telegramDeliveryConfigured !== false;

  useEffect(() => {
    if (socialProof.length < 2) return undefined;
    let showTimer;
    const timer = window.setInterval(() => {
      setSocialProofVisible(false);
      showTimer = window.setTimeout(() => {
        setSocialProofIndex((current) => (current + 1) % socialProof.length);
        setSocialProofVisible(true);
      }, 300);
    }, 6500);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(showTimer);
    };
  }, [socialProof.length]);

  const verifyReference = useCallback(async (rawReference) => {
    const normalizedReference = String(rawReference || "").trim();
    if (!normalizedReference) {
      setReferenceError("Enter your Paystack payment reference to continue.");
      return;
    }
    const pending = verifyPromises.current.get(normalizedReference);
    if (pending) return pending;

    setReference(normalizedReference);
    setReferenceError("");
    setAccessState({ status: "checking", reference: normalizedReference });
    setVerifying(true);

    const task = (async () => {
      let verified = false;
      try {
        const result = await request("/remote-jobs/verify-payment", {
          method: "POST",
          body: JSON.stringify({ reference: normalizedReference })
        });
        verified = result?.paid === true;
        if (verified) {
          trackRemoteJobsPurchaseOnce(
            pixelConfig.current,
            normalizedReference,
            result.amountNgn || pixelConfig.current?.accessFeeNgn
          );
        }
      } catch (error) {
        console.warn("Remote Jobs payment verification is pending:", error.message);
      }

      try {
        const access = await request(`/remote-jobs/access/${encodeURIComponent(normalizedReference)}`);
        if (access?.unlocked === true && typeof access.telegramInviteLink === "string" && access.telegramInviteLink.trim()) {
          if (!verified) {
            trackRemoteJobsPurchaseOnce(
              pixelConfig.current,
              normalizedReference,
              pixelConfig.current?.accessFeeNgn
            );
          }
          setAccessState({
            status: "unlocked",
            reference: normalizedReference,
            telegramInviteLink: access.telegramInviteLink,
            telegramBackupHandle: access.telegramBackupHandle || "",
            channelTitle: access.channelTitle || pixelConfig.current?.channelTitle || "Marthinsen Remote Jobs"
          });
        } else if (verified && pixelConfig.current?.telegramDeliveryConfigured === false) {
          setAccessState({ status: "delivery-unavailable", reference: normalizedReference });
        } else {
          setAccessState({ status: "locked", reference: normalizedReference });
        }
      } catch {
        setAccessState({
          status: verified && pixelConfig.current?.telegramDeliveryConfigured === false
            ? "delivery-unavailable"
            : "locked",
          reference: normalizedReference
        });
      } finally {
        setVerifying(false);
      }
    })();

    verifyPromises.current.set(normalizedReference, task);
    try {
      await task;
    } finally {
      verifyPromises.current.delete(normalizedReference);
    }
  }, []);

  useEffect(() => {
    if (!urlReference) {
      setReference("");
      setAccessState(null);
      setReferenceError("");
      return;
    }
    setReference(urlReference);
    verifyReference(urlReference);
  }, [urlReference, verifyReference]);

  const handleReferenceSubmit = (event) => {
    event.preventDefault();
    const nextReference = reference.trim();
    if (!nextReference) {
      setReferenceError("Enter your Paystack payment reference to continue.");
      return;
    }
    setReferenceError("");
    setAccessState(null);
    setSearchParams({ ref: nextReference });
  };

  const handleCheckout = async (event) => {
    event.preventDefault();
    if (!config?.isActive || !telegramDeliveryConfigured || submitting) return;
    setCheckoutError("");
    setSubmitting(true);
    trackRemoteJobsEvent(config, "InitiateCheckout", config.accessFeeNgn);

    try {
      const payment = await request("/remote-jobs/initialize-payment", {
        method: "POST",
        body: JSON.stringify({ fullName, email, whatsappPhone })
      });
      if (!payment?.authorization_url) {
        throw new Error("Paystack did not return a checkout link. Please try again.");
      }
      window.location.assign(payment.authorization_url);
    } catch (error) {
      setCheckoutError(error.message || "Could not start checkout. Please try again.");
      setSubmitting(false);
    }
  };

  if (configLoading && !config) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 text-white">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-emerald-400 border-t-transparent" />
          <p className="mt-4 text-sm font-semibold text-slate-300">Loading Remote Jobs access…</p>
        </div>
      </main>
    );
  }

  if (!config) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4">
        <div className="w-full max-w-lg rounded-3xl border border-white/10 bg-white p-8 text-center shadow-2xl">
          <h1 className="text-2xl font-black text-slate-900">Marthinsen Remote Jobs</h1>
          <p role="alert" className="mt-3 text-sm text-rose-700">{configError || "The access page is temporarily unavailable."}</p>
          <button type="button" onClick={loadPublicConfig} className="mt-6 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-bold text-white hover:bg-emerald-700">
            Try again
          </button>
        </div>
      </main>
    );
  }

  const referenceForStatus = urlReference || reference.trim();
  const currentAccessState = accessState?.reference === referenceForStatus ? accessState : null;
  const pageHeader = (
    <header className="mb-8 flex flex-col gap-5 border-b border-white/10 pb-6 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.3em] text-emerald-300">Powered by Marthington Synergy Solutions Limited</p>
        <h1 className="mt-3 text-3xl font-black tracking-tight text-white sm:text-4xl">Marthinsen Remote Jobs</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-300">Verified remote opportunities and one-time channel access.</p>
      </div>
      <div className="rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-slate-200 sm:text-right">
        <p className="font-bold text-white">{config.channelTitle}</p>
        <p className="mt-1 max-w-xs text-xs leading-5 text-slate-400">{config.subheadline}</p>
      </div>
    </header>
  );

  if (!config.isActive) {
    return (
      <main className="min-h-screen bg-[radial-gradient(circle_at_top,_rgba(16,185,129,0.18),transparent_34%),#020617] px-4 py-8 text-white sm:px-6 sm:py-12">
        <div className="mx-auto max-w-4xl">
          {pageHeader}
          <section className="mx-auto max-w-2xl rounded-[2rem] border border-amber-300/20 bg-white p-7 text-center shadow-[0_30px_90px_rgba(0,0,0,0.35)] sm:p-10">
            <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-700"><FiUsers size={24} /></span>
            <p className="mt-5 text-xs font-black uppercase tracking-[0.24em] text-amber-700">Access update</p>
            <h2 className="mt-2 text-3xl font-black text-slate-950">Current Batch Full / Paused</h2>
            <p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-slate-600">New access is paused for now. Chat with our team on WhatsApp to ask about the next batch or confirm availability.</p>
            {whatsappUrl && (
              <a href={whatsappUrl} target="_blank" rel="noreferrer" className="mt-7 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3.5 text-sm font-bold text-white hover:bg-emerald-700">
                Chat with us on WhatsApp <FiArrowUpRight aria-hidden="true" />
              </a>
            )}
          </section>
          {referenceForStatus && (
            <AccessStatus
              reference={referenceForStatus}
              referenceInput={reference}
              setReferenceInput={(value) => { setReference(value); setAccessState(null); }}
              onSubmit={handleReferenceSubmit}
              onVerify={() => verifyReference(referenceForStatus)}
              accessState={currentAccessState}
              verifying={verifying}
              error={referenceError}
              whatsappUrl={whatsappUrl}
            />
          )}
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen overflow-hidden bg-[radial-gradient(circle_at_15%_0%,_rgba(16,185,129,0.2),transparent_32%),radial-gradient(circle_at_90%_15%,_rgba(59,130,246,0.16),transparent_28%),#020617] px-4 py-6 text-white sm:px-6 sm:py-10">
      <div className="mx-auto max-w-6xl">
        {pageHeader}
        {config.demoMode && (
          <div role="status" className="mb-6 rounded-2xl border border-sky-300/20 bg-sky-300/10 px-4 py-3 text-sm text-sky-100">
            Demo preview — checkout and payment verification are disabled; no live payment will be initiated.
          </div>
        )}
        <div className="grid items-start gap-8 lg:grid-cols-[1.05fr_0.95fr]">
          <section className="pt-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-300/20 bg-emerald-300/10 px-3 py-1.5 text-xs font-bold text-emerald-200">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
              Verified remote opportunities
            </div>
            <h2 className="mt-5 max-w-2xl text-4xl font-black leading-[1.08] tracking-tight sm:text-5xl">
              Build your remote career with <span className="text-emerald-300">real opportunities.</span>
            </h2>
            <p className="mt-5 max-w-2xl text-base leading-7 text-slate-300">
              Get curated openings delivered directly to your phone—without recurring subscriptions or guesswork.
            </p>

            <ul className="mt-7 space-y-3">
              {[
                "Daily verified remote links: Customer Support, Virtual Assistance, Admin, Tech, Data & Sales",
                "No ghost jobs—openings are checked before they are shared",
                "One-time payment for lifetime channel access"
              ].map((item) => (
                <li key={item} className="flex items-start gap-3 text-sm leading-6 text-slate-200">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-400/15 text-emerald-300"><FiCheck size={13} /></span>
                  {item}
                </li>
              ))}
            </ul>

            {config.showWhatsappButton && whatsappUrl && (
              <a href={whatsappUrl} target="_blank" rel="noreferrer" className="mt-7 inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-sm font-bold text-white transition hover:border-emerald-300/50 hover:bg-white/10">
                Have a question? Chat on WhatsApp <FiArrowUpRight aria-hidden="true" />
              </a>
            )}

            {socialProof.length > 0 && activeSocialProof && (
              <div aria-live="polite" className={`pointer-events-none fixed bottom-5 left-4 z-30 max-w-[calc(100vw-2rem)] rounded-2xl border border-white/10 bg-slate-900/95 px-4 py-3 shadow-2xl backdrop-blur transition-all duration-300 sm:bottom-7 sm:left-7 ${socialProofVisible ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"}`}>
                <p className="text-xs font-bold text-white">{activeSocialProof.name}{activeSocialProof.city ? ` from ${activeSocialProof.city}` : ""}</p>
                <p className="mt-1 text-[11px] text-slate-300">joined the {config.channelTitle} updates</p>
              </div>
            )}
          </section>

          <section className="rounded-[2rem] border border-white/10 bg-white p-5 text-slate-900 shadow-[0_30px_100px_rgba(0,0,0,0.4)] sm:p-7">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-black uppercase tracking-[0.22em] text-emerald-700">One-time access</p>
                <h3 className="mt-2 text-2xl font-black text-slate-950">Join the private channel</h3>
              </div>
              <span className="rounded-full bg-rose-50 px-3 py-1.5 text-xs font-black text-rose-700">
                Only {Number(config.remainingSlots || 0).toLocaleString("en-NG")} slots left in this batch
              </span>
            </div>

            <div className="mt-5 flex flex-wrap items-end gap-x-3 gap-y-1">
              <span className="text-4xl font-black tracking-tight text-slate-950">{formatNaira(config.accessFeeNgn)}</span>
              {Number(config.anchorPriceNgn) > Number(config.accessFeeNgn) && (
                <span className="pb-1 text-lg font-semibold text-slate-400 line-through">{formatNaira(config.anchorPriceNgn)}</span>
              )}
              <span className="pb-1 text-xs font-semibold text-slate-500">one-time · lifetime access</span>
            </div>

            {config.countdownMode !== "none" && countdownSeconds !== null && (
              <div className="mt-5 flex items-center justify-between rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3">
                <span className="flex items-center gap-2 text-xs font-bold text-amber-900"><FiClock aria-hidden="true" /> Offer timer</span>
                <span className="font-mono text-lg font-black tabular-nums text-amber-900">{formatCountdown(countdownSeconds)}</span>
              </div>
            )}

            {!telegramDeliveryConfigured && (
              <div role="status" className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 p-4">
                <h4 className="font-bold text-amber-950">Checkout temporarily unavailable</h4>
                <p className="mt-1 text-sm leading-6 text-amber-900">Telegram access delivery is being configured. Please check back shortly.</p>
                {config.showWhatsappButton && whatsappUrl && (
                  <a href={whatsappUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-2 text-sm font-bold text-emerald-800 underline">
                    Ask us on WhatsApp <FiArrowUpRight aria-hidden="true" />
                  </a>
                )}
              </div>
            )}

            {checkoutError && <p role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-sm text-rose-800">{checkoutError}</p>}

            {telegramDeliveryConfigured && <form onSubmit={handleCheckout} className="mt-5 space-y-3">
              <label className="block text-xs font-bold text-slate-700">
                Full Name
                <input required autoComplete="name" value={fullName} onChange={(event) => setFullName(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100" placeholder="Your full name" />
              </label>
              <label className="block text-xs font-bold text-slate-700">
                Email Address
                <input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100" placeholder="you@example.com" />
              </label>
              <label className="block text-xs font-bold text-slate-700">
                WhatsApp Phone Number
                <input required type="tel" autoComplete="tel" value={whatsappPhone} onChange={(event) => setWhatsappPhone(event.target.value)} className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-3 text-sm outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100" placeholder="e.g. 08012345678" />
              </label>
              <button type="submit" disabled={submitting || configLoading || Number(config.remainingSlots) <= 0} className="mt-2 w-full rounded-xl bg-emerald-600 px-4 py-3.5 text-sm font-black text-white shadow-lg shadow-emerald-900/15 transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60">
                {submitting ? "Preparing secure checkout…" : Number(config.remainingSlots) <= 0 ? "This batch is full" : `Get lifetime access · ${formatNaira(config.accessFeeNgn)}`}
              </button>
              <p className="flex items-center justify-center gap-1.5 text-center text-[11px] text-slate-500"><FiShield aria-hidden="true" /> Secure Paystack checkout · no recurring billing</p>
            </form>}

            <div className="mt-6 border-t border-slate-100 pt-5">
              <p className="text-sm font-bold text-slate-900">Already paid?</p>
              <p className="mt-1 text-xs leading-5 text-slate-500">Enter your payment reference to confirm your access.</p>
              <form onSubmit={handleReferenceSubmit} className="mt-3 flex gap-2">
                <input
                  aria-label="Paystack payment reference"
                  value={reference}
                  onChange={(event) => { setReference(event.target.value); setAccessState(null); setReferenceError(""); }}
                  className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-2.5 text-xs outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                  placeholder="Enter payment reference"
                />
                <button type="submit" disabled={!reference.trim()} className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50">
                  Verify
                </button>
              </form>
              {referenceError && <p role="alert" className="mt-2 text-xs text-rose-700">{referenceError}</p>}
              <AccessStatus
                reference={referenceForStatus}
                referenceInput={reference}
                setReferenceInput={(value) => { setReference(value); setAccessState(null); }}
                onSubmit={handleReferenceSubmit}
                onVerify={() => verifyReference(referenceForStatus)}
                accessState={currentAccessState}
                verifying={verifying}
                error={referenceError}
                whatsappUrl={whatsappUrl}
              />
            </div>
          </section>
        </div>
        <footer className="mt-10 border-t border-white/10 pt-5 text-center text-xs text-slate-500">
          Marthington Synergy Solutions Limited · Secure one-time checkout
        </footer>
      </div>
    </main>
  );
};

const AccessStatus = ({ reference, referenceInput, setReferenceInput, onSubmit, onVerify, accessState, verifying, error, whatsappUrl }) => {
  if (!reference && !accessState) return null;

  if (accessState?.status === "delivery-unavailable") {
    return (
      <div role="status" className="mt-4 rounded-2xl border border-sky-200 bg-sky-50 p-4">
        <h4 className="text-base font-black text-sky-950">Payment confirmed — delivery is being configured</h4>
        <p className="mt-1 text-xs leading-5 text-sky-900">Your payment is confirmed, but the Telegram invite is not configured yet. Please contact us for help.</p>
        {whatsappUrl && (
          <a href={whatsappUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-2 text-xs font-bold text-sky-900 underline">
            Contact support on WhatsApp <FiArrowUpRight aria-hidden="true" />
          </a>
        )}
      </div>
    );
  }

  if (accessState?.status === "unlocked") {
    return (
      <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-600 text-white"><FiCheck aria-hidden="true" /></span>
        <h4 className="mt-3 text-lg font-black text-emerald-950">Payment confirmed — you’re in!</h4>
        <p className="mt-1 text-sm leading-6 text-emerald-900">Your one-time access to {accessState.channelTitle} is ready.</p>
        <a
          href={accessState.telegramInviteLink}
          target="_blank"
          rel="noreferrer"
          className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#229ED9] px-4 py-3 text-sm font-black text-white hover:bg-[#168bc1]"
        >
          Join Marthinsen Remote Jobs on Telegram <FiArrowUpRight aria-hidden="true" />
        </a>
        {accessState.telegramBackupHandle && (
          <p className="mt-3 text-xs text-emerald-900">
            Backup Telegram contact: <span className="font-bold">{accessState.telegramBackupHandle}</span>
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 p-4">
      <h4 className="text-base font-black text-amber-950">Payment Not Yet Confirmed</h4>
      <p className="mt-1 text-xs leading-5 text-amber-900">
        {verifying ? "We’re checking your payment securely. This can take a moment." : error || "Your payment is not confirmed yet. You can retry verification below."}
      </p>
      {reference && (
        <button type="button" onClick={onVerify} disabled={verifying} className="mt-3 rounded-xl bg-amber-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-amber-800 disabled:opacity-50">
          {verifying ? "Verifying…" : "Verify Payment Now"}
        </button>
      )}
      {!reference && (
        <form onSubmit={onSubmit} className="mt-3 flex gap-2">
          <input
            aria-label="Payment reference for verification"
            value={referenceInput}
            onChange={(event) => setReferenceInput(event.target.value)}
            className="min-w-0 flex-1 rounded-xl border border-amber-300 bg-white px-3 py-2.5 text-xs outline-none focus:ring-2 focus:ring-amber-200"
            placeholder="Enter payment reference"
          />
          <button type="submit" className="rounded-xl bg-amber-900 px-3 py-2.5 text-xs font-bold text-white">Verify</button>
        </form>
      )}
    </div>
  );
};

export default RemoteJobs;

