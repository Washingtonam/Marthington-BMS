import React from "react";
import { FiArrowLeft } from "react-icons/fi";
import WebinarStudio from "../components/WebinarStudio.jsx";
import "../styles/presentation.css";

export default function PresentationStudio() {
  return (
    <main className="presentation-studio-page">
      <header className="presentation-studio-header">
        <a href="/" className="presentation-studio-brand" aria-label="Return to Marthington BMS briefing">
          <img src="/logo-full.png" alt="Marthington" />
          <span>RECORDING STUDIO</span>
        </a>
        <a href="/" className="presentation-studio-back"><FiArrowLeft aria-hidden="true" />Back to briefing</a>
      </header>
      <WebinarStudio standalone onClose={() => window.location.assign("/")} />
    </main>
  );
}
