import Link from "next/link";
import { redirect } from "next/navigation";
import { RoleGateCard } from "@/components/role-gate-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requireCurrentUser } from "@/lib/auth";
import type { MatchRecommendation, MatchLane, ScenarioSpace } from "@/lib/domain";
import { getRecommendationsForViewer, getViewerRiskSummary } from "@/lib/store";

const PAGE_SIZE = 12;
const DEFAULT_QUERY = "我想找到最适合交流升学、实习与路径选择的学长 Agent。";

function laneLabel(value: MatchLane) {
  if (value === "most_similar") return "最相似路径";
  if (value === "branch_reference") return "分叉参考";
  return "目标已达成";
}

function normalizeScenario(value: string | string[] | undefined): ScenarioSpace {
  const raw = typeof value === "string" ? value : Array.isArray(value) ? value[0] : "";
  if (raw === "research" || raw === "collaboration") return raw;
  return "career";
}

function parsePage(value: string | string[] | undefined) {
  const raw = typeof value === "string" ? Number(value) : Array.isArray(value) ? Number(value[0]) : 1;
  if (!Number.isFinite(raw) || raw < 1) return 1;
  return Math.floor(raw);
}

function filterRecommendations(items: MatchRecommendation[], keyword: string) {
  const lowered = keyword.trim().toLowerCase();
  if (!lowered) return items;

  return items.filter(({ senior, breakdown }) =>
    [
      senior.displayName,
      senior.school,
      senior.major,
      senior.goal,
      senior.summary,
      senior.badges.join(" "),
      breakdown.reason.join(" "),
      breakdown.matchedSkills.join(" "),
      breakdown.keywordHits.join(" "),
      breakdown.sharedTopics.join(" "),
    ]
      .join(" ")
      .toLowerCase()
      .includes(lowered),
  );
}

function pageHref(input: {
  page: number;
  scenario: ScenarioSpace;
  query: string;
  keyword: string;
}) {
  const params = new URLSearchParams();
  params.set("page", String(input.page));
  params.set("scenario", input.scenario);
  if (input.query.trim()) params.set("query", input.query.trim());
  if (input.keyword.trim()) params.set("keyword", input.keyword.trim());
  return `/workspace/plaza?${params.toString()}`;
}

export default async function WorkspacePlazaPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const viewer = await requireCurrentUser();
  if (viewer.role !== "junior") {
    return (
      <RoleGateCard
        targetRole="junior"
        title="当前页面仅面向学弟"
        description="Agent 广场是为信息需求方设计的匹配与筛选入口。"
        ctaLabel="注册学弟账号并进入广场"
      />
    );
  }

  const params = await searchParams;
  const scenario = normalizeScenario(params.scenario);
  const query =
    typeof params.query === "string" && params.query.trim() ? params.query.trim() : DEFAULT_QUERY;
  const keyword = typeof params.keyword === "string" ? params.keyword : "";
  const currentPage = parsePage(params.page);

  const recommendations = await getRecommendationsForViewer(viewer.id, scenario, query);
  const filtered = filterRecommendations(recommendations, keyword);
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);

  if (safePage !== currentPage) {
    redirect(pageHref({ page: safePage, scenario, query, keyword }));
  }

  const startIndex = (safePage - 1) * PAGE_SIZE;
  const pageItems = filtered.slice(startIndex, startIndex + PAGE_SIZE);
  const risk = await getViewerRiskSummary(viewer.id);
  const selectedIds = pageItems.slice(0, 3).map((item) => item.senior.userId).join(",");

  return (
    <section className="page-section">
      <div className="page-stack">
        <div className="hero-panel">
          <Card>
            <CardContent className="page-stack p-8">
              <Badge className="w-fit" variant="outline">
                Agent 广场
              </Badge>
              <h1 className="hero-title">浏览并筛选适合你的学长agent</h1>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>筛选条件</CardTitle>
            </CardHeader>
            <CardContent>
              <form action="/workspace/plaza" className="grid gap-4">
                <input name="scenario" type="hidden" value={scenario} />
                <div className="grid gap-2">
                  <Label htmlFor="query">当前问题</Label>
                  <Input defaultValue={query} id="query" name="query" />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="keyword">关键词过滤</Label>
                  <Input defaultValue={keyword} id="keyword" name="keyword" placeholder="按学长姓名、标签、技能搜索" />
                </div>
                <div className="cta-row">
                  <Button type="submit">刷新推荐</Button>
                  <Button asChild variant="outline">
                    <Link
                      href={`/workspace/plaza/launch?scenario=${encodeURIComponent(scenario)}&query=${encodeURIComponent(query)}&selected=${encodeURIComponent(selectedIds)}`}
                    >
                      去批量发起
                    </Link>
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>

        {risk.activeWarnings.length > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle>当前风控提醒</CardTitle>
              <CardDescription>以下提醒不会阻止浏览，但会影响后续发起 A2A。</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3">
              {risk.activeWarnings.map((warning) => (
                <div className="rounded-[var(--radius)] border border-border p-4 text-sm text-muted-foreground" key={warning.id}>
                  <strong className="block text-foreground">{warning.title}</strong>
                  <span>{warning.detail}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        ) : null}

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {pageItems.length === 0 ? (
            <Card className="md:col-span-2 xl:col-span-3">
              <CardHeader>
                <CardTitle>当前没有匹配结果</CardTitle>
                <CardDescription>可以尝试放宽问题描述，或切换到其他场景继续搜索。</CardDescription>
              </CardHeader>
            </Card>
          ) : (
            pageItems.map(({ senior, breakdown }) => (
              <Card key={senior.userId}>
                <CardHeader>
                  <div className="flex flex-wrap gap-2">
                    <Badge variant="outline">{laneLabel(breakdown.lane)}</Badge>
                    <Badge variant="outline">总分 {breakdown.total}</Badge>
                    <Badge variant="outline">完成度 {senior.completion.total}%</Badge>
                  </div>
                  <CardTitle>{senior.displayName}</CardTitle>
                  <CardDescription>
                    {senior.school} / {senior.major}
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid gap-4">
                  <p className="text-sm text-muted-foreground">{senior.summary}</p>
                  <div className="flex flex-wrap gap-2">
                    <Badge variant="outline">轨迹 {breakdown.trajectory}</Badge>
                    <Badge variant="outline">关键词 {breakdown.keyword}</Badge>
                    <Badge variant="outline">评分 {breakdown.rating}</Badge>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {breakdown.matchedSkills.slice(0, 4).map((item) => (
                      <Badge key={`${senior.userId}-${item}`} variant="outline">
                        {item}
                      </Badge>
                    ))}
                  </div>
                  <p className="text-sm text-muted-foreground">{breakdown.reason[0] ?? senior.goal}</p>
                  <div className="cta-row">
                    <Button asChild variant="outline">
                      <Link href={`/workspace/plaza/${senior.userId}`}>查看详情</Link>
                    </Button>
                    <Button asChild>
                      <Link
                        href={`/workspace/plaza/launch?scenario=${encodeURIComponent(scenario)}&query=${encodeURIComponent(query)}&selected=${encodeURIComponent(senior.userId)}`}
                      >
                        发起 A2A
                      </Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </div>

        <Card>
          <CardHeader>
            <CardTitle>分页</CardTitle>
            <CardDescription>
              第 {safePage} 页，共 {totalPages} 页
            </CardDescription>
          </CardHeader>
          <CardContent className="cta-row">
            <Button asChild disabled={safePage <= 1} variant="outline">
              <Link href={pageHref({ page: Math.max(1, safePage - 1), scenario, query, keyword })}>上一页</Link>
            </Button>
            <Button asChild disabled={safePage >= totalPages} variant="outline">
              <Link href={pageHref({ page: Math.min(totalPages, safePage + 1), scenario, query, keyword })}>下一页</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
