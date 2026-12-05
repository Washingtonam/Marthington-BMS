import cron from "node-cron";
import { runWebinarFollowUpBatch } from "../modules/webinars/webinarFollowUp.service.js";

export const runDueWebinarFollowUps = (now = new Date()) => runWebinarFollowUpBatch(now);

export const startWebinarFollowUpCron = () => {
  cron.schedule("* * * * *", async () => {
    try {
      const result = await runDueWebinarFollowUps();
      if (result.attempted || result.scheduled) {
        console.log(
          `Webinar follow-up job: ${result.scheduled} queued, ${result.delivered} sent, ${result.attempted} attempted`
        );
      }
    } catch (error) {
      console.error("Webinar follow-up job failed:", error.message);
    }
  });
  console.log("Webinar follow-up scheduler started (every minute)");
};

export default startWebinarFollowUpCron;
