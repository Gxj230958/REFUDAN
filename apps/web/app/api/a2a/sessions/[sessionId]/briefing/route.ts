import { NextResponse } from "next/server";
import { apiErrorMessage } from "@/lib/api-errors";
import { getHandoffBriefingSnapshot } from "@/lib/store";
import { resolveViewerId } from "@/lib/viewer";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const { sessionId } = await params;
  const url = new URL(request.url);
  const focus = url.searchParams.get("focus");

  if (focus && focus !== "junior" && focus !== "senior") {
    return NextResponse.json({ error: "focus must be junior or senior" }, { status: 400 });
  }

  try {
    const snapshot = await getHandoffBriefingSnapshot({
      sessionId,
      viewerId: await resolveViewerId(url.searchParams.get("viewerId") || undefined),
      focusProfile: focus === "junior" ? "junior" : "senior",
    });

    if (!snapshot) {
      return NextResponse.json({ error: "A2A session briefing not found." }, { status: 404 });
    }

    return NextResponse.json(snapshot);
  } catch (error) {
    return NextResponse.json(
      { error: apiErrorMessage(error, "Failed to load the handoff briefing.") },
      { status: 400 },
    );
  }
}
