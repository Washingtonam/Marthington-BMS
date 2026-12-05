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

export const sendWebinarFollowUpTest = (id, segment, email) =>
  request(`/super-admin/webinars/${encodeURIComponent(id)}/follow-ups/${encodeURIComponent(segment)}/test`, {
    method: "POST",
    body: JSON.stringify({ email }),
  });

export const uploadWebinarVideo = (file, onProgress = () => {}) => new Promise((resolve, reject) => {
  const formData = new FormData();
  formData.append("video", file);
  const xhr = new XMLHttpRequest();
  xhr.open("POST", `${API_URL}/super-admin/webinars/upload-video`);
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
      reject(new Error("The video upload returned an invalid response."));
      return;
    }
    if (xhr.status < 200 || xhr.status >= 300) {
      reject(new Error(response.message || "Video upload failed."));
      return;
    }
    resolve(response);
  });
  xhr.addEventListener("error", () => reject(new Error("Could not reach the server to upload the video.")));
  xhr.addEventListener("abort", () => reject(new Error("Video upload was cancelled.")));
  xhr.send(formData);
});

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

export const initializeWebinarPayment = (slug, attendeeId, attendeeToken) =>
  request(`/webinars/public/${encodeURIComponent(slug)}/initialize-payment`, {
    method: "POST",
    headers: { "x-webinar-attendee-token": attendeeToken },
    body: JSON.stringify({ attendeeId }),
  });

export const verifyWebinarAccess = (slug, attendeeId, attendeeToken, reference = "") => {
  const query = reference ? `?reference=${encodeURIComponent(reference)}` : "";
  return request(`/webinars/public/${encodeURIComponent(slug)}/verify-access/${encodeURIComponent(attendeeId)}${query}`, {
    headers: { "x-webinar-attendee-token": attendeeToken },
  });
};
