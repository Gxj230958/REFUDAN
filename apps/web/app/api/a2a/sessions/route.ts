import { NextResponse } from "next/server";
import { createSessions, getSessionsForViewer } from "@/lib/store";
import { apiErrorMessage } from "@/lib/api-errors";
import { resolveViewerId } from "@/lib/viewer";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const viewerId = await resolveViewerId(url.searchParams.get("viewerId") || undefined);

  return NextResponse.json({
    sessions: await getSessionsForViewer(viewerId),
  });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as
    | {
        viewerId?: string;
        seniorIds?: string[];
        query?: string;
        scenario?: "career" | "research" | "collaboration";
        sincerityNote?: string;
        qualificationAnswer?: string;
        exchangeOffer?: string;
      }
    | null;

  if (
    !body?.seniorIds?.length ||
    !body.query ||
    !body.sincerityNote ||
    !body.qualificationAnswer ||
    !body.exchangeOffer
  ) {
    return NextResponse.json(
      { error: "seniorIds, query, sincerityNote, qualificationAnswer, and exchangeOffer are required" },
      { status: 400 },
    );
  }

  try {
    const result = await createSessions({
      viewerId: await resolveViewerId(body.viewerId),
      seniorIds: body.seniorIds,
      query: body.query,
      scenario: body.scenario || "career",
      sincerityNote: body.sincerityNote,
      qualificationAnswer: body.qualificationAnswer,
      exchangeOffer: body.exchangeOffer,
    });

    return NextResponse.json({
      created: result.createdCount,
      reused: result.reusedCount,
      remainingSincereCredits: result.remainingSincereCredits,
      sessions: result.sessions,
    });
  } catch (error) {
    return NextResponse.json(
      { error: apiErrorMessage(error, "Failed to create A2A sessions.") },
      { status: 400 },
    );
  }
}
