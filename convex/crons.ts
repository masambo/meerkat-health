import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.daily(
  "queue overdue balance reminders",
  { hourUTC: 6, minuteUTC: 0 },
  internal.messages.queueOverdueReminders,
);

// 15:00 UTC is 17:00 in Windhoek: queue tomorrow's appointment reminders.
crons.daily(
  "queue appointment reminders",
  { hourUTC: 15, minuteUTC: 0 },
  internal.diary.queueReminders,
);

export default crons;
