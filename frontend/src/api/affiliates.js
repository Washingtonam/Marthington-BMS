import request from "./client.js";

export const getAffiliateDashboard = async () => request("/affiliates/dashboard");

export const getPartnerApplicationStatus = async () => request("/affiliates/status");
export const getPartnerClickHistory = async (query = "") => request(`/partners/click-history${query ? `?${query}` : ""}`);

export const trackAffiliateClick = async (affiliateCode, source = "partner-link") => {
	return request("/affiliates/track-click", {
		method: "POST",
		body: JSON.stringify({ affiliateCode, source })
	});
};

export const getAffiliateProfile = async () => {
	return request("/affiliates/profile", {
		method: "GET"
	});
};

export const updateAffiliateProfile = async (payload) => {
	return request("/affiliates/profile", {
		method: "PUT",
		body: JSON.stringify(payload)
	});
};

export const requestPayout = async (payload) => {
	return request("/affiliates/payouts", {
		method: "POST",
		body: JSON.stringify(payload)
	});
};

export const getPayoutHistory = async () => {
	return request("/affiliates/payouts", {
		method: "GET"
	});
};

export const getCommissionClaims = () => request("/affiliates/commission-claims");

export const submitCpaClaim = (payload) => request("/affiliates/commission-claims", {
	method: "POST",
	body: JSON.stringify(payload)
});
