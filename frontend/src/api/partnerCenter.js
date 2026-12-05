import request from "./client.js";

export const getPartnerResources = (kind = "") =>
  request(`/partners/resources${kind ? `?kind=${encodeURIComponent(kind)}` : ""}`);

export const getPartnerAdminResources = () => request("/super-admin/partners/resources");

export const createPartnerAdminResource = (payload) => request("/super-admin/partners/resources", {
  method: "POST",
  body: JSON.stringify(payload)
});

export const updatePartnerAdminResource = (id, payload) => request(`/super-admin/partners/resources/${id}`, {
  method: "PUT",
  body: JSON.stringify(payload)
});

export const archivePartnerAdminResource = (id) => request(`/super-admin/partners/resources/${id}`, {
  method: "DELETE"
});

export const getPartnerApplications = () => request("/super-admin/partners/applications");

export const reviewPartnerApplication = (userId, action, note = "") => request(`/super-admin/partners/${userId}/status`, {
  method: "PATCH",
  body: JSON.stringify({ action, note })
});

export const getPartnerInvitations = () => request("/super-admin/partners/invitations");

export const createPartnerInvitation = (payload) => request("/super-admin/partners/invitations", {
  method: "POST",
  body: JSON.stringify(payload)
});

export const revokePartnerInvitation = (id) => request(`/super-admin/partners/invitations/${id}`, {
  method: "DELETE"
});
