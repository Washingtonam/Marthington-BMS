import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import request from "../api/client.js";

const AdminDashboard = () => {
  const [stats, setStats] = useState(null);
  const [wildThoughts, setWildThoughts] = useState([]);
  const [wildThoughtTotal, setWildThoughtTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [thoughtsLoading, setThoughtsLoading] = useState(true);
  const [thoughtsError, setThoughtsError] = useState("");

  useEffect(() => {
    request("/admin/overview")
      .then((data) => setStats(data.stats || {}))
      .catch((err) => alert(err.message || "Failed to load admin overview"))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    request("/admin/wild-thoughts?limit=3")
      .then((data) => {
        setWildThoughts(data.thoughts || []);
        setWildThoughtTotal(data.total || 0);
      })
      .catch((err) => setThoughtsError(err.message || "Could not load Wild Thoughts"))
      .finally(() => setThoughtsLoading(false));
  }, []);

  const affiliateSummary = stats?.affiliateSummary || {};
  const priorityCards = [
    { label: "Businesses", value: stats?.totalBusinesses || 0, href: "/admin/tenants", description: "Manage workspaces and access" },
    { label: "Subscriptions", value: stats?.activeSubscriptions || 0, href: "/admin/subscriptions", description: "Active subscription plans" },
    { label: "Webinars", value: "Open", href: "/admin/webinars", description: "Manage webinar sessions" },
    { label: "Affiliate Partners", value: affiliateSummary.totalPartners || 0, href: "/admin/affiliate-network", description: "Manage partner profiles" },
    { label: "Pending Payouts", value: `₦${Number(affiliateSummary.pendingPayouts || 0).toLocaleString()}`, href: "/admin/payouts", description: "Awaiting settlement" }
  ];
  const quickLinks = [
    { label: "Users", value: stats?.totalUsers || 0, href: "/admin/users", description: "Review registered platform users" },
    { label: "Storefront", value: "Open", href: "/admin/shop", description: "Manage products, listings, and orders" },
    { label: "Communications", value: "Open", href: "/admin/communications", description: "Manage scheduled reports" },
    { label: "Campaigns", value: "Open", href: "/admin/campaigns", description: "Draft and schedule outreach" },
    { label: "Commissions", value: `₦${Number(affiliateSummary.availableBalance || 0).toLocaleString()}`, href: "/admin/affiliate-network", description: "Available partner commission balance" },
    { label: "Partner Ledger", value: "View ledger", href: "/admin/affiliates", description: "Review affiliate ledger activity" }
  ];

  return (
    <section className="page-stack mx-auto max-w-7xl">
      <div className="page-heading">
        <div><span className="text-sm font-bold uppercase tracking-[0.3em] text-emerald-600">Super Admin</span><h1 className="mt-2 text-4xl font-extrabold text-slate-900">Control Center</h1></div>
        <p className="max-w-2xl text-sm text-slate-500">Your priority operations and platform health at a glance.</p>
      </div>
      <section aria-label="Priority operations" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {priorityCards.map(({ label, value, href, description }) => (
          <Link key={label} to={href} className="group rounded-3xl border border-slate-200/80 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-lg">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">{label}</p>
            <p className="mt-3 text-2xl font-extrabold text-slate-900">{loading ? "..." : typeof value === "number" ? value.toLocaleString() : value}</p>
            <p className="mt-2 text-xs font-medium text-slate-500">{description}</p>
            <span className="mt-5 inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-emerald-700">Open section <span aria-hidden="true">→</span></span>
          </Link>
        ))}
        <Link to="/admin/affiliate-network" className="rounded-3xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-lg">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-700">Affiliate Settlement Snapshot</p>
          <div className="mt-4 grid grid-cols-3 gap-3">
            <div>
              <p className="text-xs text-slate-500">Rate</p>
              <p className="mt-1 text-lg font-extrabold text-slate-900">{loading ? "..." : `${affiliateSummary.currentRate || 0}%`}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Earned</p>
              <p className="mt-1 text-lg font-extrabold text-slate-900">{loading ? "..." : `₦${Number(affiliateSummary.totalEarned || 0).toLocaleString()}`}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Paid out</p>
              <p className="mt-1 text-lg font-extrabold text-slate-900">{loading ? "..." : `₦${Number(affiliateSummary.paidPayouts || 0).toLocaleString()}`}</p>
            </div>
          </div>
          <span className="mt-5 inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-emerald-700">Open affiliate operations <span aria-hidden="true">→</span></span>
        </Link>
      </section>

      <details className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <summary className="cursor-pointer list-none px-5 py-4 font-bold text-slate-800 transition hover:bg-slate-50 [&::-webkit-details-marker]:hidden">
          <span className="flex items-center justify-between gap-3">
            <span>More Modules / Quick Links</span>
            <span className="text-xs font-semibold text-slate-500">Secondary admin tools <span aria-hidden="true">⌄</span></span>
          </span>
        </summary>
        <div className="border-t border-slate-100 p-5">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {quickLinks.map(({ label, value, href, description }) => (
              <Link key={label} to={href} className="rounded-2xl border border-slate-200 p-4 transition hover:border-emerald-300 hover:bg-emerald-50/40">
                <p className="text-xs font-bold uppercase tracking-[0.25em] text-slate-400">{label}</p>
                <p className="mt-2 text-xl font-extrabold text-slate-900">{loading && typeof value === "number" ? "..." : typeof value === "number" ? value.toLocaleString() : value}</p>
                <p className="mt-1 text-xs font-medium text-slate-500">{description}</p>
                <span className="mt-3 inline-flex text-xs font-bold uppercase tracking-wider text-emerald-700">Open section</span>
              </Link>
            ))}
          </div>
          <section className="mt-6 rounded-2xl border border-emerald-100 bg-emerald-50/40 p-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.25em] text-emerald-700">Idea capture</p>
                <h2 className="mt-2 text-lg font-extrabold text-slate-900">Wild Thoughts</h2>
                <p className="mt-1 text-sm text-slate-600">Your venture ideas, ready to revisit and update.</p>
                <p className="mt-2 text-xs font-semibold text-emerald-800">{thoughtsLoading ? "..." : `${wildThoughtTotal.toLocaleString()} saved`}</p>
              </div>
              <Link to="/admin/wild-thoughts" className="rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-800">Capture or update a thought</Link>
            </div>
            {thoughtsError ? <p role="alert" className="mt-4 text-sm text-rose-700">{thoughtsError}</p> : thoughtsLoading ? <p role="status" className="mt-4 text-sm text-slate-500">Loading your latest thoughts…</p> : wildThoughts.length === 0 ? <p className="mt-4 rounded-xl border border-dashed border-emerald-200 bg-white/80 p-4 text-sm text-slate-500">No thoughts captured yet. Add your first idea to start building your venture library.</p> : (
              <div className="mt-5 grid gap-3 md:grid-cols-3">
                {wildThoughts.map((thought) => (
                  <Link key={thought._id} to="/admin/wild-thoughts" className="rounded-2xl border border-emerald-100 bg-white p-4 transition hover:border-emerald-300">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-800">{thought.venture}</p>
                    <p className="mt-1 font-bold text-slate-900">{thought.title}</p>
                    <p className="mt-2 line-clamp-2 text-xs leading-5 text-slate-500">{thought.thought}</p>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </div>
      </details>
    </section>
  );
};

export default AdminDashboard;
