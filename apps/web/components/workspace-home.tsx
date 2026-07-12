import Link from "next/link";
import { redirect } from "next/navigation";
import { getEffectiveSincereCredits, getProfileByUserId } from "@/lib/store";
import { requireCurrentUser } from "@/lib/auth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { WorkspaceHero, WorkspaceMetricCard, WorkspaceMetricGrid, WorkspacePage } from "./workspace-page";

function privacyLabel(tier: "public" | "handshake" | "handoff_only") {
  if (tier === "public") return "公开层";
  if (tier === "handshake") return "握手层";
  return "引荐后解锁";
}

export async function WorkspaceHomeContent() {
  const viewer = await requireCurrentUser();
  if (viewer.role === "admin") {
    redirect("/workspace/admin/school-metrics");
  }
  const profile = await getProfileByUserId(viewer.id);
  const effectiveSincereCredits = await getEffectiveSincereCredits(viewer.id);

  return { viewer, profile, effectiveSincereCredits };
}

export function WorkspaceHomeSections({
  viewer,
  profile,
  effectiveSincereCredits,
}: Awaited<ReturnType<typeof WorkspaceHomeContent>>) {
  const isJunior = viewer.role === "junior";
  const published = Boolean(profile?.publishedAt) && !profile?.unpublishedAt;
  const agentStatus = !profile
    ? "待建档"
    : viewer.role === "senior"
      ? published
        ? "已发布"
        : "未发布"
      : (profile.completion.total ?? 0) >= 60
        ? "可用"
        : "待完善";

  return (
    <WorkspacePage>
      <WorkspaceHero
        title={`欢迎回来，${viewer.displayName}`}
        meta={<Badge variant={viewer.role === "senior" ? "warning" : "default"}>{isJunior ? "junior" : "学长"}</Badge>}
        actions={
          <>
            <Button asChild variant="outline">
              <Link href="/workspace/studio">进入 Agent Studio</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={isJunior ? "/workspace/plaza" : "/workspace/a2a"}>
                {isJunior ? "打开 Agent 广场" : "打开 A2A 中心"}
              </Link>
            </Button>
          </>
        }
      />

      <WorkspaceMetricGrid>
        <WorkspaceMetricCard label="Agent 完成度" value={`${profile?.completion.total ?? 0}%`} />
        <WorkspaceMetricCard label="权限层级" value={profile ? privacyLabel(profile.privacyTier) : "—"} />
        <WorkspaceMetricCard label="Agent 状态" value={agentStatus} />
        <WorkspaceMetricCard
          label={isJunior ? "今日积分" : "累计导师积分"}
          value={isJunior ? effectiveSincereCredits : (profile?.mentorCredits ?? 0)}
        />
      </WorkspaceMetricGrid>
    </WorkspacePage>
  );
}
