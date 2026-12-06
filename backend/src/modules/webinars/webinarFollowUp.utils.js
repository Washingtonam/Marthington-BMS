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
export const MAX_FOLLOW_UP_STEPS = 12;

export const getSequenceSteps = (sequence) => (
  Array.isArray(sequence?.steps) && sequence.steps.length
    ? sequence.steps
    : [{
        stepId: "legacy",
        delayMinutes: sequence?.delayMinutes ?? 60,
        subject: sequence?.subject || "",
        messageTemplate: sequence?.messageTemplate || "",
      }]
);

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
  const rawSteps = Array.isArray(payload.steps)
    ? payload.steps
    : [{
        stepId: "legacy",
        delayMinutes: payload.delayMinutes,
        subject: payload.subject,
        messageTemplate: payload.messageTemplate,
      }];
  if (!FOLLOW_UP_SEGMENTS.includes(segment)) {
    return { error: "Choose a valid attendee segment." };
  }
  if (segment === "paid" && purpose !== "operational") {
    return { error: "Paid follow-ups must be operational messages, not promotional sales emails." };
  }
  if (segment !== "paid" && purpose !== "promotional") {
    return { error: "Operational follow-ups are limited to paid attendees." };
  }
  if (!rawSteps.length || rawSteps.length > MAX_FOLLOW_UP_STEPS) {
    return { error: `A sequence must contain between 1 and ${MAX_FOLLOW_UP_STEPS} steps.` };
  }
  const seenStepIds = new Set();
  let totalDelay = 0;
  const steps = [];
  for (const [index, rawStep] of rawSteps.entries()) {
    const stepId = typeof rawStep.stepId === "string" ? rawStep.stepId.trim() : `step-${index + 1}`;
    const delayMinutes = Number(rawStep.delayMinutes);
    const subject = typeof rawStep.subject === "string" ? rawStep.subject.trim() : "";
    const messageTemplate = typeof rawStep.messageTemplate === "string"
      ? rawStep.messageTemplate.trim()
      : "";
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(stepId) || seenStepIds.has(stepId)) {
      return { error: "Each sequence step needs a unique valid step ID." };
    }
    if (!Number.isInteger(delayMinutes) || delayMinutes < 0 || delayMinutes > MAX_FOLLOW_UP_DELAY_MINUTES) {
      return { error: `Each delay must be between 0 and ${MAX_FOLLOW_UP_DELAY_MINUTES} minutes.` };
    }
    totalDelay += delayMinutes;
    if (totalDelay > MAX_FOLLOW_UP_DELAY_MINUTES) {
      return { error: `The combined sequence delay cannot exceed ${MAX_FOLLOW_UP_DELAY_MINUTES} minutes.` };
    }
    if (!subject || subject.length > 200 || !messageTemplate || messageTemplate.length > 10000) {
      return { error: "Every step needs a subject and message template (up to 10,000 characters)." };
    }
    seenStepIds.add(stepId);
    steps.push({ stepId, delayMinutes, subject, messageTemplate });
  }
  const firstStep = steps[0];
  return {
    value: {
      enabled: payload.enabled === true,
      purpose,
      deliveryMode: payload.deliveryMode === "manual_review" ? "manual_review" : "automatic",
      steps,
      delayMinutes: firstStep.delayMinutes,
      subject: firstStep.subject,
      messageTemplate: firstStep.messageTemplate,
    },
  };
};

export const interpolateFollowUpTemplate = (template, variables) =>
  String(template || "").replace(/\{\{\s*([a-zA-Z]+)\s*\}\}/g, (token, key) =>
    Object.prototype.hasOwnProperty.call(variables, key)
      ? String(variables[key] ?? "").replace(/[\r\n]+/g, " ")
      : token);
