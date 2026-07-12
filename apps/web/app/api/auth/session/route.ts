import { NextResponse } from "next/server";
import { getCurrentSession, profileNeedsCompletion } from "@/lib/auth";

export async function GET() {
  const session = await getCurrentSession();
  if (!session) {
    return NextResponse.json({ authenticated: false, user: null }, { status: 401 });
  }

  return NextResponse.json({
    authenticated: true,
    user: session.user,
    expiresAt: session.expiresAt,
    profileNeedsCompletion: profileNeedsCompletion(session.user),
  });
}
