import { NextResponse } from "next/server";
import { createSessionForUser, defaultWorkspacePathForRole, profileNeedsCompletion, registerUser } from "@/lib/auth";
import type { Role } from "@/lib/domain";
import { ensureProfileForUser } from "@/lib/store";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as
      | {
          email?: string;
          password?: string;
          displayName?: string;
          role?: Role;
        }
      | null;

    if (!body?.email || !body.password || !body.displayName || !body.role) {
      return NextResponse.json(
        { error: "email、password、displayName、role 都是必填项。" },
        { status: 400 },
      );
    }

    if (body.role !== "junior" && body.role !== "senior") {
      return NextResponse.json({ error: "role 必须是 junior 或 senior。" }, { status: 400 });
    }

    const user = await registerUser({
      email: body.email,
      password: body.password,
      displayName: body.displayName,
      role: body.role,
    });

    await ensureProfileForUser(user);
    const session = await createSessionForUser(user);

    return NextResponse.json({
      ok: true,
      user: session.user,
      redirectTo: profileNeedsCompletion(user)
        ? "/workspace/studio/profile"
        : defaultWorkspacePathForRole(user.role),
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "注册失败，请稍后重试。" },
      { status: 400 },
    );
  }
}
