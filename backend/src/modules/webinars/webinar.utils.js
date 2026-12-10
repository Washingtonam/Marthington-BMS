import crypto from "node:crypto";

export const slugifyWebinar = (value) => String(value || "")
  .normalize("NFKD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLowerCase()
  .trim()
  .replace(/[^a-z0-9]+/g, "-")
  .replace(/^-+|-+$/g, "")
  .slice(0, 120);

export const createAttendeeToken = () => crypto.randomBytes(32).toString("base64url");

export const hashAttendeeToken = (token) =>
  crypto.createHash("sha256").update(String(token)).digest("hex");

export const isValidHttpUrl = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
};

export const isCloudinaryVideoUrl = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === "https:"
      && (url.hostname === "res.cloudinary.com" || url.hostname.endsWith(".cloudinary.com"))
      && /\/video\/upload\//.test(url.pathname);
  } catch {
    return false;
  }
};

export const isCloudinaryImageUrl = (value) => {
  try {
    const url = new URL(value);
    return url.protocol === "https:"
      && url.hostname === "res.cloudinary.com"
      && /\/image\/upload\//.test(url.pathname);
  } catch {
    return false;
  }
};

export const toPublicWebinar = (webinar) => {
  const record = typeof webinar?.toObject === "function" ? webinar.toObject() : { ...webinar };
  record.offers = Array.isArray(record.offers) && record.offers.length
    ? record.offers
    : record.offer ? [{ ...record.offer, offerId: "legacy" }] : [];
  record.offers.forEach((offer) => {
    if (offer.actionType === "paystack") delete offer.destinationUrl;
  });
  if (record.offer?.actionType === "paystack") {
    delete record.offer.destinationUrl;
  }
  delete record.__v;
  return record;
};
