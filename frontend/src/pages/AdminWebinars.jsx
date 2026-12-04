import React, { useEffect, useMemo, useState } from "react";
import { FiCopy, FiEdit2, FiExternalLink, FiPlus, FiTrash2, FiUsers, FiVideo, FiX } from "react-icons/fi";
import WebinarStudio from "../components/WebinarStudio.jsx";
import {
  createWebinar,
  deleteWebinar,
  listWebinarAttendees,
  listWebinars,
  updateWebinar,
  uploadWebinarVideo,
} from "../api/webinars.js";

const blankWebinar = () => ({
  title: "",
  slug: "",
  presenterName: "Mr. Marso",
  presenterRole: "Founder, Marthington",
  sessionLabel: "Scheduled Briefing",
  startMode: "just_in_time",
  jitDelaySeconds: 60,
  videoUrl: "",
  videoDurationSec: null,
  pinnedPrompts: [],
  offer: {
    enabled: true,
    revealAtSec: 0,
    headline: "",
    description: "",
    buttonText: "Get Instant Access",
    actionType: "external_link",
    amountNgn: "",
    destinationUrl: "",
  },
  isActive: true,
});

const toClock = (seconds = 0) => {
  const value = Math.max(0, Number(seconds) || 0);
  return `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;
};

const fromClock = (value) => {
  const [minutes = "0", seconds = "0"] = String(value).split(":");
  if (!/^\d+$/.test(minutes) || !/^\d{1,2}$/.test(seconds) || Number(seconds) > 59) return null;
  return Number(minutes) * 60 + Number(seconds);
};

const slugify = (value) => String(value || "")
  .normalize("NFKD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLowerCase()
  .trim()
  .replace(/[^a-z0-9]+/g, "-")
  .replace(/^-+|-+$/g, "");

const formatError = (error) => error?.message || "Something went wrong. Please try again.";

export default function AdminWebinars() {
  const [webinars, setWebinars] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editorOpen, setEditorOpen] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const [editingId, setEditingId] = useState("");
  const [form, setForm] = useState(blankWebinar);
  const [slugEdited, setSlugEdited] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [saving, setSaving] = useState(false);
  const [attendeeWebinar, setAttendeeWebinar] = useState(null);
  const [attendees, setAttendees] = useState([]);
  const [attendeeLoading, setAttendeeLoading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const reload = async () => {
    setLoading(true);
    try {
      const response = await listWebinars();
      setWebinars(response.webinars || []);
      setError("");
    } catch (loadError) {
      setError(formatError(loadError));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    reload();
  }, []);

  const shareUrl = useMemo(() => (slug) =>
    `${window.location.origin}/#/live/${encodeURIComponent(slug)}`, []);

  const updateForm = (key, value) => {
    setForm((current) => ({
      ...current,
      [key]: value,
      ...(key === "title" && !slugEdited ? { slug: slugify(value) } : {}),
    }));
  };

  const updateOffer = (key, value) =>
    setForm((current) => ({ ...current, offer: { ...current.offer, [key]: value } }));

  const openCreate = () => {
    setEditingId("");
    setForm(blankWebinar());
    setSlugEdited(false);
    setError("");
    setEditorOpen(true);
  };

  const openEdit = (webinar) => {
    setEditingId(webinar._id);
    setForm({
      ...blankWebinar(),
      ...webinar,
      offer: { ...blankWebinar().offer, ...webinar.offer },
      pinnedPrompts: (webinar.pinnedPrompts || []).map((prompt) => ({ ...prompt })),
    });
    setSlugEdited(true);
    setError("");
    setEditorOpen(true);
  };

  const handleUpload = async (file) => {
    if (!file) return;
    const extension = file.name.split(".").pop()?.toLowerCase();
    if (!["mp4", "webm"].includes(extension)) {
      setError("Choose an .mp4 or .webm video file.");
      return;
    }
    setUploading(true);
    setUploadProgress(0);
    setError("");
    try {
      const uploaded = await uploadWebinarVideo(file, setUploadProgress);
      setForm((current) => ({
        ...current,
        videoUrl: uploaded.videoUrl,
        videoDurationSec: uploaded.duration,
      }));
      setNotice("Video uploaded successfully.");
    } catch (uploadError) {
      setError(formatError(uploadError));
    } finally {
      setUploading(false);
    }
  };

  const addPrompt = () => setForm((current) => ({
    ...current,
    pinnedPrompts: [...current.pinnedPrompts, { timestampSec: 0, label: "Host Note", message: "" }],
  }));

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    const payload = {
      ...form,
      slug: slugify(form.slug || form.title),
      offer: {
        ...form.offer,
        revealAtSec: Number(form.offer.revealAtSec),
        ...(form.offer.actionType === "paystack" ? { amountNgn: Number(form.offer.amountNgn) } : {}),
      },
      jitDelaySeconds: Number(form.jitDelaySeconds),
      pinnedPrompts: form.pinnedPrompts.map((prompt) => ({
        ...prompt,
        timestampSec: Number(prompt.timestampSec),
      })),
    };
    try {
      const result = editingId
        ? await updateWebinar(editingId, payload)
        : await createWebinar(payload);
      setWebinars((current) => editingId
        ? current.map((item) => item._id === editingId ? { ...item, ...result.webinar } : item)
        : [result.webinar, ...current]);
      setEditorOpen(false);
      setNotice(editingId ? "Webinar updated." : "Webinar created.");
      await reload();
    } catch (saveError) {
      setError(formatError(saveError));
    } finally {
      setSaving(false);
    }
  };

  const openAttendees = (webinar) => setAttendeeWebinar(webinar);

  useEffect(() => {
    if (!attendeeWebinar) return undefined;
    let active = true;
    const refreshAttendees = async () => {
      try {
        const response = await listWebinarAttendees(attendeeWebinar._id);
        if (active) {
          setAttendees(response.attendees || []);
          setError("");
        }
      } catch (loadError) {
        if (active) setError(formatError(loadError));
      } finally {
        if (active) setAttendeeLoading(false);
      }
    };
    setAttendees([]);
    setAttendeeLoading(true);
    refreshAttendees();
    const timer = window.setInterval(refreshAttendees, 15000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [attendeeWebinar]);

  const confirmDelete = async () => {
    try {
      await deleteWebinar(deleteTarget._id);
      setWebinars((current) => current.filter((item) => item._id !== deleteTarget._id));
      setNotice("Webinar deleted.");
      setDeleteTarget(null);
    } catch (deleteError) {
      setError(formatError(deleteError));
      setDeleteTarget(null);
    }
  };

  const copyShareUrl = async (slug) => {
    try {
      await navigator.clipboard.writeText(shareUrl(slug));
      setNotice("Share link copied.");
    } catch {
      setNotice(shareUrl(slug));
    }
  };

  return (
    <section className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-emerald-700">Automated funnel</p>
          <h1 className="mt-1 text-3xl font-bold text-slate-950">Webinars</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
            Publish guided webinar replays with timed host notes, real attendee questions, and payment-gated offers.
          </p>
        </div>
        <button type="button" onClick={openCreate} className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-emerald-800">
          <FiPlus /> Create webinar
        </button>
      </header>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</p>}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading ? (
          <p className="p-8 text-sm text-slate-500">Loading webinars…</p>
        ) : webinars.length === 0 ? (
          <div className="p-10 text-center">
            <FiVideo className="mx-auto h-8 w-8 text-slate-400" />
            <h2 className="mt-3 text-lg font-bold text-slate-900">No webinars yet</h2>
            <p className="mt-1 text-sm text-slate-500">Create a webinar and share its public registration link.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-100 text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3">Webinar</th><th className="px-5 py-3">Attendees</th><th className="px-5 py-3">Paid</th><th className="px-5 py-3">Questions</th><th className="px-5 py-3">Status</th><th className="px-5 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {webinars.map((webinar) => (
                  <tr key={webinar._id}>
                    <td className="px-5 py-4">
                      <p className="font-bold text-slate-900">{webinar.title}</p>
                      <p className="mt-1 text-xs text-slate-500">{webinar.sessionLabel} · /live/{webinar.slug}</p>
                    </td>
                    <td className="px-5 py-4">{webinar.attendeeCount || 0}</td>
                    <td className="px-5 py-4">{webinar.paidConversions || 0}</td>
                    <td className="px-5 py-4">{webinar.submittedQuestions || 0}</td>
                    <td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${webinar.isActive ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{webinar.isActive ? "Published" : "Paused"}</span></td>
                    <td className="px-5 py-4">
                      <div className="flex flex-wrap gap-2">
                        <button type="button" onClick={() => copyShareUrl(webinar.slug)} title="Copy share link" aria-label={`Copy share link for ${webinar.title}`} className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"><FiCopy /></button>
                        <a href={shareUrl(webinar.slug)} target="_blank" rel="noreferrer" title="Open public room" aria-label={`Open ${webinar.title}`} className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"><FiExternalLink /></a>
                        <button type="button" onClick={() => openAttendees(webinar)} title="View attendees and questions" aria-label={`View attendees for ${webinar.title}`} className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"><FiUsers /></button>
                        <button type="button" onClick={() => openEdit(webinar)} title="Edit webinar" aria-label={`Edit ${webinar.title}`} className="rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"><FiEdit2 /></button>
                        <button type="button" onClick={() => setDeleteTarget(webinar)} title="Delete webinar" aria-label={`Delete ${webinar.title}`} className="rounded-lg border border-rose-200 p-2 text-rose-700 hover:bg-rose-50"><FiTrash2 /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editorOpen && (
        <div className="fixed inset-0 z-[70] flex items-start justify-center overflow-y-auto bg-slate-950/60 p-3 sm:p-6">
          <form onSubmit={save} className="my-4 w-full max-w-4xl rounded-2xl bg-white shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between rounded-t-2xl border-b border-slate-200 bg-white px-5 py-4">
              <div><h2 className="text-xl font-bold text-slate-950">{editingId ? "Edit webinar" : "Create webinar"}</h2><p className="mt-1 text-xs text-slate-500">Automated replay; attendees can see this session is a scheduled briefing or training.</p></div>
              <button type="button" onClick={() => setEditorOpen(false)} aria-label="Close webinar editor" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><FiX /></button>
            </div>
            <div className="grid gap-5 p-5 md:grid-cols-2">
              <label className="space-y-1 text-sm font-semibold text-slate-700">Title
                <input required maxLength={200} value={form.title} onChange={(event) => updateForm("title", event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal" />
              </label>
              <label className="space-y-1 text-sm font-semibold text-slate-700">URL slug
                <input required value={form.slug} onChange={(event) => { setSlugEdited(true); updateForm("slug", event.target.value); }} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal" />
              </label>
              <label className="space-y-1 text-sm font-semibold text-slate-700">Presenter name
                <input value={form.presenterName} onChange={(event) => updateForm("presenterName", event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal" />
              </label>
              <label className="space-y-1 text-sm font-semibold text-slate-700">Presenter role
                <input value={form.presenterRole} onChange={(event) => updateForm("presenterRole", event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal" />
              </label>
              <label className="space-y-1 text-sm font-semibold text-slate-700">Session label
                <input value={form.sessionLabel} onChange={(event) => updateForm("sessionLabel", event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal" />
              </label>
              <label className="space-y-1 text-sm font-semibold text-slate-700">Session starts
                <select value={form.startMode} onChange={(event) => updateForm("startMode", event.target.value)} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 font-normal">
                  <option value="just_in_time">Just in time</option><option value="immediate">Immediate</option>
                </select>
              </label>
              {form.startMode === "just_in_time" && <label className="space-y-1 text-sm font-semibold text-slate-700">Countdown seconds
                <input type="number" min="0" max="86400" value={form.jitDelaySeconds} onChange={(event) => updateForm("jitDelaySeconds", event.target.value)} className="w-full rounded-lg border border-slate-300 px-3 py-2.5 font-normal" />
              </label>}
              <div className="space-y-2 md:col-span-2">
                <label className="block text-sm font-semibold text-slate-700">Webinar video (.mp4 or .webm)</label>
                <input type="file" accept=".mp4,.webm,video/mp4,video/webm" disabled={uploading} onChange={(event) => handleUpload(event.target.files?.[0])} className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-emerald-50 file:px-3 file:py-2 file:font-semibold file:text-emerald-800" />
                <button type="button" onClick={() => setStudioOpen(true)} disabled={uploading} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"><FiVideo />Record in browser studio</button>
                <p className="text-xs text-slate-500">The studio records a replay for later playback; it does not broadcast live.</p>
                {uploading && <div><div className="mb-1 flex justify-between text-xs text-slate-600"><span>Uploading video…</span><span>{uploadProgress}%</span></div><progress className="h-2 w-full" value={uploadProgress} max="100" /></div>}
                {form.videoUrl && <p className="break-all text-xs text-emerald-800">Video attached{form.videoDurationSec ? ` · ${Math.floor(form.videoDurationSec / 60)}:${String(Math.floor(form.videoDurationSec % 60)).padStart(2, "0")}` : ""}</p>}
              </div>

              <div className="space-y-3 md:col-span-2">
                <div className="flex items-center justify-between"><div><h3 className="font-bold text-slate-900">Timed host notes & FAQs</h3><p className="text-xs text-slate-500">These appear as labeled host notes during playback, not as attendee chat.</p></div><button type="button" onClick={addPrompt} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-bold">Add note</button></div>
                {form.pinnedPrompts.map((prompt, index) => (
                  <div key={index} className="grid gap-2 rounded-xl border border-slate-200 p-3 md:grid-cols-[100px_150px_1fr_auto]">
                    <label className="text-xs font-semibold text-slate-600">Time (mm:ss)<input aria-label={`Host note ${index + 1} time`} value={toClock(prompt.timestampSec)} onChange={(event) => { const seconds = fromClock(event.target.value); if (seconds != null) setForm((current) => ({ ...current, pinnedPrompts: current.pinnedPrompts.map((item, row) => row === index ? { ...item, timestampSec: seconds } : item) })); }} className="mt-1 w-full rounded border border-slate-300 px-2 py-2 text-sm font-normal" /></label>
                    <label className="text-xs font-semibold text-slate-600">Label<select value={prompt.label} onChange={(event) => setForm((current) => ({ ...current, pinnedPrompts: current.pinnedPrompts.map((item, row) => row === index ? { ...item, label: event.target.value } : item) }))} className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-2 text-sm font-normal"><option>Host Note</option><option>FAQ</option></select></label>
                    <label className="text-xs font-semibold text-slate-600">Message<textarea value={prompt.message} onChange={(event) => setForm((current) => ({ ...current, pinnedPrompts: current.pinnedPrompts.map((item, row) => row === index ? { ...item, message: event.target.value } : item) }))} rows={2} className="mt-1 w-full rounded border border-slate-300 px-2 py-2 text-sm font-normal" /></label>
                    <button type="button" aria-label={`Remove host note ${index + 1}`} onClick={() => setForm((current) => ({ ...current, pinnedPrompts: current.pinnedPrompts.filter((_, row) => row !== index) }))} className="self-center rounded-lg p-2 text-rose-700 hover:bg-rose-50"><FiTrash2 /></button>
                  </div>
                ))}
              </div>

              <div className="space-y-3 rounded-xl bg-slate-50 p-4 md:col-span-2">
                <div className="flex items-center justify-between"><div><h3 className="font-bold text-slate-900">Timed offer</h3><p className="text-xs text-slate-500">The destination stays private until a Paystack payment is verified.</p></div><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.offer.enabled} onChange={(event) => updateOffer("enabled", event.target.checked)} />Enabled</label></div>
                <div className="grid gap-3 md:grid-cols-2">
                  <label className="text-xs font-semibold text-slate-600">Reveal at (mm:ss)<input required value={toClock(form.offer.revealAtSec)} onChange={(event) => { const seconds = fromClock(event.target.value); if (seconds != null) updateOffer("revealAtSec", seconds); }} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal" /></label>
                  <label className="text-xs font-semibold text-slate-600">Action type<select value={form.offer.actionType} onChange={(event) => updateOffer("actionType", event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal"><option value="external_link">Direct external link</option><option value="paystack">Paystack checkout</option></select></label>
                  <label className="text-xs font-semibold text-slate-600">Offer headline<input value={form.offer.headline} onChange={(event) => updateOffer("headline", event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal" /></label>
                  <label className="text-xs font-semibold text-slate-600">Button text<input value={form.offer.buttonText} onChange={(event) => updateOffer("buttonText", event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal" /></label>
                  <label className="text-xs font-semibold text-slate-600 md:col-span-2">Description<textarea value={form.offer.description} onChange={(event) => updateOffer("description", event.target.value)} rows={2} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal" /></label>
                  {form.offer.actionType === "paystack" && <label className="text-xs font-semibold text-slate-600">Price (NGN)<input type="number" min="1" step="1" required value={form.offer.amountNgn} onChange={(event) => updateOffer("amountNgn", event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal" /></label>}
                  <label className="text-xs font-semibold text-slate-600 md:col-span-2">Destination URL<input type="url" required value={form.offer.destinationUrl} onChange={(event) => updateOffer("destinationUrl", event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm font-normal" /></label>
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm font-semibold text-slate-700 md:col-span-2"><input type="checkbox" checked={form.isActive} onChange={(event) => updateForm("isActive", event.target.checked)} />Publish webinar for public registration</label>
            </div>
            {error && <p role="alert" className="mx-5 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
            <div className="flex justify-end gap-3 border-t border-slate-200 px-5 py-4"><button type="button" onClick={() => setEditorOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold">Cancel</button><button type="submit" disabled={saving || uploading || !form.videoUrl} className="rounded-lg bg-emerald-700 px-5 py-2 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">{saving ? "Saving…" : editingId ? "Save changes" : "Create webinar"}</button></div>
          </form>
        </div>
      )}

      {attendeeWebinar && (
        <div className="fixed inset-0 z-[75] flex justify-end bg-slate-950/40">
          <aside className="flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
            <header className="flex items-start justify-between border-b border-slate-200 p-5"><div><h2 className="text-xl font-bold text-slate-950">{attendeeWebinar.title}</h2><p className="mt-1 text-sm text-slate-500">Attendees and submitted questions</p></div><button type="button" onClick={() => setAttendeeWebinar(null)} aria-label="Close attendees drawer" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><FiX /></button></header>
            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              {attendeeLoading ? <p className="text-sm text-slate-500">Loading attendees…</p> : attendees.length === 0 ? <p className="text-sm text-slate-500">No attendee registrations yet.</p> : attendees.map((attendee) => (
                <article key={attendee._id} className="rounded-xl border border-slate-200 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="font-bold text-slate-900">{attendee.fullName}</h3><p className="text-sm text-slate-600">{attendee.email} · {attendee.whatsapp}</p></div><span className={`rounded-full px-2.5 py-1 text-xs font-bold ${attendee.paymentStatus === "paid" ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"}`}>{attendee.paymentStatus.replace("_", " ")}</span></div>
                  {attendee.messages?.length > 0 && <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">{attendee.messages.map((message) => <p key={message._id} className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700"><span className="mr-2 text-xs font-semibold text-slate-500">{toClock(message.timestampSec)}</span>{message.text}</p>)}</div>}
                </article>
              ))}
            </div>
          </aside>
        </div>
      )}

      {studioOpen && <WebinarStudio
        onClose={() => setStudioOpen(false)}
        onVideoReady={(uploaded) => {
          setForm((current) => ({
            ...current,
            videoUrl: uploaded.videoUrl,
            videoDurationSec: uploaded.duration,
          }));
          setStudioOpen(false);
          setNotice("Studio recording uploaded and attached to the webinar.");
        }}
      />}

      {deleteTarget && <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/50 p-4"><div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"><h2 className="text-lg font-bold">Delete this webinar?</h2><p className="mt-2 text-sm text-slate-600">Deleting “{deleteTarget.title}” also deletes its attendee records and questions. This cannot be undone.</p><div className="mt-5 flex justify-end gap-3"><button type="button" onClick={() => setDeleteTarget(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Cancel</button><button type="button" onClick={confirmDelete} className="rounded-lg bg-rose-700 px-4 py-2 text-sm font-bold text-white">Delete webinar</button></div></div></div>}
    </section>
  );
}
