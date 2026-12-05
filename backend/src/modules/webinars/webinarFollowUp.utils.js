export const FOLLOW_UP_SEGMENTS = [
  "registered_not_started",
  "started_not_completed",
  "completed_unpaid",
  "checkout_started_unpaid",
  "paid",
];

export const FOLLOW_UP_SEGMENT_LABELS = {
  registered_not_started: "Registered, session not started",
  started_not_completed: "Started, session not completed",
  completed_unpaid: "Completed, not paid",
  checkout_started_unpaid: "Checkout started, not paid",
  paid: "Paid",
};

export const MAX_FOLLOW_UP_DELAY_MINUTES = 43200;

export const getAttendeeSegment = (attendee) => {
  if (attendee.paymentStatus === "paid") return "paid";
  if (attendee.checkoutStartedAt) return "checkout_started_unpaid";
  if (attendee.sessionCompletedAt) return "completed_unpaid";
  if (attendee.sessionStartedAt) return "started_not_completed";
  return "registered_not_started";
};

export const getSegmentEnteredAt = (attendee, segment) => ({
  registered_not_started: attendee.createdAt,
  started_not_completed: attendee.sessionStartedAt,
  completed_unpaid: attendee.sessionCompletedAt,
  checkout_started_unpaid: attendee.checkoutStartedAt,
  paid: attendee.paidAt,
}[segment] || null);

export const validateFollowUpConfig = (payload, segment) => {
  const purpose = payload.purpose === "operational" ? "operational" : "promotional";
  const delayMinutes = Number(payload.delayMinutes);
  const subject = typeof payload.subject === "string" ? payload.subject.trim() : "";
  const messageTemplate = typeof payload.messageTemplate === "string"
    ? payload.messageTemplate.trim()
    : "";
  if (!FOLLOW_UP_SEGMENTS.includes(segment)) {
    return { error: "Choose a valid attendee segment." };
  }
  if (segment === "paid" && purpose !== "operational") {
    return { error: "Paid follow-ups must be operational messages, not promotional sales emails." };
  }
  if (segment !== "paid" && purpose !== "promotional") {
    return { error: "Operational follow-ups are limited to paid attendees." };
  }
  if (!Number.isInteger(delayMinutes) || delayMinutes < 0 || delayMinutes > MAX_FOLLOW_UP_DELAY_MINUTES) {
    return { error: `Delay must be between 0 and ${MAX_FOLLOW_UP_DELAY_MINUTES} minutes.` };
  }
  if (!subject || subject.length > 200 || !messageTemplate || messageTemplate.length > 10000) {
    return { error: "A subject and message template are required (up to 10,000 characters)." };
  }
  return {
    value: {
      enabled: payload.enabled === true,
      purpose,
      delayMinutes,
      subject,
      messageTemplate,
    },
  };
};

export const interpolateFollowUpTemplate = (template, variables) =>
  String(template || "").replace(/\{\{\s*([a-zA-Z]+)\s*\}\}/g, (token, key) =>
    Object.prototype.hasOwnProperty.call(variables, key)
      ? String(variables[key] ?? "").replace(/[\r\n]+/g, " ")
      : token);
