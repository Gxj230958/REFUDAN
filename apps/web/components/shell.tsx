import Link from "next/link";
import { LogOut } from "lucide-react";
import { ThemeToggle } from "./theme-toggle";
import { WorkspaceDock } from "./workspace-dock";
import { UserAvatarChip } from "./user-avatar-chip";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { Role, ViewerUser } from "@/lib/domain";
import { marketingNavItems } from "@/lib/navigation";

export function MarketingShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="marketing-shell">
      <div className="marketing-frame">
        <header className="shell-topbar">
          <div className="brand-lockup">
            <h1>REFUDAN</h1>
            <p>让经历先开口，让Agent先破冰</p>
          </div>
          <nav aria-label="官网导航" className="nav-row">
            {marketingNavItems.map((item) => (
              <Link className="nav-link" href={item.href} key={item.href}>
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="cta-row">
            <ThemeToggle />
            <Button asChild variant="outline">
              <Link href="/login">进入工作台</Link>
            </Button>
          </div>
        </header>
        {children}
      </div>
    </div>
  );
}

export function WorkspaceShell({
  viewer,
  viewerOptions,
  children,
}: {
  viewer: Pick<ViewerUser, "id" | "displayName" | "role" | "school" | "email">;
  viewerOptions?: ViewerUser[];
  children: React.ReactNode;
}) {
  void viewerOptions;
  const roleBadgeVariant = viewer.role === "admin" ? "outline" : viewer.role === "senior" ? "warning" : "default";
  const roleBadgeLabel = viewer.role === "admin" ? "管理员" : viewer.role === "senior" ? "学长" : "junior";
  return (
    <div className="workspace-shell">
      <div className="workspace-frame">
        <header className="shell-topbar">
          <div className="brand-lockup">
            <h1>REFUDAN</h1>
            <p>工作台</p>
          </div>
          <div className="cta-row items-center">
            <ThemeToggle />
            <div className="hidden items-center gap-2 sm:flex">
              <Badge variant={roleBadgeVariant}>{roleBadgeLabel}</Badge>
              {viewer.school ? <Badge variant="outline">{viewer.school}</Badge> : null}
            </div>
            <UserAvatarChip displayName={viewer.displayName} email={viewer.email} />
            <LogoutButton />
          </div>
        </header>
        {children}
        <WorkspaceDock role={viewer.role} />
      </div>
    </div>
  );
}

function LogoutButton() {
  return (
    <form
      action={async () => {
        "use server";
        const { clearCurrentSession } = await import("@/lib/auth");
        const { redirect } = await import("next/navigation");
        await clearCurrentSession();
        redirect("/login");
      }}
    >
      <Button type="submit" variant="outline">
        <LogOut className="h-4 w-4" />
        退出
      </Button>
    </form>
  );
}

export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="auth-shell">
      <div className="auth-frame">{children}</div>
    </div>
  );
}

export function roleLabel(role: Role) {
  if (role === "admin") return "管理员";
  if (role === "senior") return "学长";
  return "junior";
}
