import React from "react";
import { useEffect, useMemo, useState } from "react";
import { getAffiliateDashboard, getPartnerClickHistory } from "../api/affiliates.js";

const PartnerLinkHistory = () => {
  const [data, setData] = useState({ referrals: [], affiliate: {} });
  const [clicks, setClicks] = useState([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([getAffiliateDashboard(), getPartnerClickHistory("limit=100")])
      .then(([dashboard, clickHistory]) => {
        setData(dashboard);
        setClicks(clickHistory.clicks || []);
      })
      .catch((loadError) => setError(loadError.message || "Unable to load partner activity."))
      .finally(() => setLoading(false));
  }, []);

  const affiliate = data.affiliate || {};
  const referrals = useMemo(
    () => (data.referrals || []).filter((item) =>
      `${item.businessName} ${item.industry} ${item.referredAt}`.toLowerCase().includes(query.toLowerCase())
    ),
    [data.referrals, query]
  );
  const totalClicks = Number(affiliate.totalClicks || 0);
  const totalConversions = Number(affiliate.totalConversions || 0);
  const conversionRate = Number(affiliate.conversionRate || 0);

  return (
    <section className="space-y-6">
      <header>
        <p className="text-xs font-bold uppercase tracking-[0.3em] text-emerald-300">Link history</p>
        <h1 className="mt-2 text-3xl font-semibold text-white">Referral activity history</h1>
        <p className="mt-2 text-sm text-slate-400">Clicks and registered businesses are shown separately. Clicks and registrations are not paid conversions.</p>
      </header>

      {error && <p role="alert" className="rounded-xl border border-rose-400/20 bg-rose-500/10 p-4 text-sm text-rose-200">{error}</p>}

      <div className="grid gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-white/10 bg-slate-900 p-4"><p className="text-xs uppercase tracking-[0.2em] text-slate-500">Recorded link clicks</p><p className="mt-3 text-3xl font-semibold text-white">{totalClicks}</p></div>
        <div className="rounded-2xl border border-white/10 bg-slate-900 p-4"><p className="text-xs uppercase tracking-[0.2em] text-slate-500">Businesses registered</p><p className="mt-3 text-3xl font-semibold text-sky-300">{Number(affiliate.totalReferrals || 0)}</p></div>
        <div className="rounded-2xl border border-white/10 bg-slate-900 p-4"><p className="text-xs uppercase tracking-[0.2em] text-slate-500">Businesses with qualifying payments</p><p className="mt-3 text-3xl font-semibold text-emerald-300">{totalConversions}<span className="ml-2 text-sm font-normal text-slate-400">({conversionRate}% of clicks)</span></p></div>
      </div>

      <section className="overflow-hidden rounded-3xl border border-white/10 bg-slate-900">
        <div className="border-b border-white/10 p-5">
          <h2 className="text-xl font-semibold text-white">Recent click events</h2>
          <p className="mt-1 text-sm text-slate-400">Source and timestamp only; visitor IP addresses and browser details are not shown.</p>
        </div>
        {loading ? <p className="p-6 text-sm text-slate-400">Loading click events...</p> : clicks.length === 0 ? <p className="p-6 text-sm text-slate-400">No tracked clicks yet.</p> : (
          <div className="divide-y divide-white/10">
            {clicks.map((click) => <div key={click._id} className="flex flex-col gap-2 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <span className="rounded-full bg-violet-500/15 px-3 py-1 text-xs text-violet-200">{click.source || "partner-link"}</span>
              <time className="text-sm text-slate-400" dateTime={click.clickedAt}>{new Date(click.clickedAt).toLocaleString()}</time>
            </div>)}
          </div>
        )}
      </section>

      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-semibold text-white">Registered businesses</h2>
          <p className="mt-1 text-sm text-slate-400">Partner access is limited to business-level referral activity; owner contact details are not exposed.</p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-slate-900 p-4">
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search registered businesses" aria-label="Search registered businesses" className="w-full rounded-xl border border-white/10 bg-slate-950 px-4 py-3 text-sm text-white outline-none focus:border-emerald-400" />
        </div>
        <div className="overflow-x-auto rounded-3xl border border-white/10 bg-slate-900">
          {loading ? <p className="p-8 text-sm text-slate-400">Loading registrations...</p> : referrals.length === 0 ? <p className="p-8 text-sm text-slate-400">No registered businesses match this search.</p> : (
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-white/10 text-xs uppercase tracking-wider text-slate-500">
                <tr><th className="px-5 py-4">Business</th><th className="px-5 py-4">Registered</th><th className="px-5 py-4">Subscription</th><th className="px-5 py-4">Payment status</th></tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {referrals.map((item) => <tr key={item.businessId} className="text-slate-200">
                  <td className="px-5 py-4 font-semibold text-white">{item.businessName}<p className="text-xs text-slate-500">{item.industry}</p></td>
                  <td className="px-5 py-4 text-slate-400">{item.referredAt}</td>
                  <td className="px-5 py-4">{item.isPro ? "Pro" : "Free"}<p className="text-xs capitalize text-slate-500">{item.subscriptionStatus}</p></td>
                  <td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-xs ${item.converted ? "bg-emerald-500/15 text-emerald-300" : "bg-amber-500/15 text-amber-300"}`}>{item.converted ? "Qualifying payment recorded" : "No qualifying payment"}</span></td>
                </tr>)}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </section>
  );
};

export default PartnerLinkHistory;
