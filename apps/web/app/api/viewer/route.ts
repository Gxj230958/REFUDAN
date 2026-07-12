import { NextResponse } from "next/server";
import { getCurrentSession } from "@/lib/auth";

export async function GET() {
  const session = await getCurrentSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  return NextResponse.json({
    viewerId: session.user.id,
    viewer: session.user,
  });
}

export async function POST() {
  return NextResponse.json(
    { error: "Viewer switching has been removed. Please use /login or /register." },
    { status: 410 },
  );
}
