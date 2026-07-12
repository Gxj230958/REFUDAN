import { NextResponse } from "next/server";
import { sendJuniorMessage } from "@/lib/store";
import { apiErrorMessage } from "@/lib/api-errors";
import { resolveViewerId } from "@/lib/viewer";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  const { sessionId } = await params;
  const body = (await request.json().catch(() => null)) as
    | { content?: string; viewerId?: string }
    | null;

  if (!body?.content?.trim()) {
    return NextResponse.json({ error: "消息内容不能为空。" }, { status: 400 });
  }

  try {
    const session = await sendJuniorMessage({
      sessionId,
      viewerId: await resolveViewerId(body.viewerId),
      content: body.content,
    });
    return NextResponse.json(session);
  } catch (error) {
    return NextResponse.json(
      { error: apiErrorMessage(error, "发送消息失败，请稍后重试。") },
      { status: 400 },
    );
  }
}
