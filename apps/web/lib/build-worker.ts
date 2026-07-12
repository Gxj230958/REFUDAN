import { processBuildJob } from "./store";

const workerState = globalThis as typeof globalThis & {
  __refudanBuildQueue?: Promise<void>;
  __refudanScheduledJobs?: Set<string>;
};

function getScheduledJobs() {
  if (!workerState.__refudanScheduledJobs) {
    workerState.__refudanScheduledJobs = new Set<string>();
  }
  return workerState.__refudanScheduledJobs;
}

function scheduleQueue(task: () => Promise<void>) {
  const current = workerState.__refudanBuildQueue ?? Promise.resolve();
  workerState.__refudanBuildQueue = current
    .catch(() => {
      // keep the chain alive even if a previous task failed
    })
    .then(task);
}

export function enqueueBuildJob(jobId: string) {
  const scheduledJobs = getScheduledJobs();
  if (scheduledJobs.has(jobId)) return;
  scheduledJobs.add(jobId);

  scheduleQueue(async () => {
    try {
      await processBuildJob(jobId);
    } finally {
      scheduledJobs.delete(jobId);
    }
  });
}
