import React, { useEffect, useRef, useState } from "react";
import { FiArrowUpRight, FiCheck, FiChevronDown, FiMoon, FiSun } from "react-icons/fi";
import "../styles/presentation.css";

export const CONFIG = {
  videoUrl: import.meta.env.VITE_PRESENTATION_VIDEO_URL || "",
  whatsappNumber: "2348179736442",
  revealAtSeconds: 570,
  partnerPriceNgn: 10000,
  mentorshipPriceNgn: 100000,
  yearlyCommissionNgn: 30000,
  monthlyCommissionNgn: 3000,
};

let youtubeApiPromise;

const loadYouTubeApi = () => {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!youtubeApiPromise) {
    youtubeApiPromise = new Promise((resolve, reject) => {
      const previousCallback = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        previousCallback?.();
        resolve(window.YT);
      };
      let script = document.querySelector('script[src="https://www.youtube.com/iframe_api"]');
      if (!script) {
        script = document.createElement("script");
        script.src = "https://www.youtube.com/iframe_api";
        script.async = true;
        document.head.appendChild(script);
      }
      script.addEventListener("error", () => reject(new Error("The YouTube player could not be loaded.")), { once: true });
    });
  }
  return youtubeApiPromise;
};

export const getYouTubeVideoId = (url) => {
  try {
    const parsedUrl = new URL(url);
    if (parsedUrl.hostname === "youtu.be") return parsedUrl.pathname.slice(1).split("/")[0] || "";
    if (!["youtube.com", "www.youtube.com", "m.youtube.com", "youtube-nocookie.com", "www.youtube-nocookie.com"].includes(parsedUrl.hostname)) {
      return "";
    }
    if (parsedUrl.pathname === "/watch") return parsedUrl.searchParams.get("v") || "";
    const embed = parsedUrl.pathname.match(/^\/(?:embed|shorts)\/([^/?]+)/);
    return embed?.[1] || "";
  } catch {
    return "";
  }
};

const formatNgn = (amount) => `₦${Number(amount).toLocaleString("en-NG")}`;

const whatsappUrl = (message) =>
  `https://wa.me/${CONFIG.whatsappNumber}?text=${encodeURIComponent(message)}`;

function YouTubeStage({ videoId, onTimeUpdate }) {
  const playerHostRef = useRef(null);
  const timeUpdateRef = useRef(onTimeUpdate);

  timeUpdateRef.current = onTimeUpdate;

  useEffect(() => {
    let player;
    let timer;
    let cancelled = false;

    loadYouTubeApi().then((youtube) => {
      if (cancelled || !playerHostRef.current) return;
      player = new youtube.Player(playerHostRef.current, {
        videoId,
        host: "https://www.youtube-nocookie.com",
        playerVars: {
          autoplay: 0,
          controls: 1,
          playsinline: 1,
          rel: 0,
          origin: window.location.origin,
        },
        events: {
          onReady: () => {
            timer = window.setInterval(() => {
              const time = player?.getCurrentTime?.();
              if (Number.isFinite(time)) timeUpdateRef.current(time);
            }, 500);
          },
        },
      });
    }).catch((loadError) => {
      if (!cancelled) timeUpdateRef.current(0, loadError.message);
    });

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      player?.destroy?.();
    };
  }, [videoId]);

  return <div ref={playerHostRef} className="presentation-youtube" aria-label="Webinar presentation video" />;
}

export default function PublicPresentation() {
  const videoRef = useRef(null);
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem("marthington-presentation-theme")
        || (window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    } catch {
      return "light";
    }
  });
  const [currentTime, setCurrentTime] = useState(0);
  const [offerOverride, setOfferOverride] = useState(null);
  const [name, setName] = useState("");
  const [question, setQuestion] = useState("");
  const [questionNotice, setQuestionNotice] = useState("");
  const [videoError, setVideoError] = useState("");
  const youtubeId = getYouTubeVideoId(CONFIG.videoUrl);
  const offerVisible = offerOverride ?? currentTime >= CONFIG.revealAtSeconds;

  useEffect(() => {
    document.documentElement.dataset.presentationTheme = theme;
    try {
      localStorage.setItem("marthington-presentation-theme", theme);
    } catch {
      // Theme selection still works when browser storage is unavailable.
    }
    return () => {
      delete document.documentElement.dataset.presentationTheme;
    };
  }, [theme]);

  const handleTimeUpdate = (time, error = "") => {
    setCurrentTime(time);
    if (error) setVideoError(error);
  };

  const submitQuestion = (event) => {
    event.preventDefault();
    const trimmedName = name.trim();
    const trimmedQuestion = question.trim();
    if (!trimmedName || !trimmedQuestion) return;
    const draft = `Hello Washington, my name is ${trimmedName}. I have a question about the Marthington BMS briefing:\n\n${trimmedQuestion}`;
    window.open(whatsappUrl(draft), "_blank", "noopener,noreferrer");
    setQuestionNotice("Your message is ready in WhatsApp. Review it there and press Send.");
  };

  const contactForOffer = (offerName) => {
    const message = `Hello, I am interested in the ${offerName} from the Marthington BMS executive briefing. Please share the next steps.`;
    window.open(whatsappUrl(message), "_blank", "noopener,noreferrer");
  };

  return (
    <main className={`presentation-shell presentation-${theme}`}>
      <header className="presentation-header">
        <a className="presentation-brand" href="/" aria-label="Marthington BMS briefing home">
          <img src="/logo-full.png" alt="Marthington" />
          <span className="presentation-brand-divider" />
          <span>BMS</span>
        </a>
        <div className="presentation-header-actions">
          <span className="presentation-badge"><span />ON-DEMAND EXECUTIVE BRIEFING</span>
          <a className="studio-link" href="/studio">Recording studio <FiArrowUpRight aria-hidden="true" /></a>
          <button
            type="button"
            className="theme-toggle"
            aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
            onClick={() => setTheme((current) => current === "light" ? "dark" : "light")}
          >
            {theme === "light" ? <FiMoon aria-hidden="true" /> : <FiSun aria-hidden="true" />}
          </button>
        </div>
      </header>

      <div className="presentation-content">
        <section className="presentation-intro" aria-labelledby="briefing-title">
          <div className="presentation-eyebrow"><span>MARTHINGTON BMS</span><i />THE EXECUTIVE BRIEFING</div>
          <h1 id="briefing-title">A clearer view of <span>what your business can become.</span></h1>
          <p>See how Marthington BMS brings your day-to-day operations together, and explore ways to build with us.</p>
        </section>

        <section className="presentation-player-section" aria-label="Briefing presentation">
          <div className="player-caption">
            <div><span className="player-live-dot" />PRESENTATION</div>
            <span>ON DEMAND <i /> {String(Math.floor(currentTime / 60)).padStart(2, "0")}:{String(Math.floor(currentTime % 60)).padStart(2, "0")}</span>
          </div>
          <div className="presentation-player">
            {youtubeId ? (
              <YouTubeStage videoId={youtubeId} onTimeUpdate={handleTimeUpdate} />
            ) : CONFIG.videoUrl ? (
              <video
                ref={videoRef}
                src={CONFIG.videoUrl}
                controls
                playsInline
                preload="metadata"
                onTimeUpdate={(event) => handleTimeUpdate(event.currentTarget.currentTime)}
                onError={() => setVideoError("This video could not be played. Check the configured MP4 URL.")}
                aria-label="Marthington BMS executive briefing video"
              />
            ) : (
              <div className="presentation-player-empty">
                <span className="player-play-mark"><span /></span>
                <strong>Your briefing, on your time.</strong>
                <p>The presentation video will appear here.</p>
              </div>
            )}
          </div>
          {videoError && <p className="presentation-video-error" role="status">{videoError}</p>}
          <div className="player-footnote">
            <span>Marthington BMS <i /> A practical look at running your business with clarity.</span>
            <button
              type="button"
              className="offer-reveal-toggle"
              aria-expanded={offerVisible}
              onClick={() => setOfferOverride((current) => !(current ?? currentTime >= CONFIG.revealAtSeconds))}
            >
              {offerVisible ? "Hide offer details" : "View offer details"}
              <FiChevronDown className={offerVisible ? "chevron-open" : ""} aria-hidden="true" />
            </button>
          </div>
        </section>

        <section className={`offer-section${offerVisible ? " offer-section-visible" : ""}`} aria-hidden={!offerVisible}>
          <div className="section-heading">
            <div className="presentation-eyebrow"><span>YOUR NEXT STEP</span><i />BUILT FOR GROWTH</div>
            <h2>Choose how you’d like to build with us.</h2>
            <p>Two practical ways to get started with Marthington.</p>
          </div>
          <div className="offer-grid">
            <article className="offer-card">
              <div className="offer-card-topline"><span className="offer-index">01 / COMMUNITY</span><span className="offer-once">ONE-TIME</span></div>
              <h3>BMS Certified Partner Community</h3>
              <p className="offer-card-intro">The tools and support to confidently introduce Marthington BMS to businesses in your network.</p>
              <div className="offer-price">{formatNgn(CONFIG.partnerPriceNgn)}<span>one-time</span></div>
              <div className="offer-includes-label">YOUR PARTNER TOOLKIT</div>
              <ul className="offer-features">
                <li><FiCheck />Private WhatsApp onboarding group</li>
                <li><FiCheck />Ready-to-share marketing flyers</li>
                <li><FiCheck />Pitch scripts and product demo videos</li>
                <li><FiCheck />20% recurring and direct commission</li>
              </ul>
              <div className="commission-note">
                <span>Earn on every referral</span>
                <div><span>{formatNgn(CONFIG.yearlyCommissionNgn)}<small>per yearly plan</small></span><i /><span>{formatNgn(CONFIG.monthlyCommissionNgn)}<small>per monthly plan</small></span></div>
              </div>
              <button type="button" className="offer-button offer-button-secondary" onClick={() => contactForOffer("BMS Certified Partner Community")}>
                Join the partner community <FiArrowUpRight aria-hidden="true" />
              </button>
            </article>

            <article className="offer-card offer-card-featured">
              <div className="offer-card-topline"><span className="offer-index">02 / MENTORSHIP</span><span className="offer-featured-label">FEATURED</span></div>
              <h3>1-on-1 SaaS Builder Mentorship</h3>
              <p className="offer-card-intro">Work directly with a builder to turn your product idea into a deployed, full-stack SaaS platform.</p>
              <div className="offer-price">{formatNgn(CONFIG.mentorshipPriceNgn)}<span>mentorship</span></div>
              <div className="offer-includes-label">PERSONAL BUILD GUIDANCE</div>
              <ul className="offer-features">
                <li><FiCheck />Personal 1-on-1 tutoring</li>
                <li><FiCheck />Full-stack architecture guidance</li>
                <li><FiCheck />Build a platform like Marthington BMS</li>
                <li><FiCheck />Support through deployment</li>
              </ul>
              <div className="mentorship-note"><span className="mentorship-spark">✳</span><span>Practical guidance, shaped around your product and your pace.</span></div>
              <button type="button" className="offer-button offer-button-primary" onClick={() => contactForOffer("1-on-1 SaaS Builder Mentorship")}>
                Explore mentorship <FiArrowUpRight aria-hidden="true" />
              </button>
            </article>
          </div>
          <p className="offer-disclaimer">Interested? Start a conversation on WhatsApp. No payment is taken on this page.</p>
        </section>

        <section className="question-section">
          <div className="question-copy">
            <div className="presentation-eyebrow"><span>REAL QUESTIONS. DIRECT ANSWERS.</span></div>
            <h2>Ask Washington a Question</h2>
            <p>Send your question directly. It opens a WhatsApp draft so you can review it and choose whether to send.</p>
            <div className="question-response-note"><span className="question-avatar">W</span><span><strong>Washington</strong><small>Marthington BMS team</small></span></div>
          </div>
          <form className="question-form" onSubmit={submitQuestion}>
            <label htmlFor="question-name">Your name</label>
            <input id="question-name" name="name" autoComplete="name" maxLength={80} required value={name} onChange={(event) => setName(event.target.value)} placeholder="How should we address you?" />
            <label htmlFor="question-text">Your question</label>
            <textarea id="question-text" name="question" maxLength={1000} rows={4} required value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="What would you like to know about Marthington BMS?" />
            <button type="submit" className="question-submit">Continue to WhatsApp <FiArrowUpRight aria-hidden="true" /></button>
            {questionNotice && <p className="question-notice" role="status">{questionNotice}</p>}
            <small>Your question is not posted publicly or saved on this website.</small>
          </form>
        </section>
      </div>
      <footer className="presentation-footer"><span>© {new Date().getFullYear()} Marthington BMS</span><span>BUILT FOR THE WAY YOU WORK.</span><a href="/studio">Open recording studio <FiArrowUpRight aria-hidden="true" /></a></footer>
    </main>
  );
}
