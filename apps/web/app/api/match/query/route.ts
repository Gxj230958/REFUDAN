import { NextResponse } from "next/server";
import { getRecommendationsForViewer } from "@/lib/store";
import { resolveViewerId } from "@/lib/viewer";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as
    | { viewerId?: string; scenario?: "career" | "research" | "collaboration"; query?: string }
    | null;

  if (!body?.query) {
    return NextResponse.json({ error: "query is required" }, { status: 400 });
  }

  const recommendations = await getRecommendationsForViewer(
    await resolveViewerId(body?.viewerId),
    body.scenario || "career",
    body.query,
  );

  const laneGroups = {
    most_similar: [...recommendations].sort(
      (left, right) => right.breakdown.laneScores.most_similar - left.breakdown.laneScores.most_similar,
    ),
    branch_reference: [...recommendations].sort(
      (left, right) =>
        right.breakdown.laneScores.branch_reference - left.breakdown.laneScores.branch_reference,
    ),
    goal_reached: [...recommendations].sort(
      (left, right) => right.breakdown.laneScores.goal_reached - left.breakdown.laneScores.goal_reached,
    ),
  };

  return NextResponse.json({
    count: recommendations.length,
    recommendations,
    lanes: laneGroups,
  });
}
