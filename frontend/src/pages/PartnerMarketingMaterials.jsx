import React from "react";
import { useEffect, useRef, useState } from "react";
import html2canvas from "html2canvas";
import { QRCodeSVG } from "qrcode.react";
import { useAuth } from "../context/AuthContext.jsx";
import { getPartnerApplicationStatus } from "../api/affiliates.js";
import { getPartnerResources } from "../api/partnerCenter.js";

const publicUrl = String(import.meta.env.VITE_PUBLIC_APP_URL || window.location.origin).replace(/\/+$/, "");

const PartnerMarketingMaterials = () => {
  const { user } = useAuth();
  const [templates, setTemplates] = useState([]);
  const [partnerCode, setPartnerCode] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState("");
  const nodeRefs = useRef({});

  useEffect(() => {
    setLoadError("");
    Promise.all([getPartnerResources("flyer_template"), getPartnerApplicationStatus()])
      .then(([resourceData, statusData]) => {
        setTemplates(resourceData.resources || []);
        setPartnerCode(statusData.affiliateCode || "");
      })
      .catch((requestError) => {
        const message = requestError.message || "Unable to load marketing materials.";
        setError(message);
        setLoadError(message);
      })
      .finally(() => setLoading(false));
  }, []);

  const referralUrl = `${publicUrl}/#/register?ref=${encodeURIComponent(partnerCode)}`;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(referralUrl);
      setNotice("Your referral URL has been copied.");
      setError("");
    } catch (copyError) {
      setError(copyError.message || "Copy failed. Select and copy the referral URL shown below.");
    }
  };

  const downloadFlyer = async (template) => {
    const node = nodeRefs.current[template._id];
    if (!node) {
      setError("Flyer preview is not ready yet.");
      return;
    }
    try {
      setBusyId(template._id);
      setError("");
      setNotice("");
      const canvas = await html2canvas(node, { scale: 2, useCORS: true, backgroundColor: template.flyer.backgroundColor });
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("The browser could not create the flyer image.");
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `${template.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${partnerCode.toLowerCase()}.png`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
      setNotice("Personalized flyer downloaded.");
    } catch (downloadError) {
      setError(downloadError.message || "Unable to generate this flyer. Try again or contact support.");
    } finally {
      setBusyId("");
    }
  };

  const share = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: "Marthington BMS", text: `Join Marthington BMS with partner ${user?.name || ""}:`, url: referralUrl });
      } else {
        await copyLink();
      }
    } catch (shareError) {
      if (shareError.name !== "AbortError") setError(shareError.message || "Unable to share the referral link.");
    }
  };

  return (
    <section className="space-y-7">
      <header>
        <p className="text-xs font-bold uppercase tracking-[0.3em] text-emerald-300">Approved partner assets</p>
        <h1 className="mt-2 text-3xl font-semibold text-white">Marketing Materials</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">Choose an approved flyer. The downloaded PNG is personalized with your name and partner code, and its QR code resolves to the same referral URL shown below.</p>
      </header>

      <section className="rounded-2xl border border-emerald-400/20 bg-emerald-500/10 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="font-semibold text-white">Your referral URL</h2><p className="mt-1 break-all font-mono text-sm text-emerald-100">{referralUrl}</p></div>
          <div className="flex gap-2"><button type="button" onClick={copyLink} className="rounded-xl border border-white/15 px-4 py-2 text-sm font-semibold text-white">Copy URL</button><button type="button" onClick={share} className="rounded-xl bg-emerald-400 px-4 py-2 text-sm font-semibold text-slate-950">Share</button></div>
        </div>
      </section>

      {error && <p role="alert" className="rounded-xl border border-rose-400/20 bg-rose-500/10 p-4 text-sm text-rose-200">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-400/20 bg-emerald-500/10 p-4 text-sm text-emerald-200">{notice}</p>}
      {loading ? <p role="status" className="rounded-2xl border border-white/10 bg-slate-900 p-6 text-sm text-slate-400">Loading approved flyers...</p> : loadError ? null : templates.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-slate-900 p-8 text-sm text-slate-400">No approved flyers are currently available.</div>
      ) : (
        <div className="grid gap-6 xl:grid-cols-2">
          {templates.map((template) => {
            const flyer = template.flyer || {};
            return <article key={template._id} className="space-y-4 rounded-3xl border border-white/10 bg-slate-900 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><h2 className="font-semibold text-white">{template.title}</h2><p className="mt-1 text-sm text-slate-400">{template.summary}</p></div>
                <span className="rounded-full bg-emerald-500/10 px-3 py-1 text-xs text-emerald-200">{template.category || "Official template"}</span>
              </div>
              <div
                ref={(node) => { nodeRefs.current[template._id] = node; }}
                className="relative mx-auto flex aspect-[4/5] w-full max-w-[420px] flex-col justify-between overflow-hidden rounded-2xl p-7 text-white shadow-xl"
                style={{ backgroundColor: flyer.backgroundColor }}
              >
                {flyer.backgroundImageUrl && <img src={flyer.backgroundImageUrl} alt="" crossOrigin="anonymous" className="absolute inset-0 h-full w-full object-cover" />}
                <div className="absolute inset-0" style={{ background: `linear-gradient(155deg, ${flyer.backgroundColor}a8, ${flyer.backgroundColor}ee)` }} />
                <div className="relative">
                  <p className="text-xs font-bold uppercase tracking-[0.25em]" style={{ color: flyer.accentColor }}>Marthington BMS</p>
                  <h3 className="mt-5 text-3xl font-extrabold leading-tight">{flyer.headline}</h3>
                  <p className="mt-4 whitespace-pre-wrap text-sm leading-6 text-white/85">{flyer.body}</p>
                </div>
                <div className="relative flex items-end justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-xs text-white/65">Your partner</p>
                    <p className="mt-1 truncate text-lg font-bold">{user?.name || "Partner"}</p>
                    <p className="mt-1 text-xs font-mono text-white/70">{partnerCode}</p>
                    <p className="mt-3 rounded-lg px-3 py-2 text-center text-xs font-bold text-slate-950" style={{ backgroundColor: flyer.accentColor }}>{flyer.callToAction}</p>
                  </div>
                  <div className="shrink-0 rounded-xl bg-white p-2 text-center">
                    <QRCodeSVG aria-label={`QR code for ${referralUrl}`} value={referralUrl} size={104} level="M" includeMargin />
                    <span className="mt-1 block max-w-28 break-all text-[8px] leading-3 text-slate-700">{referralUrl}</span>
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-500">Approved {new Date(template.publishedAt || template.updatedAt).toLocaleDateString()}</p>
                <button type="button" disabled={busyId === template._id || !partnerCode} onClick={() => downloadFlyer(template)} className="rounded-xl bg-emerald-400 px-4 py-2.5 text-sm font-semibold text-slate-950 disabled:cursor-not-allowed disabled:opacity-50">
                  {busyId === template._id ? "Generating..." : "Download personalized PNG"}
                </button>
              </div>
            </article>;
          })}
        </div>
      )}
    </section>
  );
};

export default PartnerMarketingMaterials;
