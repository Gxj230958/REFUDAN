import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { WorkspaceShell } from "@/components/shell";
import { defaultWorkspacePathForRole, profileNeedsCompletion, requireCurrentUser } from "@/lib/auth";
import type { Role } from "@/lib/domain";

function routeAllowed(pathname: string, role: Role) {
  if (role === "admin") {
    return pathname === "/workspace" || pathname.startsWith("/workspace/admin");
  }
  if (pathname.startsWith("/workspace/studio")) return true;
  if (pathname === "/workspace") return true;
  if (pathname.startsWith("/workspace/a2a")) return true;
  if (role === "junior" && pathname.startsWith("/workspace/plaza")) return true;
  return false;
}

export default async function WorkspaceLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const viewer = await requireCurrentUser();
  const pathname = (await headers()).get("x-current-path") ?? "/workspace";

  if (profileNeedsCompletion(viewer) && !pathname.startsWith("/workspace/studio/profile")) {
    redirect("/workspace/studio/profile");
  }

  if (!routeAllowed(pathname, viewer.role)) {
    redirect(defaultWorkspacePathForRole(viewer.role));
  }

  return <WorkspaceShell viewer={viewer}>{children}</WorkspaceShell>;
}
