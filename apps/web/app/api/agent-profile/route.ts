import { NextResponse } from "next/server";
import {
  getPrivacyVaultPreviewForViewer,
  getProfileByUserId,
  getProfileVersionsForViewer,
  restoreProfileVersion,
  updateAgentProfile,
} from "@/lib/store";
import { apiErrorMessage } from "@/lib/api-errors";
import { requireCurrentUser } from "@/lib/auth";

export async function PATCH(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as
      | {
          displayName?: string;
          email?: string;
          school?: string;
          major?: string;
          graduationYear?: number;
          summary?: string;
          privacyTier?: "public" | "handshake" | "handoff_only";
          targetVision?: string;
          bannedTopics?: string[];
          selfDescription?: string;
          publishAction?: "publish" | "unpublish";
          restoreVersionId?: string;
          personalityAxes?: {
            ambition: number;
            academicPractical: number;
            warmth: number;
            directness: number;
          };
        }
      | null;
    const viewer = await requireCurrentUser();
    const viewerId = viewer.id;
    if (body?.restoreVersionId) {
      const profile = await restoreProfileVersion({
        viewerId,
        versionId: body.restoreVersionId,
      });
      return NextResponse.json(profile);
    }
    const profile = await updateAgentProfile({
      viewerId,
      displayName: body?.displayName,
      email: body?.email,
      school: body?.school,
      major: body?.major,
      graduationYear: body?.graduationYear,
      summary: body?.summary,
      privacyTier: body?.privacyTier,
      targetVision: body?.targetVision,
      bannedTopics: body?.bannedTopics,
      selfDescription:
        typeof body?.selfDescription === "string" ? body.selfDescription.slice(0, 200) : undefined,
      publishAction: body?.publishAction,
      personalityAxes: body?.personalityAxes,
    });
    return NextResponse.json(profile);
  } catch (error) {
    return NextResponse.json(
      { error: apiErrorMessage(error, "Failed to update the agent profile.") },
      { status: 400 },
    );
  }
}

export async function GET() {
  const viewer = await requireCurrentUser();
  const viewerId = viewer.id;
  const profile = await getProfileByUserId(viewerId);
  return NextResponse.json({
    profile,
    versions: await getProfileVersionsForViewer(viewerId),
    privacyVaultPreview: await getPrivacyVaultPreviewForViewer(viewerId),
  });
}
