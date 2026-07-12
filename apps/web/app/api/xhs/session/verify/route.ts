import { NextResponse } from "next/server";
import { verifyXhsLoginSession } from "@/lib/collector-bridge";
import { requireCurrentUser } from "@/lib/auth";

export async function POST() {
  await requireCurrentUser();

  const result = await verifyXhsLoginSession();
  return NextResponse.json(result, {
    status: result.ok ? 200 : 400,
  });
}
