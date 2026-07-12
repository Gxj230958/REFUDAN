import { NextResponse } from "next/server";
import { buildSchoolMetrics } from "@/lib/store";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const scenario = url.searchParams.get("scenario");
  const scenarioFocus =
    scenario === "career" || scenario === "research" || scenario === "collaboration"
      ? scenario
      : "all";

  return NextResponse.json(await buildSchoolMetrics(scenarioFocus));
}
