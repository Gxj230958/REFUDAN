import { NextResponse } from "next/server";
import { getAuditCenterSnapshot } from "@/lib/store";
import type { AuditEventType } from "@/lib/domain";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const severity = searchParams.get("severity") ?? "all";
  const eventType = searchParams.get("eventType") ?? "all";
  const keyword = searchParams.get("keyword") ?? undefined;
  const actorId = searchParams.get("actorId") ?? undefined;
  const subjectUserId = searchParams.get("subjectUserId") ?? undefined;
  const relatedId = searchParams.get("relatedId") ?? undefined;
  const limit = Number(searchParams.get("limit") ?? "80");

  return NextResponse.json(
    await getAuditCenterSnapshot({
      severity: severity as "all" | "info" | "warning" | "risk",
      eventType: eventType as AuditEventType | "all",
      keyword,
      actorId,
      subjectUserId,
      relatedId,
      limit,
    }),
  );
}
