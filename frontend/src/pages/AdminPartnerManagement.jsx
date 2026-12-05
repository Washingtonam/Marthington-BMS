import React from "react";
import { useEffect, useState } from "react";
import {
  createPartnerInvitation,
  getPartnerApplications,
  getPartnerInvitations,
  reviewPartnerApplication,
  revokePartnerInvitation
} from "../api/partnerCenter.js";

const statusClass = {
  pending_approval: "bg-amber-100 text-amber-800",
  active: "bg-emerald-100 text-emerald-800",
  rejected: "bg-rose-100 text-rose-800",
  suspended: "bg-slate-200 text-slate-700",
  pending: "bg-sky-100 text-sky-800",
  accepted: "bg-emerald-100 text-emerald-800",
  revoked: "bg-slate-200 text-slate-700",
  expired: "bg-rose-100 text-rose-800"
};

const AdminPartnerManagement = () => {
  const [applications, setApplications] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [inviteResult, setInviteResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [notice, setNotice] = useState("");

  const load = async () => {
    setLoading(true);
    setError("");
    setLoadError("");
    try {
      const [applicationData, invitationData] = await Promise.all([getPartnerApplications(), getPartnerInvitations()]);
      setApplications(applicationData.applications || []);
      setInvitations(invitationData.invitations || []);
    } catch (loadError) {
      setError(loadError.message || "Unable to load partner management data.");
      setLoadError(loadError.message || "Unable to load partner management data.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const review = async (partner, action) => {
    const note = action === "reject" || action === "suspend"
      ? window.prompt(`Add a note for ${action}ing this partner:`)
      : "";
    if (note === null) return;
    if (["reject", "suspend"].includes(action) && !note.trim()) {
      setError("Enter a reason so the partner can understand the status change.");
      return;
    }
    if (!window.confirm(`${action[0].toUpperCase()}${action.slice(1)} access for ${partner.name}?`)) return;
    try {
      setBusyId(partner._id);
      setError("");
      setNotice("");
      const response = await reviewPartnerApplication(partner._id, action, note.trim());
      setNotice(response.emailSent
        ? `Partner ${action} action completed and an email was sent.`
        : `Partner ${action} action completed, but the email failed: ${response.emailError || "email delivery unavailable"}`);
      await load();
    } catch (actionError) {
      setError(actionError.message || `Unable to ${action} partner.`);
    } finally {
      setBusyId("");
    }
  };

  const submitInvitation = async (event) => {
    event.preventDefault();
    setSending(true);
    setError("");
    setInviteResult(null);
    setNotice("");
    try {
      const result = await createPartnerInvitation({ email, name });
      setInviteResult(result);
      setEmail("");
      setName("");
      setNotice(result.emailSent ? "Invitation created and sent by email. Keep the one-time link available in case you need to share it manually." : "Invitation created, but the email could not be sent. Share the secure link below with the invitee.");
      await load();
    } catch (inviteError) {
      setError(inviteError.message || "Unable to create partner invitation.");
    } finally {
      setSending(false);
    }
  };

  const copyInvite = async () => {
    try {
      await navigator.clipboard.writeText(inviteResult.inviteUrl);
      setNotice("Invitation link copied.");
    } catch (copyError) {
      setError(copyError.message || "Could not copy the invitation link.");
    }
  };

  const revoke = async (invitation) => {
    if (!window.confirm(`Revoke the pending invitation for ${invitation.email}?`)) return;
    try {
      setBusyId(invitation._id);
      await revokePartnerInvitation(invitation._id);
      await load();
    } catch (revokeError) {
      setError(revokeError.message || "Unable to revoke invitation.");
    } finally {
      setBusyId("");
    }
  };

  const actionButtons = (partner) => {
    const actions = partner.partnerStatus === "pending_approval" ? ["approve", "reject"]
      : partner.partnerStatus === "active" ? ["suspend"]
        : partner.partnerStatus === "suspended" ? ["reactivate"]
          : partner.partnerStatus === "rejected" ? ["approve"]
            : [];
    return <div className="flex flex-wrap gap-2">
      {actions.map((action) => <button key={action} type="button" disabled={busyId === partner._id} onClick={() => review(partner, action)} className={`rounded-lg px-3 py-2 text-xs font-semibold capitalize disabled:opacity-50 ${action === "reject" || action === "suspend" ? "border border-rose-200 text-rose-700 hover:bg-rose-50" : "bg-emerald-600 text-white hover:bg-emerald-700"}`}>{busyId === partner._id ? "Saving..." : action}</button>)}
    </div>;
  };

  return (
    <section className="mx-auto max-w-7xl space-y-6">
      <header className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <p className="text-xs font-bold uppercase tracking-[0.3em] text-emerald-700">Super Admin</p>
        <h1 className="mt-2 text-3xl font-bold text-slate-900">Partner lifecycle</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">Public applicants and invited partners stay pending until approved. Only active partners receive referral codes and access to partner tools.</p>
      </header>

      {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{error}</p>}
      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</p>}

      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-xl font-semibold text-slate-900">Invite a partner</h2>
        <p className="mt-1 text-sm text-slate-500">The secure acceptance link is single-use and expires after seven days. Invitation does not activate a referral code.</p>
        <form onSubmit={submitInvitation} className="mt-5 grid gap-3 md:grid-cols-[1fr_1fr_auto]">
          <label className="text-sm font-medium text-slate-700">Name (optional)<input value={name} onChange={(event) => setName(event.target.value)} maxLength={120} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3" /></label>
          <label className="text-sm font-medium text-slate-700">Email<input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-3" /></label>
          <button disabled={sending} className="self-end rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{sending ? "Creating..." : "Create invitation"}</button>
        </form>
        {inviteResult?.inviteUrl && <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="font-semibold text-amber-900">{inviteResult.emailSent ? "One-time invitation link" : `Email delivery failed: ${inviteResult.emailError || "unknown error"}`}</p>
          <p className="mt-2 break-all font-mono text-sm text-slate-700">{inviteResult.inviteUrl}</p>
          <button type="button" onClick={copyInvite} className="mt-3 rounded-lg border border-amber-300 px-3 py-2 text-sm font-semibold text-amber-900">Copy invitation link</button>
        </div>}
      </section>

      <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 p-6"><h2 className="text-xl font-semibold text-slate-900">Applications and partner access</h2><p className="mt-1 text-sm text-slate-500">Status changes and reviewer notes are recorded on each partner account.</p></div>
        {loading ? <p role="status" className="p-6 text-sm text-slate-500">Loading partner applications...</p> : loadError ? null : applications.length === 0 ? <p className="p-6 text-sm text-slate-500">No partner applications yet.</p> : (
          <div className="divide-y divide-slate-200">
            {applications.map((partner) => <article key={partner._id} className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold text-slate-900">{partner.name}</h3><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusClass[partner.partnerStatus] || "bg-slate-100 text-slate-700"}`}>{partner.partnerStatus.replaceAll("_", " ")}</span></div>
                <p className="mt-1 text-sm text-slate-600">{partner.email} · {partner.role}</p>
                {partner.affiliateCode && <p className="mt-1 font-mono text-xs text-emerald-700">Referral code: {partner.affiliateCode}</p>}
                {partner.partnerStatusNote && <p className="mt-2 text-sm text-slate-500">Review note: {partner.partnerStatusNote}</p>}
                <p className="mt-1 text-xs text-slate-400">Applied {partner.partnerAppliedAt ? new Date(partner.partnerAppliedAt).toLocaleString() : "before status tracking"}</p>
              </div>
              {actionButtons(partner)}
            </article>)}
          </div>
        )}
      </section>

      <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 p-6"><h2 className="text-xl font-semibold text-slate-900">Invitations</h2><p className="mt-1 text-sm text-slate-500">Only pending invitations that have not expired can be revoked.</p></div>
        {loading ? <p className="p-6 text-sm text-slate-500">Loading invitations...</p> : loadError ? null : invitations.length === 0 ? <p className="p-6 text-sm text-slate-500">No invitations yet.</p> : (
          <div className="divide-y divide-slate-200">
            {invitations.map((invitation) => {
              const isExpired = invitation.status === "pending" && new Date(invitation.expiresAt) <= new Date();
              const displayStatus = isExpired ? "expired" : invitation.status;
              return <div key={invitation._id} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div><p className="font-semibold text-slate-900">{invitation.name || invitation.email}</p><p className="text-sm text-slate-500">{invitation.email}</p><p className="mt-1 text-xs text-slate-400">Expires {new Date(invitation.expiresAt).toLocaleString()}</p></div>
                <div className="flex items-center gap-3"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${statusClass[displayStatus] || "bg-slate-100 text-slate-700"}`}>{displayStatus}</span>{invitation.status === "pending" && !isExpired && <button type="button" disabled={busyId === invitation._id} onClick={() => revoke(invitation)} className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 disabled:opacity-50">Revoke</button>}</div>
              </div>;
            })}
          </div>
        )}
      </section>
    </section>
  );
};

export default AdminPartnerManagement;
