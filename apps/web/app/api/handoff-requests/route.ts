import { NextResponse } from "next/server";
import { createHandoffRequest } from "@/lib/store";
import { apiErrorMessage } from "@/lib/api-errors";
import { resolveViewerId } from "@/lib/viewer";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as
    | { viewerId?: string; sessionId?: string; note?: string }
    | null;
  if (!body?.sessionId) {
    return NextResponse.json({ error: "sessionId is required" }, { status: 400 });
  }
  try {
    const created = await createHandoffRequest({
      sessionId: body.sessionId,
      viewerId: await resolveViewerId(body.viewerId),
      note: body.note,
    });
    return NextResponse.json(created);
  } catch (error) {
    return NextResponse.json(
      { error: apiErrorMessage(error, "Failed to create handoff request.") },
      { status: 400 },
    );
  }
}
