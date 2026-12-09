import React, { useState } from "react";
import { FiArrowLeft } from "react-icons/fi";
import WebinarStudio from "../components/WebinarStudio.jsx";
import "../styles/presentation.css";

export default function PresentationStudio() {
  const [studioNotice, setStudioNotice] = useState("");

  return (
    <main className="presentation-studio-page">
      <header className="presentation-studio-header">
        <a href="/" className="presentation-studio-brand" aria-label="Return to Marthington BMS briefing">
          <img src="/logo-full.png" alt="Marthington" />
          <span>RECORDING STUDIO</span>
        </a>
        <a href="/" className="presentation-studio-back"><FiArrowLeft aria-hidden="true" />Back to briefing</a>
      </header>
      {studioNotice && <p role="status" className="presentation-studio-notice">{studioNotice}</p>}
      <WebinarStudio
        standalone
        onClose={() => window.location.assign("/")}
        onVideoReady={(uploaded) => {
          if (window.opener && !window.opener.closed) {
            window.opener.postMessage({
              type: "marthington:studio-video-ready",
              uploaded,
            }, window.location.origin);
            setStudioNotice("Recording uploaded and attached to the webinar editor in the other tab.");
          } else {
            setStudioNotice("Recording uploaded. Download a local copy if you need to attach it to a webinar later.");
          }
        }}
      />
    </main>
  );
}
