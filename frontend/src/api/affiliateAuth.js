import request, { AFFILIATE_DEMO_MODE } from "./client.js";
import { registerAffiliateDemo } from "./affiliateDemo.js";

export const registerAffiliateUser = async (payload) => {
  if (AFFILIATE_DEMO_MODE) return registerAffiliateDemo(payload);

  return request("/affiliate-auth/register", {
    method: "POST",
    body: JSON.stringify(payload)
  });
};

export const getPartnerInvitation = (token) => request(`/affiliate-auth/invitations/${encodeURIComponent(token)}`);

export const acceptPartnerInvitation = (token, payload) => request(`/affiliate-auth/invitations/${encodeURIComponent(token)}/accept`, {
  method: "POST",
  body: JSON.stringify(payload)
});
