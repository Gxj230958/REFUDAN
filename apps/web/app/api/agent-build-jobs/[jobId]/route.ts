import { NextResponse } from "next/server";
import { getBuildJobsForViewer, restoreBuildResult, retryFailedSourcesForBuildJob } from "@/lib/store";
import { apiErrorMessage } from "@/lib/api-errors";
import { resolveViewerId } from "@/lib/viewer";
import { enqueueBuildJob } from "@/lib/build-worker";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ jobId: string }> },
) {
  const { jobId } = await params;
  const url = new URL(request.url);
  const viewerId = await resolveViewerId(url.searchParams.get("viewerId") || undefined);
  const job = (await getBuildJobsForViewer(viewerId)).find((item) => item.id === jobId);
  if (!job) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }
  return NextResponse.json(job);
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ jobId: string }> },
) {
  const { jobId } = await params;
  const body = (await request.json().catch(() => null)) as
    | { action?: "retry_failed_sources" | "restore_result"; viewerId?: string }
    | null;

  try {
    const viewerId = await resolveViewerId(body?.viewerId);
    if (body?.action === "retry_failed_sources") {
      const job = await retryFailedSourcesForBuildJob({
        viewerId,
        jobId,
      });
      enqueueBuildJob(job.id);
      return NextResponse.json(job);
    }

    if (body?.action === "restore_result") {
      const profile = await restoreBuildResult({
        viewerId,
        jobId,
      });
      return NextResponse.json({
        ok: true,
        profile,
      });
    }

    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  } catch (error) {
    return NextResponse.json(
      { error: apiErrorMessage(error, "Failed to perform the build-job action.") },
      { status: 400 },
    );
  }
}
