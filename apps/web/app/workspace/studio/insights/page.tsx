import Link from "next/link";
import type { ReactNode } from "react";
import {
  AlertCircle,
  BookOpenText,
  Bot,
  Compass,
  Github,
  KeyRound,
  Layers,
  ScrollText,
  Sparkles,
  Star,
  Tag,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StatusBanner, EmptyState } from "@/components/ui/feedback";
import { AnimatedBar } from "@/components/ui/animated-bar";
import { StaggerItem, StaggerList } from "@/components/ui/reveal";
import {
  WorkspaceHero,
  WorkspaceMetricCard,
  WorkspacePage,
  WorkspaceSectionHeading,
} from "@/components/workspace-page";
import { requireCurrentUser } from "@/lib/auth";
import type { ExperienceEvent, KnowledgeGraphNode } from "@/lib/domain";
import {
  buildStudioInsightsViewModel,
  type GithubScrapeView,
  type KeywordGroup,
  type XhsScrapeView,
} from "@/lib/studio-insights";

export const metadata = {
  title: "REFUDAN｜构建洞察",
};

function formatDateTime(value?: string) {
  if (!value) return "待生成";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function percent(value: number) {
  return `${Math.round(value)}%`;
}

// --- Small building blocks ---------------------------------------------------

function ChipList({ items, empty }: { items: string[]; empty?: string }) {
  if (items.length === 0) {
    return empty ? <p className="text-sm text-muted-foreground">{empty}</p> : null;
  }
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((item) => (
        <Badge key={item} variant="outline">
          {item}
        </Badge>
      ))}
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[var(--radius)] border border-border bg-background p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-sm font-medium">{value}</div>
    </div>
  );
}

function FieldBlock({ icon, title, children }: { icon?: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 text-sm font-medium">
        {icon}
        <span>{title}</span>
      </div>
      {children}
    </div>
  );
}

function ListLines({ items, empty }: { items: string[]; empty?: string }) {
  if (items.length === 0) {
    return empty ? <p className="text-sm text-muted-foreground">{empty}</p> : null;
  }
  return (
    <ul className="space-y-1.5">
      {items.map((item) => (
        <li className="flex gap-2 text-sm leading-6 text-muted-foreground" key={item}>
          <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary/60" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

function RecoveryBlock({ title, steps }: { title?: string; steps: string[] }) {
  if (steps.length === 0) return null;
  return (
    <div className="rounded-[var(--radius)] border border-amber-200 bg-amber-50 p-4 dark:border-amber-900 dark:bg-amber-950">
      <div className="flex items-center gap-2 font-medium text-amber-800 dark:text-amber-200">
        <AlertCircle className="h-4 w-4" />
        {title || "恢复建议"}
      </div>
      <ul className="mt-2 space-y-1 text-sm text-amber-800 dark:text-amber-200">
        {steps.map((step) => (
          <li key={step}>· {step}</li>
        ))}
      </ul>
    </div>
  );
}

// --- Scrape cards ------------------------------------------------------------

function GithubScrapeCard({ scrape }: { scrape: GithubScrapeView }) {
  const identity = scrape.profileName
    ? `${scrape.profileName}${scrape.username ? `（@${scrape.username}）` : ""}`
    : scrape.username
      ? `@${scrape.username}`
      : "";

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Github className="h-5 w-5" />
            <CardTitle>GitHub 抓取结果</CardTitle>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge variant={scrape.statusTone}>{scrape.statusLabel}</Badge>
            <Badge variant="outline">{scrape.strategyLabel}</Badge>
          </div>
        </div>
        <CardDescription>{scrape.message}</CardDescription>
        {scrape.url ? (
          <a
            className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
            href={scrape.url}
            rel="noreferrer"
            target="_blank"
          >
            {scrape.url}
          </a>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-5">
        {scrape.collected && (scrape.username || scrape.repoCount != null) ? (
          <>
            {identity ? (
              <div className="text-sm">
                <span className="text-muted-foreground">抓取到的账号：</span>
                <span className="font-medium">{identity}</span>
              </div>
            ) : null}
            {scrape.bio ? <p className="text-sm leading-6 text-muted-foreground">简介：{scrape.bio}</p> : null}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Fact label="公开仓库" value={scrape.repoCount != null ? String(scrape.repoCount) : "—"} />
              <Fact label="Followers" value={scrape.followers != null ? String(scrape.followers) : "—"} />
              <Fact label="Following" value={scrape.following != null ? String(scrape.following) : "—"} />
              <Fact label="抓取模式" value={scrape.collectionMode || "public"} />
            </div>

            <FieldBlock icon={<Layers className="h-4 w-4" />} title="主要语言">
              <ChipList items={scrape.languages} empty="未抓取到语言分布" />
            </FieldBlock>
            <FieldBlock icon={<Tag className="h-4 w-4" />} title="仓库 / 话题标签">
              <ChipList items={scrape.topics} empty="未抓取到 topic 标签" />
            </FieldBlock>
            {scrape.organizations.length > 0 ? (
              <FieldBlock title="所属组织">
                <ChipList items={scrape.organizations} />
              </FieldBlock>
            ) : null}
            {scrape.pinnedRepos.length > 0 ? (
              <FieldBlock icon={<Star className="h-4 w-4" />} title="置顶仓库">
                <ChipList items={scrape.pinnedRepos} />
              </FieldBlock>
            ) : null}
            {scrape.repoHighlights.length > 0 ? (
              <FieldBlock title="代表性仓库明细">
                <ListLines items={scrape.repoHighlights} />
              </FieldBlock>
            ) : null}
            {scrape.recentEvents.length > 0 ? (
              <FieldBlock title="近期公开活动">
                <ListLines items={scrape.recentEvents} />
              </FieldBlock>
            ) : null}
            {scrape.starredRepos.length > 0 ? (
              <FieldBlock title="Star 过的项目">
                <ChipList items={scrape.starredRepos} />
              </FieldBlock>
            ) : null}
            {scrape.readmeExcerpt ? (
              <FieldBlock icon={<BookOpenText className="h-4 w-4" />} title="README 摘录">
                <p className="rounded-[var(--radius)] border border-border bg-background p-3 text-sm leading-6 text-muted-foreground">
                  {scrape.readmeExcerpt}
                </p>
              </FieldBlock>
            ) : null}
            {scrape.synthetic ? (
              <p className="text-xs text-muted-foreground">
                注：本轮 GitHub 使用了合成兜底，以上明细可能来自公开资料推断而非实时抓取。
              </p>
            ) : null}
          </>
        ) : (
          <p className="text-sm leading-6 text-muted-foreground">
            {scrape.configured
              ? "GitHub 来源已授权，但当前生效结果里还没有成功抓取的公开明细。运行一次构建后，这里会展示仓库、语言、组织与活动等真实数据。"
              : "尚未授权 GitHub 来源。授权后可抓取公开仓库、语言、置顶项目与活动，作为技术侧证据。"}
          </p>
        )}
        <RecoveryBlock steps={scrape.recoverySteps} title={scrape.recoveryTitle} />
      </CardContent>
    </Card>
  );
}

function XhsScrapeCard({ scrape }: { scrape: XhsScrapeView }) {
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ScrollText className="h-5 w-5" />
            <CardTitle>小红书抓取结果</CardTitle>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge variant={scrape.statusTone}>{scrape.statusLabel}</Badge>
            <Badge variant="outline">{scrape.strategyLabel}</Badge>
          </div>
        </div>
        <CardDescription>{scrape.message}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {scrape.collected && (scrape.nickname || scrape.noteCount != null || scrape.keywordPhrases.length > 0) ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Fact label="账号昵称" value={scrape.nickname || "未识别"} />
              <Fact label="公开笔记样本" value={scrape.noteCount != null ? `${scrape.noteCount} 条` : "—"} />
            </div>
            {scrape.bio ? <p className="text-sm leading-6 text-muted-foreground">简介：{scrape.bio}</p> : null}
            <FieldBlock icon={<Tag className="h-4 w-4" />} title="高频内容关键词">
              <ChipList items={scrape.keywordPhrases} empty="本轮未提炼出关键词" />
            </FieldBlock>
            {scrape.noteTitles.length > 0 ? (
              <FieldBlock title="识别到的笔记标题（脱敏）">
                <ListLines items={scrape.noteTitles} />
              </FieldBlock>
            ) : null}
            <p className="text-xs text-muted-foreground">
              注：出于隐私考虑，仅保留笔记标题与高频关键词用于画像，不会存储笔记正文原文。
            </p>
          </>
        ) : (
          <p className="text-sm leading-6 text-muted-foreground">
            {scrape.configured
              ? "小红书来源已授权，但当前生效结果里还没有成功的抓取样本。在旧版 Chrome + CDP 登录态下完成一次抓取后，这里会展示昵称、简介与高频关键词。"
              : "尚未授权小红书来源。授权后可抓取公开笔记的高频关键词与表达风格，作为内容侧证据。"}
          </p>
        )}
        {scrape.warnings.length > 0 ? (
          <div className="rounded-[var(--radius)] border border-border p-3 text-sm text-muted-foreground">
            <div className="font-medium text-foreground">采集提示</div>
            <ul className="mt-1 space-y-1">
              {scrape.warnings.map((warning) => (
                <li key={warning}>· {warning}</li>
              ))}
            </ul>
          </div>
        ) : null}
        <RecoveryBlock steps={scrape.recoverySteps} title={scrape.recoveryTitle} />
      </CardContent>
    </Card>
  );
}

// --- Distilled cards ---------------------------------------------------------

function TimelineCard({ timeline }: { timeline: ExperienceEvent[] }) {
  const events = timeline.slice(0, 8);
  return (
    <Card>
      <CardHeader>
        <CardTitle>蒸馏出的经历时间轴</CardTitle>
        <CardDescription>多来源抓取被融合、去重后形成的阶段与成果锚点。</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {events.length === 0 ? (
          <p className="rounded-[var(--radius)] border border-dashed border-border p-4 text-sm text-muted-foreground">
            还没有可展示的时间轴，完成一次构建后这里会出现阶段节点。
          </p>
        ) : (
          events.map((event) => (
            <div className="rounded-[var(--radius)] border border-border p-4" key={event.id}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium">{event.title}</span>
                {event.stage ? <Badge variant="outline">{event.stage}</Badge> : null}
              </div>
              <div className="mt-1 text-xs text-muted-foreground">
                {[event.organization, [event.startedAt, event.endedAt].filter(Boolean).join(" - ")]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
              {event.summary ? (
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{event.summary}</p>
              ) : null}
              {event.skills.length > 0 ? (
                <div className="mt-3">
                  <ChipList items={event.skills.slice(0, 6)} />
                </div>
              ) : null}
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}

function KnowledgeCard({
  title,
  description,
  items,
  emptyLabel,
}: {
  title: string;
  description: string;
  items: KnowledgeGraphNode[];
  emptyLabel: string;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <ChipList items={items.slice(0, 20).map((item) => item.label)} empty={emptyLabel} />
      </CardContent>
    </Card>
  );
}

function EvidenceCard({ evidence }: { evidence: string[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>证据摘要</CardTitle>
        <CardDescription>Agent 对话时可自然引用的脱敏经历片段。</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {evidence.length === 0 ? (
          <p className="text-sm text-muted-foreground">暂无证据摘要。</p>
        ) : (
          evidence.map((item) => (
            <div
              className="rounded-[var(--radius)] border border-border p-3 text-sm leading-6 text-muted-foreground"
              key={item}
            >
              {item}
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}

// --- Keyword groups ----------------------------------------------------------

function KeywordGroupCard({ group }: { group: KeywordGroup }) {
  const sourceLabel =
    group.source === "github" ? "GitHub" : group.source === "xiaohongshu" ? "小红书" : "融合蒸馏";
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">{group.label}</CardTitle>
          <Badge variant="outline">{sourceLabel}</Badge>
        </div>
        <CardDescription>{group.description}</CardDescription>
      </CardHeader>
      <CardContent>
        <ChipList items={group.keywords} empty="暂无关键词" />
      </CardContent>
    </Card>
  );
}

export default async function StudioInsightsPage() {
  const viewer = await requireCurrentUser();
  const insights = await buildStudioInsightsViewModel(viewer.id);
  const axes = insights.persona.personalityAxes;

  return (
    <WorkspacePage>
      <WorkspaceHero
        eyebrow="构建洞察"
        title="你的数字分身会长成什么样"
        description="这里把 GitHub / 小红书的具体抓取结果、蒸馏出的结构化信息、以及汇总提炼的关键词，完整呈现给你，让你在发布前看清 Agent 的每一处来源。"
        meta={
          <>
            <Badge variant="outline">{insights.roleLabel}</Badge>
            <Badge variant="outline">已成功写入 {insights.collectedSourceCount} 个来源</Badge>
            <Badge variant={insights.buildStatusTone}>{insights.buildStatusLabel}</Badge>
          </>
        }
        actions={
          <>
            <Button asChild variant="outline">
              <Link href="/workspace/studio/sources">来源授权</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/workspace/studio/builds">构建记录</Link>
            </Button>
          </>
        }
        asideTitle="当前生效结果"
        asideDescription={insights.activeResultLabel}
        asideContent={
          <div className="space-y-2 text-sm text-muted-foreground">
            <div className="flex items-center justify-between gap-2">
              <span>构建策略</span>
              <span className="font-medium text-foreground">{insights.buildStrategyLabel}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span>生效时间</span>
              <span className="font-medium text-foreground">{formatDateTime(insights.lastBuildAt)}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span>总完成度</span>
              <span className="font-medium text-foreground">{percent(insights.completion.total)}</span>
            </div>
          </div>
        }
      />

      {!insights.hasInsightData ? (
        <EmptyState
          icon={Sparkles}
          title="还没有可展示的构建洞察"
          description="先授权 GitHub / 小红书来源并完成一次提取构建，这里就会展示每个来源的具体抓取结果与蒸馏画像。"
          action={
            <>
              <Button asChild size="sm">
                <Link href="/workspace/studio/sources">去授权来源</Link>
              </Button>
              <Button asChild size="sm" variant="outline">
                <Link href="/workspace/studio/builds">启动构建</Link>
              </Button>
            </>
          }
        />
      ) : (
        <>
          <StaggerList className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4" inView>
            <StaggerItem>
              <WorkspaceMetricCard
                label="总完成度"
                value={percent(insights.completion.total)}
                helper="结构 / 来源 / 训练 / 证据 综合"
              />
            </StaggerItem>
            <StaggerItem>
              <WorkspaceMetricCard
                label="成功写入来源"
                value={`${insights.collectedSourceCount}/${insights.configuredSourceCount || 0}`}
                helper="GitHub + 小红书"
              />
            </StaggerItem>
            <StaggerItem>
              <WorkspaceMetricCard
                label="关键词分组"
                value={insights.keywordGroups.length}
                helper="来源 + 蒸馏关键词"
              />
            </StaggerItem>
            <StaggerItem>
              <WorkspaceMetricCard
                label="最近生效"
                value={formatDateTime(insights.lastBuildAt)}
                helper={insights.buildStrategyLabel}
              />
            </StaggerItem>
          </StaggerList>

          {insights.isHistoricalOverride ? (
            <StatusBanner tone="warning" title="当前视图提醒">
              当前展示的是一份被恢复生效的历史提取结果，可能不是最新一次构建。
            </StatusBanner>
          ) : null}

          <Tabs defaultValue="scrape">
            <TabsList className="grid w-full grid-cols-2 gap-2 md:grid-cols-4">
              <TabsTrigger value="scrape">抓取结果</TabsTrigger>
              <TabsTrigger value="distill">蒸馏信息</TabsTrigger>
              <TabsTrigger value="keywords">关键词汇总</TabsTrigger>
              <TabsTrigger value="twin">数字分身预览</TabsTrigger>
            </TabsList>

            {/* 1) 具体抓取结果 */}
            <TabsContent value="scrape" className="mt-6 space-y-5">
              <WorkspaceSectionHeading
                title="来源的具体抓取结果"
                description="直接展示从 GitHub 与小红书公开信息里抓到的原始字段，未经改写。"
              />
              <div className="grid gap-5 xl:grid-cols-2">
                <GithubScrapeCard scrape={insights.githubScrape} />
                <XhsScrapeCard scrape={insights.xhsScrape} />
              </div>
            </TabsContent>

            {/* 2) 蒸馏得到的具体信息 */}
            <TabsContent value="distill" className="mt-6 space-y-5">
              <WorkspaceSectionHeading
                title="蒸馏得到的结构化信息"
                description="抓取结果经过融合、去重、脱敏后，沉淀成时间轴、技能图谱与证据。"
              />
              <TimelineCard timeline={insights.timeline} />
              <div className="grid gap-5 xl:grid-cols-3">
                <KnowledgeCard
                  title="技能图谱"
                  description="能力维度的关键节点。"
                  items={insights.skillNodes.filter((node) => node.kind === "skill")}
                  emptyLabel="暂无技能节点"
                />
                <KnowledgeCard
                  title="内容主题"
                  description="兴趣与主题方向。"
                  items={insights.topicNodes}
                  emptyLabel="暂无主题节点"
                />
                <KnowledgeCard
                  title="路径锚点"
                  description="用于路径匹配的方向锚点。"
                  items={insights.pathNodes}
                  emptyLabel="暂无路径节点"
                />
              </div>
              <EvidenceCard evidence={insights.evidenceExcerpts} />
            </TabsContent>

            {/* 3) 信息汇总提炼的关键词 */}
            <TabsContent value="keywords" className="mt-6 space-y-5">
              <WorkspaceSectionHeading
                title="汇总提炼的关键词"
                description="按来源与蒸馏层分组的关键词，共同决定 Agent 在广场里如何被检索与匹配。"
              />
              {insights.keywordGroups.length === 0 ? (
                <Card>
                  <CardContent className="p-6 text-sm text-muted-foreground">
                    还没有可展示的关键词，完成一次成功抓取后这里会出现来源关键词与蒸馏关键词。
                  </CardContent>
                </Card>
              ) : (
                <div className="grid gap-5 md:grid-cols-2">
                  {insights.keywordGroups.map((group) => (
                    <KeywordGroupCard group={group} key={`${group.source}-${group.label}`} />
                  ))}
                </div>
              )}
            </TabsContent>

            {/* 4) 会构建一个怎样的数字分身 */}
            <TabsContent value="twin" className="mt-6 space-y-5">
              <WorkspaceSectionHeading
                title="数字分身预览"
                description="把以上抓取与蒸馏结果组合起来，你的 Agent 会以这样的身份、语气与能力出现。"
              />
              <div className="grid gap-5 xl:grid-cols-[1.2fr_1fr]">
                <Card>
                  <CardHeader>
                    <div className="flex items-center gap-2">
                      <Bot className="h-5 w-5" />
                      <CardTitle>{insights.displayName}</CardTitle>
                    </div>
                    <CardDescription>
                      {insights.school} · {insights.major} · {insights.roleLabel} · {insights.privacyTierLabel}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <p className="text-sm leading-6 text-muted-foreground">{insights.summary}</p>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Fact label="当前目标" value={insights.goal} />
                      <Fact label="3-5 年愿景" value={insights.targetVision} />
                    </div>
                    <FieldBlock icon={<Compass className="h-4 w-4" />} title="可接待场景">
                      <ChipList items={insights.scenarios.map((item) => item.label)} empty="暂未设置场景" />
                    </FieldBlock>
                    {insights.badges.length > 0 ? (
                      <FieldBlock icon={<Sparkles className="h-4 w-4" />} title="能力标签">
                        <ChipList items={insights.badges} />
                      </FieldBlock>
                    ) : null}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>对话人格</CardTitle>
                    <CardDescription>{insights.personaProviderLabel}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex flex-wrap gap-2">
                      <Badge variant="outline">{insights.persona.archetype}</Badge>
                      <Badge variant="outline">{insights.persona.tone}</Badge>
                    </div>
                    <p className="text-sm leading-6 text-muted-foreground">{insights.personaIntro}</p>
                    <div className="space-y-3">
                      {(
                        [
                          ["进取心", axes.ambition],
                          ["学术 / 实务", axes.academicPractical],
                          ["亲和度", axes.warmth],
                          ["直接程度", axes.directness],
                        ] as const
                      ).map(([label, value]) => (
                        <AnimatedBar key={label} label={label} value={value} />
                      ))}
                    </div>
                    {insights.persona.suggestedOpeners.length > 0 ? (
                      <FieldBlock icon={<KeyRound className="h-4 w-4" />} title="建议开场">
                        <ListLines items={insights.persona.suggestedOpeners.slice(0, 3)} />
                      </FieldBlock>
                    ) : null}
                    {insights.persona.bannedTopics.length > 0 ? (
                      <FieldBlock title="禁说主题">
                        <ChipList items={insights.persona.bannedTopics} />
                      </FieldBlock>
                    ) : null}
                  </CardContent>
                </Card>
              </div>

              {insights.warningMessages.length > 0 ? (
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">本轮构建提醒</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ListLines items={insights.warningMessages.slice(0, 6)} />
                  </CardContent>
                </Card>
              ) : null}
            </TabsContent>
          </Tabs>
        </>
      )}
    </WorkspacePage>
  );
}
