import React from "react";
import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { acceptPartnerInvitation, getPartnerInvitation } from "../api/affiliateAuth.js";

const AffiliateRegister = () => {
  const [form, setForm] = useState({
    name: import.meta.env.VITE_AFFILIATE_DEMO_MODE === "true" ? "Video Demo Partner" : "",
    email: import.meta.env.VITE_AFFILIATE_DEMO_MODE === "true" ? "demo@marthington.com" : "",
    password: "",
    bankName: "",
    accountNumber: "",
    accountName: ""
  });

  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [invitation, setInvitation] = useState(null);
  const [invitationLoading, setInvitationLoading] = useState(false);

  const { registerAffiliate } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const invitationToken = new URLSearchParams(location.search).get("invite") || "";

  useEffect(() => {
    if (!invitationToken) return;
    setInvitationLoading(true);
    getPartnerInvitation(invitationToken)
      .then(({ invitation: details }) => {
        setInvitation(details);
        setForm((current) => ({
          ...current,
          name: details.name || current.name,
          email: details.email || current.email
        }));
      })
      .catch((requestError) => setError(requestError.message || "This invitation is invalid or expired."))
      .finally(() => setInvitationLoading(false));
  }, [invitationToken]);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");

    if ((!invitation?.existingAccount && !form.name) || !form.email || (!invitationToken && !form.password) || (invitationToken && !invitation?.existingAccount && !form.password)) {
      setError("Name, email and password are required.");
      return;
    }

    setLoading(true);

    try {
      if (invitationToken) {
        await acceptPartnerInvitation(invitationToken, {
          name: form.name,
          password: form.password
        });
        navigate("/login", { state: { message: "Invitation accepted. Sign in to view your pending partner application." } });
        return;
      }
      await registerAffiliate(form);
      navigate("/partners/dashboard");
    } catch (requestError) {
      setError(requestError.message || "Partner registration failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 py-12 px-4 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-3xl space-y-10">
        <div className="rounded-[32px] border border-white/10 bg-slate-900/80 p-8 shadow-2xl shadow-black/20 backdrop-blur-xl">
          <div className="mb-8">
            <p className="text-sm uppercase tracking-[0.35em] text-emerald-300">{invitationToken ? "Partner invitation" : "Partner Signup"}</p>
            <h1 className="mt-3 text-4xl font-extrabold tracking-tight text-white">
              {import.meta.env.VITE_AFFILIATE_DEMO_MODE === "true"
                ? "Set up your local video demo."
                : invitationToken ? "Accept your invitation." : "Join the Marthington partner network."}
            </h1>
            <p className="mt-4 max-w-2xl text-slate-400">
              {import.meta.env.VITE_AFFILIATE_DEMO_MODE === "true"
                ? "This browser-only sample account uses illustrative data. It is not connected to real referrals, commissions, or payouts."
                : invitationToken
                  ? "Your application will remain pending until a Super Admin approves it. Your invitation does not activate a referral code."
                  : "Submit your application for Super Admin review. Your partner tools, referral code, and commission eligibility are enabled only after approval."}
            </p>
          </div>

          {invitationToken && <div role={error && !invitation ? "alert" : "status"} className="mb-6 rounded-2xl border border-sky-400/20 bg-sky-500/10 p-4 text-sm text-sky-100">
            {invitationLoading ? "Checking invitation..." : invitation ? `Invitation for ${invitation.email}${invitation.existingAccount ? " — sign in after acceptance using your existing password." : ""}` : error || "Invitation details unavailable."}
          </div>}

          {import.meta.env.VITE_AFFILIATE_DEMO_MODE === "true" && (
            <p className="mb-6 rounded-2xl border border-amber-400/20 bg-amber-500/10 p-4 text-sm leading-6 text-amber-100">
              Local demo only: your password is not stored or sent. Do not enter banking details or real customer information.
            </p>
          )}

          <form className="space-y-6" onSubmit={handleSubmit}>
            {error && (
              <div className="rounded-3xl border border-rose-500/20 bg-rose-500/10 px-5 py-4 text-sm text-rose-200">
                {error}
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block space-y-2 text-sm text-slate-300">
                Full name
                <input
                  name="name"
                  value={form.name}
                  onChange={handleChange}
                  required={!invitation?.existingAccount}
                  className="w-full rounded-3xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none transition focus:border-emerald-400"
                  placeholder="Tunde Adebayo"
                />
              </label>

              <label className="block space-y-2 text-sm text-slate-300">
                Email address
                <input
                  name="email"
                  type="email"
                  value={form.email}
                  onChange={handleChange}
                  readOnly={Boolean(invitationToken)}
                  required
                  className="w-full rounded-3xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none transition focus:border-emerald-400"
                  placeholder="tunde@example.com"
                />
              </label>
            </div>

            {!invitation?.existingAccount && <label className="block space-y-2 text-sm text-slate-300">
                Password
                <input
                  name="password"
                  type="password"
                  value={form.password}
                  onChange={handleChange}
                  minLength={8}
                  maxLength={128}
                  required
                  className="w-full rounded-3xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none transition focus:border-emerald-400"
                  placeholder="Create a secure password"
                />
              </label>}

            {import.meta.env.VITE_AFFILIATE_DEMO_MODE !== "true" && (
            <div className="grid gap-4 sm:grid-cols-3">
              <label className="block space-y-2 text-sm text-slate-300">
                Bank name
                <input
                  name="bankName"
                  value={form.bankName}
                  onChange={handleChange}
                  className="w-full rounded-3xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none transition focus:border-emerald-400"
                  placeholder="Access Bank"
                />
              </label>

              <label className="block space-y-2 text-sm text-slate-300">
                Account number
                <input
                  name="accountNumber"
                  value={form.accountNumber}
                  onChange={handleChange}
                  className="w-full rounded-3xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none transition focus:border-emerald-400"
                  placeholder="0123456789"
                />
              </label>

              <label className="block space-y-2 text-sm text-slate-300">
                Account name
                <input
                  name="accountName"
                  value={form.accountName}
                  onChange={handleChange}
                  className="w-full rounded-3xl border border-slate-700 bg-slate-950 px-4 py-3 text-white outline-none transition focus:border-emerald-400"
                  placeholder="Tunde Adebayo"
                />
              </label>
            </div>
            )}

            <button
              type="submit"
              disabled={loading || invitationLoading || (Boolean(invitationToken) && !invitation)}
              className="inline-flex w-full items-center justify-center rounded-full bg-emerald-500 px-5 py-4 text-sm font-semibold text-white shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading
                ? "Creating partner account..."
                : import.meta.env.VITE_AFFILIATE_DEMO_MODE === "true"
                  ? "Create local demo account"
                  : invitationToken ? "Accept invitation" : "Submit for approval"}
            </button>

            <p className="text-center text-sm text-slate-500">
              Already have an affiliate account? <Link to="/login" className="text-emerald-300 hover:text-emerald-200">Log in</Link>
            </p>
          </form>
        </div>
      </div>
    </div>
  );
};

export default AffiliateRegister;
