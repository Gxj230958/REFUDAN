import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { WorkspaceHero, WorkspaceMetricCard, WorkspaceMetricGrid, WorkspacePage, WorkspaceSectionHeading } from "@/components/workspace-page";
import { requireRole } from "@/lib/auth";
import type { AuditEventType } from "@/lib/domain";
import { getAuditCenterSnapshot } from "@/lib/store";

const eventTypeOptions = [
  "all",
  "viewer.switched",
  "source.saved",
  "build.created",
  "build.rebuilt",
  "build.completed",
  "build.failed",
  "profile.updated",
  "match.queried",
  "a2a.created",
  "a2a.advanced",
  "a2a.deleted",
  "handoff.requested",
  "handoff.responded",
  "rating.submitted",
  "seed.imported",
  "store.reset",
] as const;

function readParam(value: string | string[] | undefined, fallback = "") {
  return typeof value === "string" ? value : fallback;
}

function buildQuery(input: {
  severity?: string;
  eventType?: string;
  keyword?: string;
  actorId?: string;
  subjectUserId?: string;
  relatedId?: string;
}) {
  const params = new URLSearchParams();
  if (input.severity && input.severity !== "all") params.set("severity", input.severity);
  if (input.eventType && input.eventType !== "all") params.set("eventType", input.eventType);
  if (input.keyword?.trim()) params.set("keyword", input.keyword.trim());
  if (input.actorId?.trim()) params.set("actorId", input.actorId.trim());
  if (input.subjectUserId?.trim()) params.set("subjectUserId", input.subjectUserId.trim());
  if (input.relatedId?.trim()) params.set("relatedId", input.relatedId.trim());
  const query = params.toString();
  return query ? `/workspace/admin/audit-center?${query}` : "/workspace/admin/audit-center";
}

export default async function WorkspaceAuditCenterPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("admin");
  const params = await searchParams;

  const severity = readParam(params.severity, "all");
  const eventType = readParam(params.eventType, "all");
  const keyword = readParam(params.keyword);
  const actorId = readParam(params.actorId);
  const subjectUserId = readParam(params.subjectUserId);
  const relatedId = readParam(params.relatedId);

  const snapshot = await getAuditCenterSnapshot({
    severity: severity as "all" | "info" | "warning" | "risk",
    eventType: eventType as AuditEventType | "all",
    keyword,
    actorId,
    subjectUserId,
    relatedId,
    limit: 120,
  });

  const activeFilterCount = [
    severity !== "all",
    eventType !== "all",
    Boolean(keyword.trim()),
    Boolean(actorId.trim()),
    Boolean(subjectUserId.trim()),
    Boolean(relatedId.trim()),
  ].filter(Boolean).length;

  return (
    <WorkspacePage>
      <WorkspaceHero
        actions={
          <>
            <Button asChild variant="outline">
              <Link href="/workspace/admin/school-metrics">返回学校统计</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/workspace">返回工作台首页</Link>
            </Button>
          </>
        }
        asideContent={
          <div className="space-y-3">
            <div className="rounded-[var(--radius)] border border-border p-4">
              <div className="text-sm text-muted-foreground">当前筛选数</div>
              <div className="mt-1 font-medium">{activeFilterCount === 0 ? "无" : `${activeFilterCount} 个`}</div>
            </div>
            <div className="rounded-[var(--radius)] border border-border p-4">
              <div className="text-sm text-muted-foreground">严重等级</div>
              <div className="mt-1 font-medium">{severity}</div>
            </div>
            <div className="rounded-[var(--radius)] border border-border p-4">
              <div className="text-sm text-muted-foreground">事件类型</div>
              <div className="mt-1 font-medium">{eventType}</div>
            </div>
          </div>
        }
        asideDescription="筛选器用于聚焦失败链路、异常外联或单个实体的完整审计轨迹。"
        asideTitle="当前过滤视角"
        description="审计中心聚合建档、匹配、A2A、真人引荐与种子导入等系统事件，用于定位故障、复核风控模式和追踪关键链路的执行质量。"
        eyebrow="Audit Center"
        meta={
          <>
            <Badge variant="outline">总事件 {snapshot.totalEvents}</Badge>
            <Badge variant="outline">命中 {snapshot.matchedEvents}</Badge>
            <Badge variant="outline">风险 {snapshot.riskEvents}</Badge>
            <Badge variant="outline">近 24 小时 {snapshot.last24hEvents}</Badge>
          </>
        }
        title="审查敏感动作、失败链路与异常模式。"
      />

      <WorkspaceMetricGrid>
        <WorkspaceMetricCard label="总事件数" value={snapshot.totalEvents} />
        <WorkspaceMetricCard label="命中事件数" value={snapshot.matchedEvents} />
        <WorkspaceMetricCard label="风险 / 警告" value={`${snapshot.riskEvents} / ${snapshot.warningEvents}`} />
        <WorkspaceMetricCard label="近 24 小时" value={snapshot.last24hEvents} />
      </WorkspaceMetricGrid>

      <div className="grid gap-5 xl:grid-cols-[1.1fr_0.9fr]">
        <Card>
          <CardHeader>
            <CardTitle>筛选器</CardTitle>
            <CardDescription>按严重等级、事件类型、关键词和实体 ID 过滤审计流。</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3">
              <div className="rounded-[var(--radius)] border border-border p-4">
                <div className="text-sm font-medium">严重等级</div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {["all", "info", "warning", "risk"].map((item) => (
                    <Button asChild key={item} variant={severity === item ? "default" : "outline"}>
                      <Link
                        href={buildQuery({
                          severity: item,
                          eventType,
                          keyword,
                          actorId,
                          subjectUserId,
                          relatedId,
                        })}
                      >
                        {item}
                      </Link>
                    </Button>
                  ))}
                </div>
              </div>

              <div className="rounded-[var(--radius)] border border-border p-4">
                <div className="text-sm font-medium">事件类型</div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {eventTypeOptions.map((item) => (
                    <Button asChild key={item} variant={eventType === item ? "default" : "outline"}>
                      <Link
                        href={buildQuery({
                          severity,
                          eventType: item,
                          keyword,
                          actorId,
                          subjectUserId,
                          relatedId,
                        })}
                      >
                        {item}
                      </Link>
                    </Button>
                  ))}
                </div>
              </div>

              <form action="/workspace/admin/audit-center" className="grid gap-4 rounded-[var(--radius)] border border-border p-4">
                <input name="severity" type="hidden" value={severity} />
                <input name="eventType" type="hidden" value={eventType} />
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="grid gap-2">
                    <Label htmlFor="keyword">关键词</Label>
                    <Input defaultValue={keyword} id="keyword" name="keyword" placeholder="例如：collector / build.failed" />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="actorId">actorId</Label>
                    <Input defaultValue={actorId} id="actorId" name="actorId" placeholder="例如：junior-liya" />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="subjectUserId">subjectUserId</Label>
                    <Input defaultValue={subjectUserId} id="subjectUserId" name="subjectUserId" placeholder="例如：senior-chen" />
                  </div>
                  <div className="grid gap-2">
                    <Label htmlFor="relatedId">relatedId</Label>
                    <Input defaultValue={relatedId} id="relatedId" name="relatedId" placeholder="会话、任务或请求 ID" />
                  </div>
                </div>
                <div className="cta-row">
                  <Button type="submit">应用筛选</Button>
                  <Button asChild type="button" variant="outline">
                    <Link href="/workspace/admin/audit-center">清空筛选</Link>
                  </Button>
                </div>
              </form>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>严重等级说明</CardTitle>
            <CardDescription>帮助运营和测试同学快速判断是否需要升级处理。</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="rounded-[var(--radius)] border border-border p-4">
              <div className="font-medium">info</div>
              <p className="mt-2 text-sm text-muted-foreground">普通行为记录，用于回放、支持和运营复盘。</p>
            </div>
            <div className="rounded-[var(--radius)] border border-border p-4">
              <div className="font-medium">warning</div>
              <p className="mt-2 text-sm text-muted-foreground">需要注意的边界行为，例如外联频率偏高或多次重试。</p>
            </div>
            <div className="rounded-[var(--radius)] border border-border p-4">
              <div className="font-medium">risk</div>
              <p className="mt-2 text-sm text-muted-foreground">明确失败或高风险模式，例如连续建档失败或关键流程中断。</p>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.1fr_0.9fr]">
        <Card>
          <CardHeader>
            <CardTitle>自动识别模式</CardTitle>
            <CardDescription>规则引擎会把连续失败、高频批量外联等问题抽成可追踪模式。</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {snapshot.flaggedPatterns.length === 0 ? (
              <p className="text-sm text-muted-foreground">当前没有被规则引擎标记的风险模式。</p>
            ) : (
              snapshot.flaggedPatterns.map((item) => (
                <div className="rounded-[var(--radius)] border border-border p-4" key={item.id}>
                  <div className="flex flex-wrap gap-2">
                    <Badge variant="outline">{item.severity}</Badge>
                    <Badge variant="outline">{item.eventIds.length} 个事件</Badge>
                  </div>
                  <div className="mt-3 font-medium">{item.title}</div>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{item.detail}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {item.relatedActorId ? (
                      <Button asChild size="sm" variant="outline">
                        <Link
                          href={buildQuery({
                            severity,
                            eventType,
                            keyword,
                            relatedId: item.relatedActorId,
                          })}
                        >
                          聚焦 {item.relatedActorId}
                        </Link>
                      </Button>
                    ) : null}
                    {item.eventIds.slice(0, 3).map((eventId) => (
                      <Button asChild key={eventId} size="sm" variant="outline">
                        <Link
                          href={buildQuery({
                            severity,
                            eventType,
                            keyword,
                            relatedId: eventId,
                          })}
                        >
                          事件 {eventId}
                        </Link>
                      </Button>
                    ))}
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>聚焦实体</CardTitle>
            <CardDescription>输入 actorId、subjectUserId 或 relatedId 后，这里会收敛出该对象的上下文摘要。</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {snapshot.focusEntity ? (
              <>
                <div className="rounded-[var(--radius)] border border-border p-4">
                  <div className="font-medium">{snapshot.focusEntity.title}</div>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">{snapshot.focusEntity.subtitle}</p>
                </div>
                <div className="rounded-[var(--radius)] border border-border p-4">
                  <div className="text-sm text-muted-foreground">关联事件概况</div>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    相关 {snapshot.focusEntity.relatedEventCount} 条，风险 {snapshot.focusEntity.riskEventCount} 条，警告 {snapshot.focusEntity.warningEventCount} 条。
                  </p>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    最新时间：{snapshot.focusEntity.lastEventAt?.slice(0, 16).replace("T", " ") || "暂无"}
                  </p>
                </div>
                {snapshot.focusEntity.metadata.length > 0 ? (
                  <div className="rounded-[var(--radius)] border border-border p-4">
                    <div className="text-sm font-medium">实体元数据</div>
                    <div className="mt-3 space-y-2 text-sm text-muted-foreground">
                      {snapshot.focusEntity.metadata.map((item) => (
                        <p key={`${snapshot.focusEntity?.id}-${item.label}`}>
                          {item.label}：{item.value}
                        </p>
                      ))}
                    </div>
                  </div>
                ) : null}
                <div className="rounded-[var(--radius)] border border-border p-4">
                  <div className="text-sm font-medium">高频动作</div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {snapshot.focusEntity.topEventTypes.length === 0 ? (
                      <span className="text-sm text-muted-foreground">当前实体没有更多关联动作。</span>
                    ) : (
                      snapshot.focusEntity.topEventTypes.map((item) => (
                        <Badge key={`${snapshot.focusEntity?.id}-${item.eventType}`} variant="outline">
                          {item.eventType} x {item.count}
                        </Badge>
                      ))
                    )}
                  </div>
                </div>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                输入 `actorId`、`subjectUserId` 或 `relatedId` 后，这里会展示对应实体的审计摘要。
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="space-y-4">
        <WorkspaceSectionHeading
          description="保留完整事件流，方便回看某条链路到底在哪一步发生了偏差。"
          title="审计事件流"
        />
        <div className="grid gap-4">
          {snapshot.events.length === 0 ? (
            <Card>
              <CardHeader>
                <CardTitle>当前筛选条件下没有事件</CardTitle>
              </CardHeader>
            </Card>
          ) : (
            snapshot.events.map((item) => (
              <Card key={item.id}>
                <CardHeader>
                  <div className="flex flex-wrap gap-2">
                    <Badge variant="outline">{item.eventType}</Badge>
                    <Badge variant="outline">{item.severity}</Badge>
                    <Badge variant="outline">{item.actorType}</Badge>
                    <Badge variant="outline">{item.createdAt.slice(0, 16).replace("T", " ")}</Badge>
                  </div>
                  <CardTitle>{item.summary}</CardTitle>
                  <CardDescription>
                    {item.actorId ? `actor: ${item.actorId}` : "actor: system"}{" "}
                    {item.subjectUserId ? ` / subject: ${item.subjectUserId}` : ""}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="flex flex-wrap gap-2">
                    {item.actorId ? (
                      <Button asChild size="sm" variant="outline">
                        <Link
                          href={buildQuery({
                            severity,
                            eventType,
                            keyword,
                            actorId: item.actorId,
                          })}
                        >
                          actor {item.actorId}
                        </Link>
                      </Button>
                    ) : null}
                    {item.subjectUserId ? (
                      <Button asChild size="sm" variant="outline">
                        <Link
                          href={buildQuery({
                            severity,
                            eventType,
                            keyword,
                            subjectUserId: item.subjectUserId,
                          })}
                        >
                          subject {item.subjectUserId}
                        </Link>
                      </Button>
                    ) : null}
                    <Button asChild size="sm" variant="outline">
                      <Link
                        href={buildQuery({
                          severity,
                          eventType,
                          keyword,
                          relatedId: item.id,
                        })}
                      >
                        event {item.id}
                      </Link>
                    </Button>
                  </div>
                  {item.metadata ? (
                    <div className="rounded-[var(--radius)] border border-border p-4">
                      <div className="text-sm font-medium">metadata</div>
                      <p className="mt-2 text-sm leading-6 text-muted-foreground">
                        {Object.entries(item.metadata)
                          .map(([key, value]) => `${key}: ${Array.isArray(value) ? value.join(" / ") : String(value)}`)
                          .join(" | ")}
                      </p>
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            ))
          )}
        </div>
      </div>
    </WorkspacePage>
  );
}
