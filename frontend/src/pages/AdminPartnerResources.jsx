import React from "react";
import { useEffect, useMemo, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import {
  archivePartnerAdminResource,
  createPartnerAdminResource,
  getPartnerAdminResources,
  updatePartnerAdminResource
} from "../api/partnerCenter.js";

const publicUrl = String(import.meta.env.VITE_PUBLIC_APP_URL || window.location.origin).replace(/\/+$/, "");

const blankResource = () => ({
  kind: "resource",
  title: "",
  summary: "",
  category: "",
  content: "",
  youtubeUrl: "",
  thumbnailUrl: "",
  status: "draft",
  sortOrder: 0,
  flyer: {
    headline: "",
    body: "",
    callToAction: "Get started",
    backgroundColor: "#0f172a",
    accentColor: "#10b981",
    backgroundImageUrl: ""
  }
});

const videoIdFromUrl = (value) => {
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase().replace(/^www\./, "");
    let id = "";
    if (hostname === "youtu.be") id = url.pathname.split("/").filter(Boolean)[0] || "";
    else if (["youtube.com", "m.youtube.com", "youtube-nocookie.com"].includes(hostname)) {
      if (url.pathname === "/watch") id = url.searchParams.get("v") || "";
      else id = url.pathname.match(/^\/(?:embed|shorts|live)\/([a-zA-Z0-9_-]{11})\/?$/)?.[1] || "";
    }
    return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : "";
  } catch {
    return "";
  }
};

const AdminPartnerResources = () => {
  const [resources, setResources] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [form, setForm] = useState(blankResource);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [notice, setNotice] = useState("");

  const load = async () => {
    setLoading(true);
    setError("");
    setLoadError("");
    try {
      const response = await getPartnerAdminResources();
      setResources(response.resources || []);
    } catch (loadError) {
      setError(loadError.message || "Unable to load partner resources.");
      setLoadError(loadError.message || "Unable to load partner resources.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const previewVideoId = useMemo(() => videoIdFromUrl(form.youtubeUrl), [form.youtubeUrl]);

  const edit = (resource) => {
    setSelectedId(resource._id);
    setForm({
      ...blankResource(),
      ...resource,
      flyer: { ...blankResource().flyer, ...(resource.flyer || {}) }
    });
    setError("");
    setNotice("");
  };

  const startNew = () => {
    setSelectedId("");
    setForm(blankResource());
    setError("");
    setNotice("");
  };

  const updateForm = (field, value) => setForm((current) => ({ ...current, [field]: value }));
  const updateFlyer = (field, value) => setForm((current) => ({ ...current, flyer: { ...current.flyer, [field]: value } }));

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      if (selectedId) await updatePartnerAdminResource(selectedId, form);
      else await createPartnerAdminResource(form);
      setNotice("Partner resource saved.");
      await load();
    } catch (saveError) {
      setError(saveError.message || "Unable to save this resource.");
    } finally {
      setSaving(false);
    }
  };

  const archive = async (resource) => {
    if (!window.confirm(`Archive “${resource.title}”? It will no longer be shown to partners.`)) return;
    try {
      setError("");
      await archivePartnerAdminResource(resource._id);
      if (selectedId === resource._id) startNew();
      setNotice("Resource archived.");
      await load();
    } catch (archiveError) {
      setError(archiveError.message || "Unable to archive resource.");
    }
  };

  const previewFlyerUrl = `${publicUrl}/#/register?ref=PREVIEWCODE`;

  return (
    <section className="mx-auto max-w-7xl space-y-6">
      <header className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <p className="text-xs font-bold uppercase tracking-[0.3em] text-emerald-700">Super Admin</p>
        <h1 className="mt-2 text-3xl font-bold text-slate-900">Partner resources</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">Manage approved training videos, product/outreach guides, and personalized flyer templates. Draft and archived resources are hidden from partners.</p>
      </header>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</p>}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(320px,0.7fr)]">
        <form onSubmit={save} className="space-y-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div><h2 className="text-xl font-semibold text-slate-900">{selectedId ? "Edit resource" : "Create resource"}</h2><p className="mt-1 text-sm text-slate-500">Publishing makes it visible to approved partners.</p></div>
            <button type="button" onClick={startNew} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700">New</button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-medium text-slate-700">Resource type
              <select value={form.kind} onChange={(event) => updateForm("kind", event.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-3">
                <option value="resource">Product / outreach guide</option><option value="training_video">Training video</option><option value="flyer_template">Flyer template</option>
              </select>
            </label>
            <label className="text-sm font-medium text-slate-700">Publication state
              <select value={form.status} onChange={(event) => updateForm("status", event.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-3">
                <option value="draft">Draft</option><option value="published">Published</option><option value="archived">Archived</option>
              </select>
            </label>
            <label className="text-sm font-medium text-slate-700">Title
              <input required maxLength={160} value={form.title} onChange={(event) => updateForm("title", event.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3" />
            </label>
            <label className="text-sm font-medium text-slate-700">Category
              <input maxLength={80} value={form.category} onChange={(event) => updateForm("category", event.target.value)} placeholder="Product, onboarding, outreach..." className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3" />
            </label>
            <label className="text-sm font-medium text-slate-700 sm:col-span-2">Summary
              <textarea maxLength={1000} rows={2} value={form.summary} onChange={(event) => updateForm("summary", event.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3" />
            </label>
            <label className="text-sm font-medium text-slate-700">Display order
              <input type="number" min="0" max="100000" step="1" value={form.sortOrder} onChange={(event) => updateForm("sortOrder", Number(event.target.value))} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3" />
            </label>
          </div>

          {form.kind === "resource" && <label className="block text-sm font-medium text-slate-700">Approved content (product facts, pricing, FAQs, or outreach script)
            <textarea required maxLength={12000} rows={10} value={form.content} onChange={(event) => updateForm("content", event.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3" />
          </label>}

          {form.kind === "training_video" && <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-medium text-slate-700 sm:col-span-2">YouTube URL
              <input required type="url" value={form.youtubeUrl} onChange={(event) => updateForm("youtubeUrl", event.target.value)} placeholder="https://youtu.be/..." className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3" />
            </label>
            <label className="text-sm font-medium text-slate-700 sm:col-span-2">Thumbnail URL (optional HTTPS)
              <input type="url" value={form.thumbnailUrl} onChange={(event) => updateForm("thumbnailUrl", event.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3" />
            </label>
          </div>}

          {form.kind === "flyer_template" && <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-medium text-slate-700 sm:col-span-2">Flyer headline
              <input required maxLength={160} value={form.flyer.headline} onChange={(event) => updateFlyer("headline", event.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3" />
            </label>
            <label className="text-sm font-medium text-slate-700 sm:col-span-2">Flyer copy
              <textarea maxLength={1000} rows={3} value={form.flyer.body} onChange={(event) => updateFlyer("body", event.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3" />
            </label>
            <label className="text-sm font-medium text-slate-700">Call to action
              <input required maxLength={80} value={form.flyer.callToAction} onChange={(event) => updateFlyer("callToAction", event.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3" />
            </label>
            <label className="text-sm font-medium text-slate-700">Background image (HTTPS, optional)
              <input type="url" value={form.flyer.backgroundImageUrl} onChange={(event) => updateFlyer("backgroundImageUrl", event.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3" />
            </label>
            <label className="text-sm font-medium text-slate-700">Background color
              <input type="color" value={form.flyer.backgroundColor} onChange={(event) => updateFlyer("backgroundColor", event.target.value)} className="mt-2 block h-11 w-full rounded-xl border border-slate-300 p-1" />
            </label>
            <label className="text-sm font-medium text-slate-700">Accent color
              <input type="color" value={form.flyer.accentColor} onChange={(event) => updateFlyer("accentColor", event.target.value)} className="mt-2 block h-11 w-full rounded-xl border border-slate-300 p-1" />
            </label>
          </div>}

          <div className="flex flex-wrap gap-3">
            <button disabled={saving} className="rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Saving..." : selectedId ? "Save changes" : "Create resource"}</button>
            {selectedId && <button type="button" onClick={() => archive(resources.find((resource) => resource._id === selectedId))} className="rounded-xl border border-rose-200 px-5 py-3 text-sm font-semibold text-rose-700">Archive</button>}
          </div>
        </form>

        <aside className="space-y-5">
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="font-semibold text-slate-900">Partner preview</h2>
            <p className="mt-1 text-xs text-slate-500">Flyers show sample personalization here. Partners see their own name, code, referral URL, and QR destination.</p>
            {form.kind === "training_video" ? (
              previewVideoId ? <iframe title="Training video preview" src={`https://www.youtube-nocookie.com/embed/${previewVideoId}?rel=0`} className="mt-4 aspect-video w-full rounded-xl bg-slate-950" loading="lazy" allow="encrypted-media; picture-in-picture" allowFullScreen /> : <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-500">Enter a supported YouTube URL to preview its embedded video.</p>
            ) : form.kind === "flyer_template" ? (
              <div className="relative mt-4 flex aspect-[4/5] max-h-[560px] flex-col justify-between overflow-hidden rounded-2xl p-6 text-white" style={{ backgroundColor: form.flyer.backgroundColor }}>
                {form.flyer.backgroundImageUrl && <img alt="" src={form.flyer.backgroundImageUrl} className="absolute inset-0 h-full w-full object-cover" />}
                <div className="absolute inset-0" style={{ background: `linear-gradient(155deg, ${form.flyer.backgroundColor}a8, ${form.flyer.backgroundColor}ee)` }} />
                <div className="relative"><p className="text-xs font-bold uppercase tracking-widest" style={{ color: form.flyer.accentColor }}>Marthington BMS</p><h3 className="mt-5 text-2xl font-bold">{form.flyer.headline || "Approved flyer headline"}</h3><p className="mt-3 whitespace-pre-wrap text-sm text-white/85">{form.flyer.body || "Your approved campaign message will appear here."}</p></div>
                <div className="relative flex items-end justify-between gap-2"><div><p className="font-semibold">Sample Partner</p><p className="text-xs">PREVIEWCODE</p><p className="mt-3 rounded px-2 py-1 text-xs font-bold text-slate-950" style={{ backgroundColor: form.flyer.accentColor }}>{form.flyer.callToAction}</p></div><div className="rounded-lg bg-white p-2"><QRCodeSVG aria-label={`Sample QR code for ${previewFlyerUrl}`} value={previewFlyerUrl} size={88} /><p className="mt-1 max-w-24 break-all text-[8px] text-slate-700">{previewFlyerUrl}</p></div></div>
              </div>
            ) : <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <h3 className="font-semibold text-slate-900">{form.title || "Resource title"}</h3>
              {form.category && <p className="mt-1 text-xs text-emerald-700">{form.category}</p>}
              {form.summary && <p className="mt-3 text-sm text-slate-600">{form.summary}</p>}
              <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-slate-700">{form.content || "Approved content preview will appear here."}</p>
            </div>}
            <p className="mt-4 text-xs text-slate-500">Resources are marked with publication/update dates in the partner portal.</p>
          </div>

          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between"><h2 className="font-semibold text-slate-900">Existing resources</h2><button type="button" onClick={load} className="text-sm font-semibold text-emerald-700">Refresh</button></div>
            {loading ? <p className="mt-4 text-sm text-slate-500">Loading resources...</p> : loadError ? null : resources.length === 0 ? <p className="mt-4 text-sm text-slate-500">No resources created.</p> : <div className="mt-4 max-h-[520px] space-y-2 overflow-y-auto">
              {resources.map((resource) => <button key={resource._id} type="button" onClick={() => edit(resource)} className={`w-full rounded-xl border p-3 text-left ${selectedId === resource._id ? "border-emerald-500 bg-emerald-50" : "border-slate-200 hover:bg-slate-50"}`}>
                <span className="flex items-center justify-between gap-2"><span className="truncate font-semibold text-slate-900">{resource.title}</span><span className="shrink-0 rounded-full bg-slate-100 px-2 py-1 text-[10px] capitalize text-slate-600">{resource.status}</span></span>
                <span className="mt-1 block text-xs capitalize text-slate-500">{resource.kind.replaceAll("_", " ")} · {resource.category || "Uncategorized"}</span>
              </button>)}
            </div>}
          </div>
        </aside>
      </div>
    </section>
  );
};

export default AdminPartnerResources;
