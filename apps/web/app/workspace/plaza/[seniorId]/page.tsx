import Link from "next/link";
import { RoleGateCard } from "@/components/role-gate-card";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireCurrentUser } from "@/lib/auth";
import { getProfileByUserId, getRecommendationsForViewer, presentProfileForViewer } from "@/lib/store";

const DEFAULT_QUERY = "我想了解这位学长是否适合帮助我判断下一阶段的路径选择。";

export default async function PlazaDetailPage({
  params,
}: {
  params: Promise<{ seniorId: string }>;
}) {
  const viewer = await requireCurrentUser();
  if (viewer.role !== "junior") {
    return (
      <RoleGateCard
        ctaLabel="注册学弟账号并进入广场"
        description="学长详情页只对学弟工作台开放。"
        targetRole="junior"
        title="当前页面仅面向学弟"
      />
    );
  }

  const { seniorId } = await params;
  const senior = await presentProfileForViewer(viewer.id, seniorId);
  const ownProfile = await getProfileByUserId(viewer.id);
  const recommendations = await getRecommendationsForViewer(viewer.id, "career", DEFAULT_QUERY);
  const recommendation = recommendations.find((item) => item.senior.userId === seniorId);

  if (!senior) {
    return (
      <section className="page-section">
        <Card>
          <CardHeader>
            <CardTitle>未找到该学长 Agent</CardTitle>
          </CardHeader>
        </Card>
      </section>
    );
  }

  return (
    <section className="page-section">
      <div className="page-stack">
        <Card>
          <CardHeader>
            <Badge className="w-fit" variant="outline">
              学长详情
            </Badge>
            <CardTitle>{senior.displayName}</CardTitle>
            <CardDescription>{senior.summary}</CardDescription>
          </CardHeader>
          <CardContent className="page-stack">
            <div className="tag-row">
              <span className="nav-link">{senior.school}</span>
              <span className="nav-link">{senior.major}</span>
              <span className="nav-link">completion {senior.completion.total}%</span>
              <span className="nav-link">rating {senior.rating.average}</span>
            </div>
            <p className="text-sm leading-7 text-muted-foreground">
              目标：{senior.goal}。愿景：{senior.targetVision}
            </p>
            <div className="tag-row">
              {senior.skillGraph.slice(0, 10).map((node) => (
                <span className="nav-link" key={node.id}>
                  {node.label}
                </span>
              ))}
            </div>
            <div className="cta-row">
              <Link className="nav-link" href={`/workspace/plaza/launch?selected=${encodeURIComponent(senior.userId)}&query=${encodeURIComponent(DEFAULT_QUERY)}`}>
                选择这位学长并发起 A2A
              </Link>
              <Link className="nav-link" href="/workspace/plaza">
                返回广场
              </Link>
            </div>
          </CardContent>
        </Card>

        <div className="grid-2">
          <Card>
            <CardHeader>
              <CardTitle>匹配解释</CardTitle>
            </CardHeader>
            <CardContent className="page-stack">
              <p className="text-sm text-muted-foreground">{recommendation?.breakdown.reason.join("；") ?? "暂无当前问题下的匹配解释。"}</p>
              {recommendation ? (
                <div className="tag-row">
                  <span className="nav-link">trajectory {recommendation.breakdown.trajectory}</span>
                  <span className="nav-link">keyword {recommendation.breakdown.keyword}</span>
                  <span className="nav-link">completion {recommendation.breakdown.completion}</span>
                  <span className="nav-link">rating {recommendation.breakdown.rating}</span>
                </div>
              ) : null}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>你的当前建档状态</CardTitle>
            </CardHeader>
            <CardContent className="page-stack">
              <p className="text-sm text-muted-foreground">
                {ownProfile ? `你的 Agent 当前完成度为 ${ownProfile.completion.total}%。` : "请先完成自己的基础建档。"}
              </p>
              <Link className="nav-link" href="/workspace/studio">
                返回 Agent Studio
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>
    </section>
  );
}
