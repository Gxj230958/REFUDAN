import { NextResponse } from "next/server";
import { advanceIcebreakerRound } from "@/lib/store";
import { apiErrorMessage } from "@/lib/api-errors";
import { resolveViewerId } from "@/lib/viewer";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const { sessionId } = await params;
  const body = (await request.json().catch(() => null)) as { viewerId?: string } | null;
  try {
    const session = await advanceIcebreakerRound({
      sessionId,
      viewerId: await resolveViewerId(body?.viewerId),
    });
    return NextResponse.json(session);
  } catch (error) {
    return NextResponse.json(
      { error: apiErrorMessage(error, "推进 A2A 破冰对话失败，请稍后重试。") },
      { status: 400 },
    );
  }
}
