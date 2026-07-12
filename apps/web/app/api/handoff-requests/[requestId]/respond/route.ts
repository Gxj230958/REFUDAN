import { NextResponse } from "next/server";
import { respondToHandoffRequestV2 } from "@/lib/store";
import { apiErrorMessage } from "@/lib/api-errors";
import { resolveViewerId } from "@/lib/viewer";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ requestId: string }> },
) {
  const { requestId } = await params;
  const body = (await request.json().catch(() => null)) as
    | { viewerId?: string; status?: "approved" | "rejected"; responseNote?: string }
    | null;
  if (!body?.status) {
    return NextResponse.json({ error: "status is required" }, { status: 400 });
  }
  try {
    const updated = await respondToHandoffRequestV2({
      requestId,
      viewerId: await resolveViewerId(body.viewerId),
      status: body.status,
      responseNote: body.responseNote,
    });
    return NextResponse.json(updated);
  } catch (error) {
    return NextResponse.json(
      { error: apiErrorMessage(error, "Failed to respond to handoff request.") },
      { status: 400 },
    );
  }
}
