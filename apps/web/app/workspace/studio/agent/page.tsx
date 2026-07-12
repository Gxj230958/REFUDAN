import Link from "next/link";
import { AgentRegenerateButton } from "@/components/agent-manage-actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { WorkspaceHero, WorkspaceMetricCard, WorkspaceMetricGrid, WorkspacePage } from "@/components/workspace-page";
import { requireCurrentUser } from "@/lib/auth";
import { getProfileByUserId } from "@/lib/store";

function privacyLabel(tier: "public" | "handshake" | "handoff_only") {
  if (tier === "public") return "公开层";
  if (tier === "handshake") return "握手层";
  return "引荐后解锁";
}

export const metadata = {
  title: "REFUDAN｜Agent 管理",
};

export default async function StudioAgentPage() {
  const viewer = await requireCurrentUser();
  const profile = await getProfileByUserId(viewer.id);
  if (!profile) return null;

  const tags = [
    ...profile.skillGraph.map((node) => node.label),
    ...profile.badges,
  ].filter(Boolean);
  const uniqueTags = [...new Set(tags)];
  const published = Boolean(profile.publishedAt) && !profile.unpublishedAt;

  return (
    <WorkspacePage>
      <WorkspaceHero
        eyebrow="Agent 管理"
        meta={
          <>
            <Badge variant={published ? "success" : "outline"}>
              {viewer.role === "senior" ? (published ? "已发布" : "未发布") : published ? "已定稿" : "待发布"}
            </Badge>
            <Badge variant="outline">{privacyLabel(profile.privacyTier)}</Badge>
          </>
        }
        title={`${profile.displayName} 的 Agent`}
        actions={
          <>
            <Button asChild variant="outline">
              <Link href="/workspace/studio/sources">编辑来源并重新导入</Link>
            </Button>
          </>
        }
      />

      <WorkspaceMetricGrid>
        <WorkspaceMetricCard label="完成度" value={`${profile.completion.total}%`} />
        <WorkspaceMetricCard label="权限层级" value={privacyLabel(profile.privacyTier)} />
        <WorkspaceMetricCard label="证据条数" value={profile.evidence.length} />
        <WorkspaceMetricCard label="标签数" value={uniqueTags.length} />
      </WorkspaceMetricGrid>

      <Card>
        <CardHeader>
          <CardTitle>个性化标签</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {profile.selfDescription ? (
            <div className="rounded-[var(--radius)] border border-border p-4 text-sm text-muted-foreground">
              {profile.selfDescription}
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {uniqueTags.length ? (
              uniqueTags.map((tag) => (
                <Badge key={tag} variant="outline">
                  {tag}
                </Badge>
              ))
            ) : (
              <p className="text-sm text-muted-foreground">还没有标签，先完成一次建档生成 Agent。</p>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>重新生成</CardTitle>
        </CardHeader>
        <CardContent>
          <AgentRegenerateButton
            buildInput={{
              school: profile.school,
              major: profile.major,
              goal: profile.goal,
              targetVision: profile.targetVision || profile.goal,
            }}
          />
        </CardContent>
      </Card>
    </WorkspacePage>
  );
}
