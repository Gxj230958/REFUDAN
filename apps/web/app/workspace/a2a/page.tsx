import Link from "next/link";
import { redirect } from "next/navigation";
import { HandoffResponseForm } from "@/components/a2a-controls";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { WorkspaceHero, WorkspaceMetricCard, WorkspaceMetricGrid, WorkspacePage } from "@/components/workspace-page";
import { requireCurrentUser } from "@/lib/auth";
import {
  getHandoffRequestsForSenior,
  getSeniorDashboardSnapshot,
  getSessionsForViewer,
} from "@/lib/store";

function formatDateTime(value?: string) {
  return value ? value.slice(0, 16).replace("T", " ") : "—";
}

function requestStatusLabel(status: "pending" | "approved" | "rejected") {
  if (status === "pending") return "待审批";
  if (status === "approved") return "已批准";
  return "已拒绝";
}

async function SeniorDashboard({ viewerId }: { viewerId: string }) {
  const snapshot = await getSeniorDashboardSnapshot(viewerId);
  const requests = await getHandoffRequestsForSenior(viewerId);
  const pending = requests.filter((item) => item.status === "pending");
  const handled = requests
    .filter((item) => item.status !== "pending")
    .sort((a, b) => (b.respondedAt ?? b.requestedAt).localeCompare(a.respondedAt ?? a.requestedAt))
    .slice(0, 8);

  if (!snapshot) {
    return (
      <WorkspacePage>
        <WorkspaceHero eyebrow="A2A 中心" title="你的 Agent 还没有可展示的数据" />
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            先在 Agent Studio 完成建档与发布，学弟发起 A2A 后，这里会显示你的 Agent 被询问情况与状态数据。
          </CardContent>
        </Card>
      </WorkspacePage>
    );
  }

  return (
    <WorkspacePage>
      <WorkspaceHero
        eyebrow="A2A 中心"
        title="我的 Agent 被询问情况"
        meta={
          <>
            <Badge variant={snapshot.published ? "success" : "outline"}>
              {snapshot.published ? "已发布" : "未发布"}
            </Badge>
            <Badge variant="outline">完成度 {snapshot.completionTotal}%</Badge>
            <Badge variant="outline">评分 {snapshot.ratingAverage.toFixed(1)}（{snapshot.ratingCount}）</Badge>
          </>
        }
      />

      <WorkspaceMetricGrid>
        <WorkspaceMetricCard label="累计被发起会话" value={snapshot.totalSessions} />
        <WorkspaceMetricCard label="待审批请求" value={snapshot.pendingRequests} />
        <WorkspaceMetricCard label="真人引荐批准率" value={`${snapshot.approvalRate}%`} />
        <WorkspaceMetricCard label="平均诚意分" value={snapshot.averageProofScore} />
      </WorkspaceMetricGrid>

      <div className="grid gap-5 xl:grid-cols-[1fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Agent 状态数据</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <div className="text-muted-foreground">进行中会话</div>
              <div className="mt-1 font-medium">{snapshot.activeSessions}</div>
            </div>
            <div>
              <div className="text-muted-foreground">已批准 / 已拒绝</div>
              <div className="mt-1 font-medium">
                {snapshot.approvedRequests} / {snapshot.rejectedRequests}
              </div>
            </div>
            <div>
              <div className="text-muted-foreground">平均礼貌度</div>
              <div className="mt-1 font-medium">{snapshot.averagePolitenessScore}</div>
            </div>
            <div>
              <div className="text-muted-foreground">平均对等度</div>
              <div className="mt-1 font-medium">{snapshot.averageReciprocityScore}</div>
            </div>
            <div>
              <div className="text-muted-foreground">平均响应时长</div>
              <div className="mt-1 font-medium">{snapshot.averageResponseHours} 小时</div>
            </div>
            <div>
              <div className="text-muted-foreground">累计导师积分</div>
              <div className="mt-1 font-medium">{snapshot.mentorCredits}</div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>热门被问主题</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {snapshot.topIncomingTopics.length ? (
              snapshot.topIncomingTopics.map((topic) => (
                <div className="flex items-center justify-between text-sm" key={topic.label}>
                  <span>{topic.label}</span>
                  <Badge variant="outline">{topic.count}</Badge>
                </div>
              ))
            ) : (
              <p className="text-sm text-muted-foreground">还没有足够的被问数据。</p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>待处理真人沟通请求（{pending.length}）</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {pending.length === 0 ? (
            <p className="text-sm text-muted-foreground">当前没有待审批请求。</p>
          ) : (
            pending.map((request) => (
              <div className="rounded-[var(--radius)] border border-border p-4" key={request.id}>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">{requestStatusLabel(request.status)}</Badge>
                  <Badge variant="outline">{formatDateTime(request.requestedAt)}</Badge>
                </div>
                <p className="mt-3 text-sm leading-6 text-muted-foreground">{request.note}</p>
                <div className="mt-3">
                  <Button asChild variant="outline">
                    <Link href={`/workspace/a2a/${request.sessionId}`}>查看会话</Link>
                  </Button>
                </div>
                <div className="mt-4">
                  <HandoffResponseForm requestId={request.id} />
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {handled.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>历史请求</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {handled.map((request) => (
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm" key={request.id}>
                <span className="text-muted-foreground">{formatDateTime(request.respondedAt ?? request.requestedAt)}</span>
                <div className="flex items-center gap-2">
                  <Badge variant="outline">{requestStatusLabel(request.status)}</Badge>
                  <Link className="nav-link" href={`/workspace/a2a/${request.sessionId}`}>
                    查看会话
                  </Link>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </WorkspacePage>
  );
}

export default async function WorkspaceA2APage() {
  const viewer = await requireCurrentUser();

  if (viewer.role === "senior") {
    return <SeniorDashboard viewerId={viewer.id} />;
  }

  // Junior: open the most recent conversation (three-column chat lives there).
  const sessions = [...(await getSessionsForViewer(viewer.id))].sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt),
  );
  if (sessions.length > 0) {
    redirect(`/workspace/a2a/${sessions[0].id}`);
  }

  return (
    <WorkspacePage>
      <WorkspaceHero eyebrow="A2A 中心" title="当前还没有 A2A 会话" />
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-4 p-6">
          <p className="text-sm text-muted-foreground">
            先到 Agent 广场按你的问题筛选合适的学长，发起第一批 A2A 后即可在这里进入对话。
          </p>
          <Button asChild>
            <Link href="/workspace/plaza">打开 Agent 广场</Link>
          </Button>
        </CardContent>
      </Card>
    </WorkspacePage>
  );
}
