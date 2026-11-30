import React, { useCallback, useEffect, useState } from "react";
import { FiEye, FiEyeOff, FiPlus, FiRefreshCw, FiTrash2 } from "react-icons/fi";
import request from "../api/client.js";

const defaultConfig = {
  channelTitle: "Marthington Remote Jobs",
  subheadline: "Get daily verified remote job openings delivered straight to your phone—one-time access, zero recurring fees.",
  accessFeeNgn: 2500,
  anchorPriceNgn: 10000,
  isActive: true,
  telegramInviteLink: "",
  telegramBackupHandle: "",
  linkRevealLimit: 5,
  sendEmailReceipt: true,
  totalSlots: 50,
  remainingSlots: 15,
  autoDecrementSlots: true,
  countdownMode: "evergreen",
  countdownMinutes: 15,
  countdownDeadline: "",
  showSocialProof: true,
  socialProofPool: [
    { name: "Chinedu", city: "Lagos" },
    { name: "Amaka", city: "Abuja" },
    { name: "Tunde", city: "Port Harcourt" },
    { name: "Osas", city: "Benin City" }
  ],
  whatsappNumber: "2348179736442",
  whatsappMessage: "Hello Marthinsen Remote Jobs! I'd like to confirm a slot for the ₦2,500 one-time remote jobs access.",
  showWhatsappButton: true,
  metaPixelId: "",
  tiktokPixelId: ""
};

const inputClass = "mt-2 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 disabled:bg-slate-100";

const toDateTimeLocal = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

const formatNaira = (value) => `₦${Number(value || 0).toLocaleString("en-NG")}`;

const Panel = ({ title, description, children }) => (
  <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
    <div className="mb-5">
      <h2 className="text-lg font-bold text-slate-900">{title}</h2>
      {description && <p className="mt-1 text-sm text-slate-500">{description}</p>}
    </div>
    {children}
  </section>
);

const Field = ({ label, children, className = "" }) => (
  <label className={`block text-sm font-semibold text-slate-700 ${className}`}>
    {label}
    {children}
  </label>
);

const Toggle = ({ label, description, checked, onChange, disabled }) => (
  <label className={`flex items-start justify-between gap-4 rounded-2xl border border-slate-200 p-4 ${disabled ? "opacity-60" : "cursor-pointer"}`}>
    <span>
      <span className="block text-sm font-semibold text-slate-800">{label}</span>
      {description && <span className="mt-1 block text-xs leading-5 text-slate-500">{description}</span>}
    </span>
    <input
      type="checkbox"
      checked={checked}
      onChange={(event) => onChange(event.target.checked)}
      disabled={disabled}
      className="mt-0.5 h-5 w-5 shrink-0 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
    />
  </label>
);

const RemoteJobsAdmin = () => {
  const [config, setConfig] = useState(defaultConfig);
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resettingSlots, setResettingSlots] = useState(false);
  const [showInviteLink, setShowInviteLink] = useState(false);
  const [notification, setNotification] = useState(null);
  const [subscribers, setSubscribers] = useState([]);
  const [loadingSubscribers, setLoadingSubscribers] = useState(true);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [approvingId, setApprovingId] = useState("");

  const loadConfig = useCallback(async () => {
    try {
      setLoadingConfig(true);
      const data = await request("/admin/remote-jobs/config");
      const next = { ...defaultConfig };
      for (const key of Object.keys(defaultConfig)) {
        if (data?.[key] !== undefined && key !== "countdownDeadline") next[key] = data[key];
      }
      next.countdownDeadline = toDateTimeLocal(data?.countdownDeadline);
      next.socialProofPool = Array.isArray(data?.socialProofPool)
        ? data.socialProofPool.map(({ name = "", city = "" }) => ({ name, city }))
        : defaultConfig.socialProofPool;
      setConfig(next);
    } catch (error) {
      setNotification({ type: "error", message: error.message || "Could not load Remote Jobs settings." });
    } finally {
      setLoadingConfig(false);
    }
  }, []);

  const loadSubscribers = useCallback(async (nextSearch = "", nextStatus = "") => {
    try {
      setLoadingSubscribers(true);
      const params = new URLSearchParams();
      if (nextSearch) params.set("search", nextSearch);
      if (nextStatus) params.set("status", nextStatus);
      const query = params.toString();
      const data = await request(`/admin/remote-jobs/subscribers${query ? `?${query}` : ""}`);
      setSubscribers(data?.subscribers || []);
    } catch (error) {
      setNotification({ type: "error", message: error.message || "Could not load subscribers." });
    } finally {
      setLoadingSubscribers(false);
    }
  }, []);

  useEffect(() => {
    loadConfig();
    loadSubscribers("", "");
  }, [loadConfig, loadSubscribers]);

  const updateField = (field, value) => {
    setConfig((current) => ({ ...current, [field]: value }));
  };

  const updateSocialProof = (index, field, value) => {
    setConfig((current) => ({
      ...current,
      socialProofPool: current.socialProofPool.map((person, personIndex) =>
        personIndex === index ? { ...person, [field]: value } : person
      )
    }));
  };

  const saveConfig = async (event) => {
    event.preventDefault();
    try {
      setSaving(true);
      const payload = {
        ...config,
        countdownDeadline: config.countdownDeadline
          ? new Date(config.countdownDeadline).toISOString()
          : null
      };
      await request("/admin/remote-jobs/config", {
        method: "PUT",
        body: JSON.stringify(payload)
      });
      setNotification({ type: "success", message: "Remote Jobs configuration saved." });
    } catch (error) {
      setNotification({ type: "error", message: error.message || "Could not save Remote Jobs settings." });
    } finally {
      setSaving(false);
    }
  };

  const resetSlots = async () => {
    try {
      setResettingSlots(true);
      const data = await request("/admin/remote-jobs/reset-slots", { method: "POST" });
      setConfig((current) => ({ ...current, remainingSlots: data.remainingSlots }));
      setNotification({
        type: "success",
        message: `Slots reset to ${Number(data.remainingSlots).toLocaleString("en-NG")}.`
      });
    } catch (error) {
      setNotification({ type: "error", message: error.message || "Could not reset slots." });
    } finally {
      setResettingSlots(false);
    }
  };

  const searchSubscribers = (event) => {
    event.preventDefault();
    setSearch(searchInput.trim());
    loadSubscribers(searchInput.trim(), statusFilter);
  };

  const changeStatusFilter = (value) => {
    setStatusFilter(value);
    loadSubscribers(search, value);
  };

  const approveSubscriber = async (subscriber) => {
    try {
      setApprovingId(subscriber._id);
      await request(`/admin/remote-jobs/subscribers/${subscriber._id}/approve`, {
        method: "POST"
      });
      setNotification({ type: "success", message: `${subscriber.fullName} has been approved.` });
      await loadSubscribers(search, statusFilter);
    } catch (error) {
      setNotification({ type: "error", message: error.message || "Could not approve this subscriber." });
    } finally {
      setApprovingId("");
    }
  };

  return (
    <section className="page-stack">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="text-xs font-bold uppercase tracking-[0.25em] text-emerald-700">Super Admin</span>
          <h1 className="mt-2 text-3xl font-semibold text-slate-900 sm:text-4xl">Remote Jobs</h1>
          <p className="mt-2 max-w-2xl text-sm text-slate-500">Manage the one-time access offer, gated Telegram delivery, and subscriber payments.</p>
        </div>
        <button
          type="button"
          onClick={() => { loadConfig(); loadSubscribers(search, statusFilter); }}
          disabled={loadingConfig || loadingSubscribers}
          className="inline-flex items-center justify-center gap-2 self-start rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:self-auto"
        >
          <FiRefreshCw aria-hidden="true" />
          Refresh
        </button>
      </header>

      {notification && (
        <div
          role={notification.type === "error" ? "alert" : "status"}
          className={`rounded-2xl border px-4 py-3 text-sm font-semibold ${
            notification.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          {notification.message}
        </div>
      )}

      <form onSubmit={saveConfig} className="space-y-5">
        <Panel title="Offer & pricing" description="Set the public channel messaging, one-time fee, and offer availability.">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Channel Title">
              <input className={inputClass} value={config.channelTitle} onChange={(event) => updateField("channelTitle", event.target.value)} disabled={loadingConfig || saving} />
            </Field>
            <Field label="Subheadline" className="md:col-span-2">
              <textarea rows={2} className={inputClass} value={config.subheadline} onChange={(event) => updateField("subheadline", event.target.value)} disabled={loadingConfig || saving} />
            </Field>
            <Field label="Access Fee (₦)">
              <input type="number" min="0" step="1" className={inputClass} value={config.accessFeeNgn} onChange={(event) => updateField("accessFeeNgn", Number(event.target.value))} disabled={loadingConfig || saving} />
            </Field>
            <Field label="Anchor / Strikethrough Price (₦)">
              <input type="number" min="0" step="1" className={inputClass} value={config.anchorPriceNgn} onChange={(event) => updateField("anchorPriceNgn", Number(event.target.value))} disabled={loadingConfig || saving} />
            </Field>
            <Toggle
              label="Active / accepting payments"
              description="Pause the offer to prevent new access purchases."
              checked={config.isActive}
              onChange={(value) => updateField("isActive", value)}
              disabled={loadingConfig || saving}
            />
          </div>
        </Panel>

        <Panel title="Gated Telegram & delivery" description="Keep the active invite private and reveal it only through a paid access reference.">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Active Telegram Invite Link" className="md:col-span-2">
              <span className="relative block">
                <input
                  type={showInviteLink ? "text" : "password"}
                  autoComplete="new-password"
                  className={`${inputClass} pr-12`}
                  value={config.telegramInviteLink}
                  onChange={(event) => updateField("telegramInviteLink", event.target.value)}
                  disabled={loadingConfig || saving}
                />
                <button
                  type="button"
                  aria-label={showInviteLink ? "Hide Telegram invite link" : "Show Telegram invite link"}
                  onClick={() => setShowInviteLink((visible) => !visible)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                >
                  {showInviteLink ? <FiEyeOff aria-hidden="true" /> : <FiEye aria-hidden="true" />}
                </button>
              </span>
            </Field>
            <Field label="Backup Telegram @username">
              <input className={inputClass} value={config.telegramBackupHandle} onChange={(event) => updateField("telegramBackupHandle", event.target.value)} disabled={loadingConfig || saving} placeholder="@support" />
            </Field>
            <Field label="Link Reveal Limit">
              <input type="number" min="0" step="1" className={inputClass} value={config.linkRevealLimit} onChange={(event) => updateField("linkRevealLimit", Number(event.target.value))} disabled={loadingConfig || saving} />
            </Field>
            <Toggle
              label="Send Email Receipt & Backup Link"
              description="Email buyers a payment receipt and the backup Telegram contact after confirmation."
              checked={config.sendEmailReceipt}
              onChange={(value) => updateField("sendEmailReceipt", value)}
              disabled={loadingConfig || saving}
            />
          </div>
        </Panel>

        <Panel title="Urgency & slots" description="Control advertised batch capacity and automatic paid-access slot counts.">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Total Batch Slots">
              <input type="number" min="0" step="1" className={inputClass} value={config.totalSlots} onChange={(event) => updateField("totalSlots", Number(event.target.value))} disabled={loadingConfig || saving} />
            </Field>
            <Field label="Remaining Slots">
              <input type="number" min="0" step="1" className={inputClass} value={config.remainingSlots} onChange={(event) => updateField("remainingSlots", Number(event.target.value))} disabled={loadingConfig || saving} />
            </Field>
            <Toggle
              label="Auto-Decrement on Paid"
              description="Reduce remaining slots once when an access payment is confirmed."
              checked={config.autoDecrementSlots}
              onChange={(value) => updateField("autoDecrementSlots", value)}
              disabled={loadingConfig || saving}
            />
            <div className="flex items-center">
              <button
                type="button"
                onClick={resetSlots}
                disabled={loadingConfig || resettingSlots}
                className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
              >
                {resettingSlots ? "Resetting slots…" : "Reset Slots"}
              </button>
            </div>
          </div>
        </Panel>

        <Panel title="Countdown & social proof" description="Configure the landing-page timer and editable example activity.">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Countdown Mode">
              <select className={inputClass} value={config.countdownMode} onChange={(event) => updateField("countdownMode", event.target.value)} disabled={loadingConfig || saving}>
                <option value="none">None</option>
                <option value="evergreen">Evergreen</option>
                <option value="deadline">Deadline</option>
              </select>
            </Field>
            {config.countdownMode === "evergreen" && (
              <Field label="Countdown Minutes">
                <input type="number" min="0" step="1" className={inputClass} value={config.countdownMinutes} onChange={(event) => updateField("countdownMinutes", Number(event.target.value))} disabled={loadingConfig || saving} />
              </Field>
            )}
            {config.countdownMode === "deadline" && (
              <Field label="Countdown Deadline">
                <input type="datetime-local" className={inputClass} value={config.countdownDeadline} onChange={(event) => updateField("countdownDeadline", event.target.value)} disabled={loadingConfig || saving} />
              </Field>
            )}
            <Toggle
              label="Social Proof Toasts"
              description="Show recent buyers and the configured social-proof pool."
              checked={config.showSocialProof}
              onChange={(value) => updateField("showSocialProof", value)}
              disabled={loadingConfig || saving}
            />
          </div>
          <div className="mt-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-slate-800">Social proof pool</h3>
              <button
                type="button"
                onClick={() => updateField("socialProofPool", [...config.socialProofPool, { name: "", city: "" }])}
                disabled={loadingConfig || saving}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <FiPlus aria-hidden="true" /> Add person
              </button>
            </div>
            {config.socialProofPool.map((person, index) => (
              <div key={`social-proof-${index}`} className="grid gap-3 rounded-2xl bg-slate-50 p-3 sm:grid-cols-[1fr_1fr_auto]">
                <label className="text-xs font-semibold text-slate-600">
                  Name
                  <input aria-label={`Social proof name ${index + 1}`} className={inputClass} value={person.name} onChange={(event) => updateSocialProof(index, "name", event.target.value)} disabled={loadingConfig || saving} />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  City
                  <input aria-label={`Social proof city ${index + 1}`} className={inputClass} value={person.city} onChange={(event) => updateSocialProof(index, "city", event.target.value)} disabled={loadingConfig || saving} />
                </label>
                <button
                  type="button"
                  aria-label={`Remove social proof person ${index + 1}`}
                  onClick={() => updateField("socialProofPool", config.socialProofPool.filter((_, personIndex) => personIndex !== index))}
                  disabled={loadingConfig || saving}
                  className="mt-5 inline-flex h-10 items-center justify-center rounded-xl px-3 text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                >
                  <FiTrash2 aria-hidden="true" />
                </button>
              </div>
            ))}
            {config.socialProofPool.length === 0 && <p className="rounded-xl border border-dashed border-slate-300 p-4 text-sm text-slate-500">No social proof entries added.</p>}
          </div>
        </Panel>

        <Panel title="WhatsApp & ad pixels" description="Set the inquiry button content and optional advertising pixel IDs.">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="WhatsApp Phone Number">
              <input className={inputClass} value={config.whatsappNumber} onChange={(event) => updateField("whatsappNumber", event.target.value)} disabled={loadingConfig || saving} />
            </Field>
            <Field label="Meta Pixel ID">
              <input className={inputClass} value={config.metaPixelId} onChange={(event) => updateField("metaPixelId", event.target.value)} disabled={loadingConfig || saving} />
            </Field>
            <Field label="Pre-filled WhatsApp Inquiry Message" className="md:col-span-2">
              <textarea rows={3} className={inputClass} value={config.whatsappMessage} onChange={(event) => updateField("whatsappMessage", event.target.value)} disabled={loadingConfig || saving} />
            </Field>
            <Field label="TikTok Pixel ID">
              <input className={inputClass} value={config.tiktokPixelId} onChange={(event) => updateField("tiktokPixelId", event.target.value)} disabled={loadingConfig || saving} />
            </Field>
            <Toggle
              label="Show WhatsApp Button"
              checked={config.showWhatsappButton}
              onChange={(value) => updateField("showWhatsappButton", value)}
              disabled={loadingConfig || saving}
            />
          </div>
        </Panel>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500">
            Current offer: {formatNaira(config.accessFeeNgn)} · {Number(config.remainingSlots).toLocaleString("en-NG")} of {Number(config.totalSlots).toLocaleString("en-NG")} slots remaining
          </p>
          <button
            type="submit"
            disabled={loadingConfig || saving}
            className="rounded-xl bg-emerald-600 px-6 py-3 text-sm font-bold text-white shadow-sm hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? "Saving settings…" : "Save Remote Jobs Settings"}
          </button>
        </div>
      </form>

      <Panel title="Subscribers & payments" description="Review access purchases and manually approve pending records.">
        <form onSubmit={searchSubscribers} className="mb-5 flex flex-col gap-3 sm:flex-row">
          <input
            aria-label="Search subscribers"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Search name, email, phone, or reference"
            className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
          />
          <select
            aria-label="Filter subscriber status"
            value={statusFilter}
            onChange={(event) => changeStatusFilter(event.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-700"
          >
            <option value="">All statuses</option>
            <option value="PENDING">Pending</option>
            <option value="PAID">Paid</option>
            <option value="FAILED">Failed</option>
          </select>
          <button type="submit" className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-50">
            Search
          </button>
        </form>

        <div className="overflow-x-auto rounded-2xl border border-slate-200">
          <table className="min-w-[1180px] w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3 font-bold">Full Name</th>
                <th className="px-4 py-3 font-bold">Email</th>
                <th className="px-4 py-3 font-bold">WhatsApp Phone</th>
                <th className="px-4 py-3 font-bold">Amount</th>
                <th className="px-4 py-3 font-bold">Payment Reference</th>
                <th className="px-4 py-3 font-bold">Status</th>
                <th className="px-4 py-3 font-bold">Reveals</th>
                <th className="px-4 py-3 font-bold">Paid Date</th>
                <th className="px-4 py-3 font-bold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {loadingSubscribers && (
                <tr><td colSpan="9" className="px-4 py-10 text-center text-slate-500">Loading subscribers…</td></tr>
              )}
              {!loadingSubscribers && subscribers.length === 0 && (
                <tr><td colSpan="9" className="px-4 py-10 text-center text-slate-500">No subscribers match these filters.</td></tr>
              )}
              {!loadingSubscribers && subscribers.map((subscriber) => (
                <tr key={subscriber._id} className="align-top">
                  <td className="px-4 py-3 font-semibold text-slate-900">{subscriber.fullName}</td>
                  <td className="px-4 py-3 text-slate-600">{subscriber.email}</td>
                  <td className="px-4 py-3 text-slate-600">{subscriber.whatsappPhone}</td>
                  <td className="px-4 py-3 font-semibold text-slate-800">{formatNaira(subscriber.amountNgn)}</td>
                  <td className="max-w-56 break-all px-4 py-3 font-mono text-xs text-slate-600">{subscriber.paymentReference}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${
                      subscriber.status === "PAID"
                        ? "bg-emerald-100 text-emerald-800"
                        : subscriber.status === "FAILED"
                          ? "bg-rose-100 text-rose-800"
                          : "bg-amber-100 text-amber-800"
                    }`}>
                      {subscriber.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-600">{subscriber.revealCount ?? 0}</td>
                  <td className="px-4 py-3 text-slate-600">
                    {subscriber.paidAt ? new Date(subscriber.paidAt).toLocaleString() : "—"}
                  </td>
                  <td className="px-4 py-3">
                    {subscriber.status === "PENDING" ? (
                      <button
                        type="button"
                        onClick={() => approveSubscriber(subscriber)}
                        disabled={approvingId === subscriber._id}
                        className="whitespace-nowrap rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        {approvingId === subscriber._id ? "Approving…" : "Manual Approve"}
                      </button>
                    ) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </section>
  );
};

export default RemoteJobsAdmin;

