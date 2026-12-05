import { createHash, randomBytes } from "node:crypto";

export const normalizePartnerEmail = (email) => String(email || "").trim().toLowerCase();

export const hashInvitationToken = (token) =>
  createHash("sha256").update(String(token || "")).digest("hex");

export const createInvitationToken = () => randomBytes(32).toString("base64url");

export const getPartnerStatus = (user) => {
  if (user?.partnerStatus) return user.partnerStatus;
  return user?.affiliateCode ? "active" : "not_applied";
};

export const isActivePartner = (user) =>
  Boolean(user?.affiliateCode) && getPartnerStatus(user) === "active";

export const createAffiliateCode = (name) => {
  const prefix = String(name || "").replace(/[^a-z0-9]/gi, "").slice(0, 5).toUpperCase() || "AGENT";
  return `${prefix}${randomBytes(5).toString("hex").toUpperCase()}`;
};

export const getYouTubeVideoId = (url) => {
  let parsed;
  try {
    parsed = new URL(String(url || ""));
  } catch {
    return null;
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^www\./, "");
  let videoId = "";
  if (hostname === "youtu.be") {
    const pathSegments = parsed.pathname.split("/").filter(Boolean);
    if (pathSegments.length === 1) videoId = pathSegments[0];
  } else if (["youtube.com", "m.youtube.com"].includes(hostname)) {
    if (parsed.pathname === "/watch") {
      videoId = parsed.searchParams.get("v") || "";
    } else {
      const match = parsed.pathname.match(/^\/(?:embed|shorts|live)\/([a-zA-Z0-9_-]{11})\/?$/);
      videoId = match?.[1] || "";
    }
  }
  return /^[a-zA-Z0-9_-]{11}$/.test(videoId) ? videoId : null;
};
