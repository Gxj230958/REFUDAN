import { NextResponse } from "next/server";
import { deleteSession } from "@/lib/store";
import { apiErrorMessage } from "@/lib/api-errors";
import { resolveViewerId } from "@/lib/viewer";

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const { sessionId } = await params;
  const body = (await request.json().catch(() => null)) as { viewerId?: string } | null;
  try {
    const result = await deleteSession({
      sessionId,
      viewerId: await resolveViewerId(body?.viewerId),
    });
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: apiErrorMessage(error, "删除 A2A 对话失败，请稍后重试。") },
      { status: 400 },
    );
  }
}
