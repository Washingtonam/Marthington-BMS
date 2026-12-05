import React, { useEffect, useState } from "react";
import { Outlet, useNavigate } from "react-router-dom";
import {
  FiActivity,
  FiBookOpen,
  FiClipboard,
  FiDollarSign,
  FiHome,
  FiSettings,
  FiTrendingUp,
  FiVideo,
  FiImage
} from "react-icons/fi";
import { useAuth } from "../context/AuthContext.jsx";
import AdminModeToggle from "./AdminModeToggle.jsx";
import Sidebar from "./layout/Sidebar.jsx";
import DemoGuideBadge from "./DemoGuideBadge.jsx";
import { applyAccentColor, applyColorMode, defaultAccentColor, getColorMode } from "../utils/appearance.js";
import { getPartnerApplicationStatus } from "../api/affiliates.js";

const navigationGroups = [
  {
    label: "Main",
    items: [{ to: "/partners/dashboard", label: "Dashboard", icon: <FiHome /> }]
  },
  {
    label: "Partner activity",
    items: [
      { to: "/partners/conversions", label: "Live Conversions", icon: <FiTrendingUp /> },
      { to: "/partners/withdrawals", label: "Withdrawals & Payouts", icon: <FiDollarSign /> },
      { to: "/partners/link-history", label: "Link History", icon: <FiActivity /> }
    ]
  },
  {
    label: "Resources",
    items: [
      { to: "/partners/training", label: "Training Videos", icon: <FiVideo /> },
      { to: "/partners/marketing", label: "Marketing Materials", icon: <FiImage /> },
      { to: "/partners/guides", label: "Guides & Tutorials", icon: <FiBookOpen /> },
      { to: "/partners/commission", label: "Commission Tiers & Structure", icon: <FiClipboard /> }
    ]
  },
  {
    label: "Account",
    items: [{ to: "/partners/profile", label: "Profile & Settings", icon: <FiSettings /> }]
  }
];

const PartnerLayout = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [theme, setTheme] = useState(getColorMode);
  const [partnerStatus, setPartnerStatus] = useState(null);
  const [statusError, setStatusError] = useState("");

  const loadPartnerStatus = () => {
    setStatusError("");
    getPartnerApplicationStatus()
      .then(setPartnerStatus)
      .catch((error) => setStatusError(error.message || "Unable to load your partner status."));
  };

  useEffect(() => {
    applyColorMode(theme);
  }, [theme]);

  useEffect(() => {
    applyAccentColor(user?.appearance?.accentColor || defaultAccentColor);
  }, [user?.appearance?.accentColor]);

  useEffect(() => {
    loadPartnerStatus();
  }, []);

  const statusContent = {
    pending_approval: {
      title: "Application under review",
      description: "A Super Admin must approve your partner application before referral links, commissions, and partner resources become available."
    },
    rejected: {
      title: "Application not approved",
      description: partnerStatus?.note || "Your application was not approved. Contact the Super Admin if you need more information."
    },
    suspended: {
      title: "Partner access suspended",
      description: partnerStatus?.note || "Your partner access is currently suspended. Contact the Super Admin for assistance."
    }
  }[partnerStatus?.status];

  return (
    <div data-partner-theme={theme} className="min-h-screen bg-slate-50/90 text-slate-900 transition-colors duration-200 dark:bg-slate-950 dark:text-slate-100">
      <Sidebar
        navigationGroups={navigationGroups}
        brandTitle="Partner Portal"
        mobileOpen={open}
        setMobileOpen={setOpen}
        theme={theme}
        toggleTheme={() => setTheme((value) => value === "dark" ? "light" : "dark")}
        onCollapseChange={setCollapsed}
      />

      <main className={collapsed ? "lg:pl-20" : "lg:pl-72"}>
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-200/80 bg-white/85 px-4 py-4 backdrop-blur dark:border-slate-700/80 dark:bg-slate-950/85 lg:px-8">
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 dark:border-slate-700 dark:text-slate-200 lg:hidden"
            aria-label="Open sidebar"
          >
            ☰
          </button>
          <div className="hidden text-sm font-medium text-slate-500 dark:text-slate-400 lg:block">Partner operations</div>
          <div className="ml-auto flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
            <span className="hidden sm:inline">{partnerStatus?.affiliateCode || "Partner account"}</span>
            <AdminModeToggle />
            <button
              type="button"
              onClick={() => { logout(); navigate("/login"); }}
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Log out
            </button>
          </div>
        </header>
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {statusError ? (
            <section role="alert" className="mx-auto max-w-2xl rounded-3xl border border-rose-400/20 bg-rose-500/10 p-6 text-rose-100">
              <h1 className="text-xl font-semibold">Partner status unavailable</h1>
              <p className="mt-2 text-sm">{statusError}</p>
              <button type="button" onClick={loadPartnerStatus} className="mt-4 rounded-lg border border-rose-200/20 px-4 py-2 text-sm font-semibold">Try again</button>
            </section>
          ) : !partnerStatus ? (
            <div role="status" className="rounded-2xl border border-white/10 bg-slate-900 p-6 text-sm text-slate-300">Loading partner access...</div>
          ) : statusContent ? (
            <section className="mx-auto max-w-2xl rounded-3xl border border-amber-400/20 bg-slate-900 p-8 text-center shadow-xl">
              <p className="text-xs font-bold uppercase tracking-[0.25em] text-amber-300">{partnerStatus.status.replace("_", " ")}</p>
              <h1 className="mt-3 text-2xl font-semibold text-white">{statusContent.title}</h1>
              <p className="mt-3 text-sm leading-6 text-slate-300">{statusContent.description}</p>
              {partnerStatus.appliedAt && <p className="mt-4 text-xs text-slate-500">Applied {new Date(partnerStatus.appliedAt).toLocaleDateString()}</p>}
            </section>
          ) : partnerStatus.status === "active" ? <Outlet /> : (
            <div role="alert" className="rounded-2xl border border-rose-400/20 bg-rose-500/10 p-6 text-sm text-rose-100">Your partner access could not be verified. Please contact the Super Admin.</div>
          )}
        </div>
        <DemoGuideBadge />
      </main>
    </div>
  );
};

export default PartnerLayout;
