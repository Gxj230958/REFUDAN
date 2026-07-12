import { NextResponse } from "next/server";
import { createBuildJob, getBuildJobsForViewer, rebuildAgentFromVault } from "@/lib/store";
import { apiErrorMessage } from "@/lib/api-errors";
import { enqueueBuildJob } from "@/lib/build-worker";
import { resolveViewerId } from "@/lib/viewer";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const viewerId = await resolveViewerId(url.searchParams.get("viewerId") || undefined);

  return NextResponse.json({
    jobs: await getBuildJobsForViewer(viewerId),
  });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as
    | {
        viewerId?: string;
        school?: string;
        major?: string;
        goal?: string;
        targetVision?: string;
        githubUrl?: string;
        xhsUrl?: string;
        githubConsent?: boolean;
        xhsConsent?: boolean;
        collectionConsent?: boolean;
        consentVersion?: string;
        consentRecordedAt?: string;
        rebuildFromVault?: boolean;
        bannedTopics?: string[];
        personalityAxes?: {
          ambition: number;
          academicPractical: number;
          warmth: number;
          directness: number;
        };
      }
    | null;

  if (body?.rebuildFromVault) {
    try {
      const viewerId = await resolveViewerId(body.viewerId);
      const job = await rebuildAgentFromVault({
        viewerId,
        school: body.school,
        major: body.major,
        goal: body.goal,
        targetVision: body.targetVision,
      });
      enqueueBuildJob(job.id);
      return NextResponse.json(job);
    } catch (error) {
      return NextResponse.json(
        { error: apiErrorMessage(error, "Failed to rebuild agent from Source Vault.") },
        { status: 400 },
      );
    }
  }

  if (!body?.school || !body.major || !body.goal) {
    return NextResponse.json({ error: "school, major and goal are required" }, { status: 400 });
  }
  if (!body.collectionConsent) {
    return NextResponse.json(
      { error: "Explicit collection consent is required before building an agent." },
      { status: 400 },
    );
  }

  const githubUrl = body.githubUrl?.trim() || "";
  const xhsUrl = body.xhsUrl?.trim() || "";
  const authorizedGithubUrl = githubUrl && body.githubConsent ? githubUrl : "";
  const authorizedXhsUrl = xhsUrl && body.xhsConsent ? xhsUrl : "";

  if ((githubUrl && !body.githubConsent) || (xhsUrl && !body.xhsConsent)) {
    return NextResponse.json(
      { error: "Every submitted source URL must have a matching explicit authorization." },
      { status: 400 },
    );
  }
  if (!authorizedGithubUrl && !authorizedXhsUrl) {
    return NextResponse.json(
      { error: "Submit at least one authorized GitHub or Xiaohongshu source." },
      { status: 400 },
    );
  }

  try {
    const job = await createBuildJob({
      viewerId: await resolveViewerId(body.viewerId),
      school: body.school,
      major: body.major,
      goal: body.goal,
      targetVision: body.targetVision || body.goal,
      githubUrl: authorizedGithubUrl,
      xhsUrl: authorizedXhsUrl,
      collectionConsent: true,
      consentVersion: body.consentVersion,
      consentRecordedAt: body.consentRecordedAt,
      bannedTopics: body.bannedTopics || [],
      personalityAxes: body.personalityAxes || {
        ambition: 70,
        academicPractical: 55,
        warmth: 65,
        directness: 55,
      },
    });

    enqueueBuildJob(job.id);

    return NextResponse.json(job);
  } catch (error) {
    return NextResponse.json(
      { error: apiErrorMessage(error, "Failed to create build job.") },
      { status: 400 },
    );
  }
}
