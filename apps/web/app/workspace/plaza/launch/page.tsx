import { PlazaLaunchPanel } from "@/components/plaza-controls";
import { RoleGateCard } from "@/components/role-gate-card";
import { Badge } from "@/components/ui/badge";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireCurrentUser } from "@/lib/auth";
import { getEffectiveSincereCredits, getPublishReadinessForViewer, getRecommendationsForViewer, getViewerRiskSummary } from "@/lib/store";

const DEFAULT_QUERY = "我想先让 Agent 帮我确认应该优先咨询哪些学长，以及各自适合回答哪些问题。";

export default async function PlazaLaunchPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireCurrentUser();
  if (viewer.role !== "junior") {
    return (
      <RoleGateCard
        ctaLabel="注册学弟账号并进入广场"
        description="批量发起 A2A 只对学弟工作台开放。"
        targetRole="junior"
        title="当前页面仅面向学弟"
      />
    );
  }

  const params = await searchParams;
  const scenario =
    typeof params.scenario === "string" && (params.scenario === "research" || params.scenario === "collaboration")
      ? params.scenario
      : "career";
  const query = typeof params.query === "string" && params.query.trim() ? params.query : DEFAULT_QUERY;
  const selected = typeof params.selected === "string" ? params.selected.split(",").filter(Boolean).slice(0, 5) : [];
  const recommendations = await getRecommendationsForViewer(viewer.id, scenario, query);
  const readiness = await getPublishReadinessForViewer(viewer.id);
  const risk = await getViewerRiskSummary(viewer.id);
  const sincereCredits = await getEffectiveSincereCredits(viewer.id);

  return (
    <section className="page-section">
      <div className="page-stack">
        <Card>
          <CardHeader>
            <Badge className="w-fit" variant="outline">
              批量发起 A2A
            </Badge>
            <CardTitle>选择最多 5 位学长，让你的 Agent 先去交流。</CardTitle>
            <CardDescription>这是从广场列表拆出来的单独发起页，避免信息都挤在一个长页面里。</CardDescription>
          </CardHeader>
        </Card>
        <PlazaLaunchPanel
          canStartA2A={Boolean(readiness?.canStartA2A)}
          query={query}
          readinessRecommendations={readiness?.recommendations ?? []}
          readinessSummary={readiness?.summary ?? "待补全"}
          recommendations={recommendations}
          riskWarnings={risk.activeWarnings.map((item) => item.detail)}
          scenario={scenario}
          selectedIds={selected}
          sincereCredits={sincereCredits}
        />
      </div>
    </section>
  );
}
