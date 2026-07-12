import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { WorkspaceHero, WorkspaceMetricCard, WorkspaceMetricGrid, WorkspacePage, WorkspaceSectionHeading } from "@/components/workspace-page";
import { requireCurrentUser } from "@/lib/auth";
import { getBuildJobsForViewer, getProfileByUserId, getPublishReadinessForViewer } from "@/lib/store";

export default async function StudioOverviewPage() {
  const viewer = await requireCurrentUser();
  const profile = await getProfileByUserId(viewer.id);
  const jobs = await getBuildJobsForViewer(viewer.id);
  const readiness = await getPublishReadinessForViewer(viewer.id);
  const latestJob = jobs[0];

  return (
    <WorkspacePage>
      <WorkspaceHero
        actions={
          <>
            <Button asChild variant="outline">
              <Link href="/workspace/studio/profile">补充个人基础档案</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/workspace/studio/sources">管理来源授权</Link>
            </Button>
          </>
        }
        asideContent={
          <div className="space-y-3">
            <div className="rounded-[var(--radius)] border border-border p-4">
              <div className="text-sm text-muted-foreground">当前角色</div>
              <div className="mt-1 font-medium">{viewer.role === "senior" ? "学长" : "学弟/学妹"}</div>
            </div>
            <div className="rounded-[var(--radius)] border border-border p-4">
              <div className="text-sm text-muted-foreground">发布就绪度</div>
              <div className="mt-1 font-medium">{readiness?.summary ?? "待补全"}</div>
            </div>
            <div className="rounded-[var(--radius)] border border-border p-4">
              <div className="text-sm text-muted-foreground">最近构建任务</div>
              <div className="mt-1 font-medium">{latestJob ? latestJob.status : "暂无任务"}</div>
            </div>
          </div>
        }
        asideTitle="当前状态"
        eyebrow="Agent Studio"
        meta={
          <>
            <Badge variant="outline">完成度 {profile?.completion.total ?? 0}%</Badge>
            <Badge variant="outline">最近构建 {latestJob?.status ?? "none"}</Badge>
            <Badge variant="outline">就绪度 {readiness?.score ?? 0}</Badge>
          </>
        }
        title="构建你的 Agent分身"
      />

      <WorkspaceMetricGrid>
        <WorkspaceMetricCard label="Agent 完成度" value={`${profile?.completion.total ?? 0}%`} />
        <WorkspaceMetricCard label="就绪度评分" value={readiness?.score ?? 0} />
        <WorkspaceMetricCard label="最近构建任务" value={latestJob?.status ?? "暂无"} />
        <WorkspaceMetricCard label="待处理问题数" value={readiness?.issues.length ?? 0} />
      </WorkspaceMetricGrid>

      <div className="space-y-4">
        <WorkspaceSectionHeading title="建档路线图" />
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <Card>
            <CardHeader>
              <CardTitle>基础档案</CardTitle>
              <CardDescription>学校、专业、毕业年份、目标愿景。</CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild variant="outline">
                <Link href="/workspace/studio/profile">进入</Link>
              </Button>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>来源授权</CardTitle>
              <CardDescription>GitHub / 小红书 URL 与显式授权。</CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild variant="outline">
                <Link href="/workspace/studio/sources">进入</Link>
              </Button>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>构建任务</CardTitle>
              <CardDescription>构建社媒导入任务，查看是否成功抓取</CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild variant="outline">
                <Link href="/workspace/studio/builds">进入</Link>
              </Button>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>个性化调整</CardTitle>
              <CardDescription>个性化调整与隐私层级</CardDescription>
            </CardHeader>
            <CardContent className="cta-row">
              <Button asChild variant="outline">
                <Link href="/workspace/studio/persona">个性化</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/workspace/studio/privacy">隐私</Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </WorkspacePage>
  );
}
