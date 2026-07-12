import { NextResponse } from "next/server";
import { createSessionForUser, defaultWorkspacePathForRole, loginUser, profileNeedsCompletion } from "@/lib/auth";
import { ensureProfileForUser } from "@/lib/store";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as
      | {
          email?: string;
          password?: string;
        }
      | null;

    if (!body?.email || !body.password) {
      return NextResponse.json({ error: "email 和 password 都是必填项。" }, { status: 400 });
    }

    const user = await loginUser({
      email: body.email,
      password: body.password,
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
      { error: error instanceof Error ? error.message : "登录失败，请稍后重试。" },
      { status: 400 },
    );
  }
}
