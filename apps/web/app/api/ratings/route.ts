import { NextResponse } from "next/server";
import { addRatingV2 } from "@/lib/store";
import { apiErrorMessage } from "@/lib/api-errors";
import { resolveViewerId } from "@/lib/viewer";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as
    | {
        viewerId?: string;
        sessionId?: string;
        score?: number;
        note?: string;
      }
    | null;
  if (!body?.sessionId || !body?.score) {
    return NextResponse.json(
      { error: "sessionId and score are required" },
      { status: 400 },
    );
  }
  try {
    const rating = await addRatingV2({
      sessionId: body.sessionId,
      viewerId: await resolveViewerId(body.viewerId),
      score: body.score,
      note: body.note || "",
    });
    return NextResponse.json(rating);
  } catch (error) {
    return NextResponse.json(
      { error: apiErrorMessage(error, "Failed to submit rating.") },
      { status: 400 },
    );
  }
}
