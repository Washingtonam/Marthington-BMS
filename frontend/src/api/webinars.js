import request, { API_URL } from "./client.js";

export const listWebinars = () => request("/super-admin/webinars");

export const createWebinar = (payload) => request("/super-admin/webinars", {
  method: "POST",
  body: JSON.stringify(payload),
});

export const updateWebinar = (id, payload) => request(`/super-admin/webinars/${encodeURIComponent(id)}`, {
  method: "PUT",
  body: JSON.stringify(payload),
});

export const deleteWebinar = (id) => request(`/super-admin/webinars/${encodeURIComponent(id)}`, {
  method: "DELETE",
});

export const listWebinarAttendees = (id) =>
  request(`/super-admin/webinars/${encodeURIComponent(id)}/attendees`);

export const getWebinarFollowUps = (id) =>
  request(`/super-admin/webinars/${encodeURIComponent(id)}/follow-ups`);

export const saveWebinarFollowUp = (id, segment, payload) =>
  request(`/super-admin/webinars/${encodeURIComponent(id)}/follow-ups/${encodeURIComponent(segment)}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });

export const sendWebinarFollowUpTest = (id, segment, email, stepId = "") =>
  request(`/super-admin/webinars/${encodeURIComponent(id)}/follow-ups/${encodeURIComponent(segment)}/test`, {
    method: "POST",
    body: JSON.stringify({ email, stepId }),
  });

export const getWebinarFollowUpContacts = (id, segment, page = 1, limit = 25, attendeeIds = []) => {
  const query = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (attendeeIds.length) query.set("attendeeIds", attendeeIds.join(","));
  return request(`/super-admin/webinars/${encodeURIComponent(id)}/follow-ups/${encodeURIComponent(segment)}/contacts?${query}`);
};

export const getWebinarFollowUpReviewQueue = (id, segment, page = 1, limit = 25) =>
  request(`/super-admin/webinars/${encodeURIComponent(id)}/follow-ups/${encodeURIComponent(segment)}/review?page=${page}&limit=${limit}`);

export const approveWebinarFollowUpDeliveries = (id, segment, deliveryIds) =>
  request(`/super-admin/webinars/${encodeURIComponent(id)}/follow-ups/${encodeURIComponent(segment)}/review/approve`, {
    method: "POST",
    body: JSON.stringify({ deliveryIds }),
  });

export const sendManualWebinarFollowUp = (id, segment, payload, idempotencyKey) =>
  request(`/super-admin/webinars/${encodeURIComponent(id)}/follow-ups/${encodeURIComponent(segment)}/manual`, {
    method: "POST",
    headers: { "X-Idempotency-Key": idempotencyKey },
    body: JSON.stringify(payload),
  });

export const listWebinarFollowUpTemplates = () =>
  request("/super-admin/webinar-follow-up-templates");

export const saveWebinarFollowUpTemplate = (payload, templateId = "") =>
  request(
    templateId
      ? `/super-admin/webinar-follow-up-templates/${encodeURIComponent(templateId)}`
      : "/super-admin/webinar-follow-up-templates",
    { method: templateId ? "PUT" : "POST", body: JSON.stringify(payload) }
  );

export const deleteWebinarFollowUpTemplate = (templateId) =>
  request(`/super-admin/webinar-follow-up-templates/${encodeURIComponent(templateId)}`, { method: "DELETE" });

const uploadWebinarFile = (endpoint, fieldName, file, onProgress = () => {}, fallbackMessage) => new Promise((resolve, reject) => {
  const formData = new FormData();
  formData.append(fieldName, file);
  const xhr = new XMLHttpRequest();
  xhr.open("POST", `${API_URL}/super-admin/webinars/${endpoint}`);
  const token = localStorage.getItem("bms_token");
  if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);
  xhr.upload.addEventListener("progress", (event) => {
    if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
  });
  xhr.addEventListener("load", () => {
    let response = {};
    try {
      response = JSON.parse(xhr.responseText || "{}");
    } catch {
      reject(new Error("The upload returned an invalid response."));
      return;
    }
    if (xhr.status < 200 || xhr.status >= 300) {
      reject(new Error(response.message || fallbackMessage));
      return;
    }
    resolve(response);
  });
  xhr.addEventListener("error", () => reject(new Error("Could not reach the server to upload the file.")));
  xhr.addEventListener("abort", () => reject(new Error("Upload was cancelled.")));
  xhr.send(formData);
});

export const uploadWebinarVideo = (file, onProgress = () => {}) =>
  uploadWebinarFile("upload-video", "video", file, onProgress, "Video upload failed.");

export const uploadWebinarCover = (file, onProgress = () => {}) =>
  uploadWebinarFile("upload-cover", "image", file, onProgress, "Cover image upload failed.");

export const getPublicWebinar = (slug) =>
  request(`/webinars/public/${encodeURIComponent(slug)}`);

export const registerWebinarAttendee = (slug, payload) =>
  request(`/webinars/public/${encodeURIComponent(slug)}/register`, {
    method: "POST",
    body: JSON.stringify(payload),
  });

export const recordWebinarActivity = (slug, attendeeId, attendeeToken, payload) =>
  request(`/webinars/public/${encodeURIComponent(slug)}/activity`, {
    method: "POST",
    headers: { "x-webinar-attendee-token": attendeeToken },
    body: JSON.stringify({ ...payload, attendeeId }),
  });

export const postWebinarMessage = (slug, attendeeId, attendeeToken, payload) =>
  request(`/webinars/public/${encodeURIComponent(slug)}/message`, {
    method: "POST",
    headers: { "x-webinar-attendee-token": attendeeToken },
    body: JSON.stringify({ ...payload, attendeeId }),
  });

export const webinarHeartbeat = (slug, attendeeId, attendeeToken) =>
  request(`/webinars/public/${encodeURIComponent(slug)}/heartbeat`, {
    method: "POST",
    headers: { "x-webinar-attendee-token": attendeeToken },
    body: JSON.stringify({ attendeeId }),
  });

export const getWebinarPresence = (slug) =>
  request(`/webinars/public/${encodeURIComponent(slug)}/presence`);

export const initializeWebinarPayment = (slug, attendeeId, attendeeToken, offerId) =>
  request(`/webinars/public/${encodeURIComponent(slug)}/initialize-payment`, {
    method: "POST",
    headers: { "x-webinar-attendee-token": attendeeToken },
    body: JSON.stringify({ attendeeId, offerId }),
  });

export const verifyWebinarAccess = (slug, attendeeId, attendeeToken, reference = "", offerId = "") => {
  const query = new URLSearchParams();
  if (reference) query.set("reference", reference);
  if (offerId) query.set("offerId", offerId);
  const queryString = query.toString();
  const suffix = queryString ? `?${queryString}` : "";
  return request(`/webinars/public/${encodeURIComponent(slug)}/verify-access/${encodeURIComponent(attendeeId)}${suffix}`, {
    headers: { "x-webinar-attendee-token": attendeeToken },
  });
};
