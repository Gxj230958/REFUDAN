import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { WorkspaceHero, WorkspaceMetricCard, WorkspaceMetricGrid, WorkspacePage, WorkspaceSectionHeading } from "@/components/workspace-page";
import { PersistenceAdminForm, SeedSeniorImportForm } from "@/components/admin-controls";
import { requireRole } from "@/lib/auth";
import type { ScenarioSpace } from "@/lib/domain";
import { getPersistenceSummary } from "@/lib/persistence";
import { buildSchoolMetrics } from "@/lib/store";

function scenarioLabel(value: ScenarioSpace) {
  if (value === "career") return "升学 / 求职";
  if (value === "research") return "科研 / 竞赛";
  return "项目 / 社团协作";
}

function scenarioFocusLabel(value: ScenarioSpace | "all") {
  if (value === "all") return "全部场景";
  return scenarioLabel(value);
}

function normalizeScenario(value: string | string[] | undefined): ScenarioSpace | "all" {
  const normalized = typeof value === "string" ? value : Array.isArray(value) ? value[0] : undefined;
  if (normalized === "career" || normalized === "research" || normalized === "collaboration") {
    return normalized;
  }
  return "all";
}

export default async function WorkspaceSchoolMetricsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("admin");
  const params = await searchParams;
  const scenarioFocus = normalizeScenario(params.scenario);
  const metrics = await buildSchoolMetrics(scenarioFocus);
  const persistence = getPersistenceSummary();

  return (
    <WorkspacePage>
      <WorkspaceHero
        actions={
          <>
            <Button asChild variant="outline">
              <Link href="/workspace/admin/audit-center">进入审计中心</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/workspace">返回工作台首页</Link>
            </Button>
          </>
        }
        asideContent={
          <div className="space-y-3">
            {(["all", "career", "research", "collaboration"] as const).map((item) => (
              <Button asChild className="w-full justify-start" key={item} variant={scenarioFocus === item ? "default" : "outline"}>
                <Link href={item === "all" ? "/workspace/admin/school-metrics" : `/workspace/admin/school-metrics?scenario=${item}`}>
                  {item === "all" ? "查看全部场景" : scenarioLabel(item)}
                </Link>
              </Button>
            ))}
          </div>
        }
        asideDescription="切换不同场景后，只展示脱敏聚合指标，不展示个人原文或联系方式。"
        asideTitle="场景切片"
        description="学校统计页只保留路径热度、会话活跃度、引荐转化和审计摘要等聚合信号，用来帮助学院或运营团队判断平台覆盖度与冷启动质量。"
        eyebrow="School Metrics"
        meta={
          <>
            <Badge variant="outline">{metrics.school}</Badge>
            <Badge variant="outline">{scenarioFocusLabel(metrics.scenarioFocus)}</Badge>
            <Badge variant="outline">活跃会话 {metrics.activeSessions}</Badge>
          </>
        }
        title="只看聚合信号，不看个人原文。"
      />

      <WorkspaceMetricGrid>
        <WorkspaceMetricCard label="校园 Agent 总数" value={metrics.totalAgents} />
        <WorkspaceMetricCard label="学长 Agent" value={metrics.seniors} />
        <WorkspaceMetricCard label="学弟 Agent" value={metrics.juniors} />
        <WorkspaceMetricCard label="已批准真人引荐" value={metrics.approvedHandoffs} />
      </WorkspaceMetricGrid>

      <div className="grid gap-5 xl:grid-cols-[1fr_1fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>角色结构</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="rounded-[var(--radius)] border border-border p-4">
              <div className="text-sm text-muted-foreground">学长供给侧</div>
              <div className="mt-1 text-xl font-semibold">{metrics.seniors}</div>
            </div>
            <div className="rounded-[var(--radius)] border border-border p-4">
              <div className="text-sm text-muted-foreground">学弟需求侧</div>
              <div className="mt-1 text-xl font-semibold">{metrics.juniors}</div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>场景热度</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {metrics.topScenarios.length === 0 ? (
              <p className="text-sm text-muted-foreground">当前筛选条件下还没有足够的场景活跃数据。</p>
            ) : (
              metrics.topScenarios.map((item) => (
                <div className="rounded-[var(--radius)] border border-border p-4" key={item.scenario}>
                  <div className="font-medium">{scenarioLabel(item.scenario)}</div>
                  <p className="mt-2 text-sm text-muted-foreground">{item.count} 个 Agent 参与该场景。</p>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>目标热度</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {metrics.destinationHeat.length === 0 ? (
              <p className="text-sm text-muted-foreground">当前切片下还没有形成明显目标聚类。</p>
            ) : (
              metrics.destinationHeat.slice(0, 5).map((item) => (
                <div className="rounded-[var(--radius)] border border-border p-4" key={item.label}>
                  <div className="font-medium">{item.label}</div>
                  <p className="mt-2 text-sm text-muted-foreground">{item.count} 次目标声明</p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <div className="space-y-4">
        <WorkspaceSectionHeading
          description="用来观察平台里目前形成了哪些典型路径，以及哪些用户更常出现在分叉型决策点。"
          title="路径结构"
        />
        <div className="grid gap-5 xl:grid-cols-[0.9fr_1.1fr]">
          <Card>
            <CardHeader>
              <CardTitle>路径原型</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {metrics.pathArchetypes.length === 0 ? (
                <p className="text-sm text-muted-foreground">当前视角下还没有足够强的路径原型信号。</p>
              ) : (
                metrics.pathArchetypes.map((item) => (
                  <div className="rounded-[var(--radius)] border border-border p-4" key={item.label}>
                    <div className="font-medium">{item.label}</div>
                    <p className="mt-2 text-sm text-muted-foreground">
                      {item.count} 个 Agent / 占比 {item.share}%
                    </p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>分叉模式</CardTitle>
              <CardDescription>只展示聚合后的分叉主题与匿名信号。</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {metrics.branchPatterns.length === 0 ? (
                <p className="text-sm text-muted-foreground">当前还没有形成足够明显的分叉模式。</p>
              ) : (
                metrics.branchPatterns.map((item) => (
                  <div className="rounded-[var(--radius)] border border-border p-4" key={item.label}>
                    <div className="flex flex-wrap gap-2">
                      <div className="font-medium">{item.label}</div>
                      <Badge variant="outline">{item.count} 次</Badge>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {item.sampleSignals.map((signal) => (
                        <Badge key={`${item.label}-${signal}`} variant="outline">
                          {signal}
                        </Badge>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1fr_1fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>愿景热力</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {metrics.targetVisionHeat.length === 0 ? (
              <p className="text-sm text-muted-foreground">当前切片下还没有明显的愿景聚类。</p>
            ) : (
              metrics.targetVisionHeat.map((item) => (
                <div className="rounded-[var(--radius)] border border-border p-4" key={item.label}>
                  <div className="font-medium">{item.label}</div>
                  <p className="mt-2 text-sm text-muted-foreground">{item.count} 次愿景声明</p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>完成度分层</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {metrics.completionBands.map((item) => (
              <div className="rounded-[var(--radius)] border border-border p-4" key={item.label}>
                <div className="font-medium">{item.label}</div>
                <p className="mt-2 text-sm text-muted-foreground">{item.count} 个 Agent</p>
              </div>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>协商质量</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="rounded-[var(--radius)] border border-border p-4">
              <div className="text-sm text-muted-foreground">平均诚意证明</div>
              <div className="mt-1 text-xl font-semibold">{metrics.negotiationQuality.averageProofScore}</div>
            </div>
            <div className="rounded-[var(--radius)] border border-border p-4">
              <div className="text-sm text-muted-foreground">平均资格澄清深度</div>
              <div className="mt-1 text-xl font-semibold">{metrics.negotiationQuality.averageQualificationDepth}</div>
            </div>
            <div className="rounded-[var(--radius)] border border-border p-4">
              <div className="text-sm text-muted-foreground">平均对等交换度</div>
              <div className="mt-1 text-xl font-semibold">{metrics.negotiationQuality.averageReciprocityScore}</div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-4">
        <WorkspaceSectionHeading
          description="学校侧只看整体引荐转化和风控摘要，不接触个人对话正文。"
          title="引荐与审计概览"
          actions={
            <Button asChild variant="outline">
              <Link href="/workspace/admin/audit-center">查看完整审计中心</Link>
            </Button>
          }
        />
        <div className="grid gap-5 xl:grid-cols-[0.85fr_1.15fr]">
          <Card>
            <CardHeader>
              <CardTitle>真人引荐转化</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="rounded-[var(--radius)] border border-border p-4">
                <div className="text-sm text-muted-foreground">待处理</div>
                <div className="mt-1 text-xl font-semibold">{metrics.handoffConversion.pending}</div>
              </div>
              <div className="rounded-[var(--radius)] border border-border p-4">
                <div className="text-sm text-muted-foreground">已批准</div>
                <div className="mt-1 text-xl font-semibold">{metrics.handoffConversion.approved}</div>
              </div>
              <div className="rounded-[var(--radius)] border border-border p-4">
                <div className="text-sm text-muted-foreground">已拒绝</div>
                <div className="mt-1 text-xl font-semibold">{metrics.handoffConversion.rejected}</div>
              </div>
              <div className="rounded-[var(--radius)] border border-border p-4">
                <div className="text-sm text-muted-foreground">批准率</div>
                <div className="mt-1 text-xl font-semibold">{metrics.handoffConversion.approvalRate}%</div>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>审计摘要</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Badge variant="outline">事件总数 {metrics.auditOverview.totalEvents}</Badge>
                <Badge variant="outline">近 24 小时 {metrics.auditOverview.last24hEvents}</Badge>
                <Badge variant="outline">风险事件 {metrics.auditOverview.riskEvents}</Badge>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-[var(--radius)] border border-border p-4">
                  <div className="text-sm font-medium">高频事件类型</div>
                  <div className="mt-3 space-y-2 text-sm text-muted-foreground">
                    {metrics.auditOverview.topEventTypes.length === 0 ? (
                      <p>暂时没有可展示的审计事件。</p>
                    ) : (
                      metrics.auditOverview.topEventTypes.map((item) => (
                        <p key={item.eventType}>
                          {item.eventType} / {item.count} 次
                        </p>
                      ))
                    )}
                  </div>
                </div>
                <div className="rounded-[var(--radius)] border border-border p-4">
                  <div className="text-sm font-medium">近期风险与提醒</div>
                  <div className="mt-3 space-y-2 text-sm text-muted-foreground">
                    {metrics.auditOverview.recentRisks.length === 0 ? (
                      <p>最近没有新的风险或警告事件。</p>
                    ) : (
                      metrics.auditOverview.recentRisks.map((item) => (
                        <p key={item.id}>
                          {item.eventType} / {item.severity} / {item.createdAt.slice(0, 16).replace("T", " ")}
                        </p>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.1fr_0.9fr]">
        <Card>
          <CardHeader>
            <CardTitle>种子学长导入</CardTitle>
            <CardDescription>批量导入冷启动需要的学长资料和数字分身。</CardDescription>
          </CardHeader>
          <CardContent>
            <SeedSeniorImportForm />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>MySQL 持久化面板</CardTitle>
            <CardDescription>检查 schema 初始化、store 导入和数据库重置流程是否稳定。</CardDescription>
          </CardHeader>
          <CardContent>
            <PersistenceAdminForm initialSummary={persistence} />
          </CardContent>
        </Card>
      </div>
    </WorkspacePage>
  );
}
