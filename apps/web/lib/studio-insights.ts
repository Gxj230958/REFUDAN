import type {
  AgentProfile,
  BuildJob,
  CompletionBreakdown,
  ExperienceEvent,
  KnowledgeGraphNode,
  PersonaPack,
  PrivacyTier,
  Role,
  ScenarioSpace,
  SourceAccount,
  SourceCollectionDiagnostic,
  SourcePlatform,
} from "./domain";
import { personaProviderSummary } from "./persona-provider";
import { getBuildJobsForViewer, getProfileByUserId } from "./store";

type BadgeTone = "outline" | "success" | "warning";

type DiagnosticFact = {
  label: string;
  value: string;
};

/** Concrete, human-readable GitHub scrape result surfaced to the user. */
export interface GithubScrapeView {
  platform: "github";
  configured: boolean;
  collected: boolean;
  synthetic: boolean;
  url?: string;
  statusLabel: string;
  statusTone: BadgeTone;
  strategyLabel: string;
  message: string;
  recoveryTitle?: string;
  recoverySteps: string[];
  requiresRelogin: boolean;
  lastCollectedAt?: string;
  warnings: string[];
  // Raw fields pulled straight from the collector debug (GitHubSignals).
  username?: string;
  profileName?: string;
  bio?: string;
  repoCount?: number;
  followers?: number;
  following?: number;
  collectionMode?: string;
  languages: string[];
  topics: string[];
  organizations: string[];
  pinnedRepos: string[];
  repoHighlights: string[];
  starredRepos: string[];
  recentEvents: string[];
  readmeExcerpt?: string;
}

/** Concrete, human-readable Xiaohongshu scrape result surfaced to the user. */
export interface XhsScrapeView {
  platform: "xiaohongshu";
  configured: boolean;
  collected: boolean;
  synthetic: boolean;
  url?: string;
  statusLabel: string;
  statusTone: BadgeTone;
  strategyLabel: string;
  message: string;
  recoveryTitle?: string;
  recoverySteps: string[];
  requiresRelogin: boolean;
  lastCollectedAt?: string;
  warnings: string[];
  // Raw fields from the legacy CDP pipeline.
  nickname?: string;
  bio?: string;
  noteCount?: number;
  keywordPhrases: string[];
  noteTitles: string[];
}

export interface KeywordGroup {
  source: "github" | "xiaohongshu" | "distilled";
  label: string;
  description: string;
  keywords: string[];
}

export interface StudioInsightsViewModel {
  profile: AgentProfile | null;
  activeJob?: BuildJob;
  latestCompletedJob?: BuildJob;
  hasAnyJobs: boolean;
  hasInsightData: boolean;
  isHistoricalOverride: boolean;
  displayName: string;
  roleLabel: string;
  school: string;
  major: string;
  goal: string;
  targetVision: string;
  summary: string;
  scenarios: Array<{ value: ScenarioSpace; label: string }>;
  privacyTier: PrivacyTier;
  privacyTierLabel: string;
  badges: string[];
  completion: CompletionBreakdown;
  persona: PersonaPack;
  personaProviderLabel: string;
  personaIntro: string;
  sourceAccounts: SourceAccount[];
  configuredSourceCount: number;
  collectedSourceCount: number;
  failedSourceCount: number;
  lastBuildAt?: string;
  buildStatusLabel: string;
  buildStatusTone: BadgeTone;
  buildStrategyLabel: string;
  activeResultLabel: string;
  timeline: ExperienceEvent[];
  skillNodes: KnowledgeGraphNode[];
  topicNodes: KnowledgeGraphNode[];
  pathNodes: KnowledgeGraphNode[];
  evidenceExcerpts: string[];
  githubScrape: GithubScrapeView;
  xhsScrape: XhsScrapeView;
  keywordGroups: KeywordGroup[];
  warningMessages: string[];
  diagnosticHighlights: DiagnosticFact[];
}

const FALLBACK_PERSONA: PersonaPack = {
  archetype: "待生成",
  tone: "等待构建完成后生成",
  personalityAxes: {
    ambition: 0,
    academicPractical: 0,
    warmth: 0,
    directness: 0,
  },
  bannedTopics: [],
  suggestedOpeners: [],
  citationStyle: "优先引用提取证据，再组织自然语言表达。",
};

const EMPTY_COMPLETION: CompletionBreakdown = {
  structured: 0,
  sourceCoverage: 0,
  shadowTraining: 0,
  evidenceDensity: 0,
  total: 0,
};

function unique(values: string[]) {
  return [...new Set(values.filter(Boolean))];
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  return value as Record<string, unknown>;
}

function firstText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number") return String(value);
  if (Array.isArray(value)) {
    for (const item of value) {
      const text = firstText(item);
      if (text) return text;
    }
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    for (const key of ["nickname", "displayName", "display_name", "name", "title", "summary", "text", "value", "bio"]) {
      const text = firstText(record[key]);
      if (text) return text;
    }
  }
  return "";
}

function stringArray(value: unknown) {
  if (typeof value === "string") return [value.trim()].filter(Boolean);
  if (!Array.isArray(value)) return [];
  return value.map((item) => firstText(item)).filter(Boolean);
}

function numberValue(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function clipText(value: string | undefined, limit = 120) {
  const text = (value ?? "").trim();
  if (!text) return "";
  return text.length <= limit ? text : `${text.slice(0, limit - 1)}…`;
}

function redactSensitiveText(value: string | undefined) {
  const text = (value ?? "").trim();
  if (!text) return "";
  return clipText(
    text
      .replace(/https?:\/\/\S+/gi, "[链接]")
      .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[邮箱]")
      .replace(/\b1[3-9]\d{9}\b/g, "[手机号]")
      .replace(/\b(?:wechat|weixin|vx)[:：]?\s*[A-Za-z0-9_-]{4,}\b/gi, "[联系方式]")
      .replace(/@[A-Za-z0-9_.-]+/g, "[账号]")
      .replace(/\s+/g, " "),
    160,
  );
}

function clipList(values: string[], limit: number, perItem = 80) {
  return values.map((item) => clipText(item, perItem)).filter(Boolean).slice(0, limit);
}

function roleLabel(role?: Role) {
  if (role === "senior") return "学长账号";
  if (role === "junior") return "学弟账号";
  return "校园账号";
}

function privacyLabel(tier: PrivacyTier) {
  if (tier === "public") return "公开层";
  if (tier === "handshake") return "握手层";
  return "真人沟通后解锁";
}

function scenarioLabel(value: ScenarioSpace) {
  if (value === "career") return "升学 / 求职";
  if (value === "research") return "科研 / 竞赛";
  return "项目 / 社团协作";
}

function buildStatusMeta(job?: BuildJob): { label: string; tone: BadgeTone } {
  if (!job) return { label: "暂无构建结果", tone: "outline" };
  if (job.status === "completed") return { label: "构建完成", tone: "success" };
  if (job.status === "failed") return { label: "构建失败", tone: "warning" };
  if (job.status === "running") return { label: "构建进行中", tone: "outline" };
  return { label: "任务排队中", tone: "outline" };
}

function strategyLabel(
  value?: NonNullable<NonNullable<BuildJob["diagnostics"]>["strategy"]> | "legacy" | "python" | "synthetic",
) {
  if (value === "legacy") return "旧版 Chrome + CDP";
  if (value === "python") return "Python Collector";
  if (value === "hybrid") return "混合提取";
  if (value === "synthetic") return "合成兜底";
  return "待构建";
}

function findSourceAccount(sourceAccounts: SourceAccount[], platform: SourcePlatform) {
  return sourceAccounts.find((item) => item.platform === platform && item.url.trim());
}

function findSourceResult(
  job: BuildJob | undefined,
  platform: SourcePlatform,
): SourceCollectionDiagnostic | undefined {
  return job?.diagnostics?.sourceResults.find((item) => item.platform === platform);
}

function sourceStatusMeta(
  sourceAccount: SourceAccount | undefined,
  sourceResult: SourceCollectionDiagnostic | undefined,
): { label: string; tone: BadgeTone } {
  if (sourceResult?.status === "collected") return { label: "抓取成功", tone: "success" };
  if (sourceResult?.status === "failed") return { label: "抓取失败", tone: "warning" };
  if (sourceAccount?.url.trim()) return { label: "已授权待提取", tone: "outline" };
  return { label: "尚未授权", tone: "outline" };
}

function safeSourceMessage(
  platform: SourcePlatform,
  sourceAccount: SourceAccount | undefined,
  sourceResult: SourceCollectionDiagnostic | undefined,
) {
  if (sourceResult?.message?.trim()) return sourceResult.message.trim();
  if (sourceAccount?.url.trim()) {
    return platform === "github"
      ? "GitHub 来源已授权，等待最新构建把公开技术信号写入时间轴与技能图谱。"
      : "小红书来源已授权，等待在真实 Chrome 登录态下完成下一次抓取。";
  }
  return platform === "github"
    ? "你还没有为 GitHub 授权来源，当前 Agent 不会包含公开技术证据。"
    : "你还没有为小红书授权来源，当前 Agent 不会包含表达风格与内容主题线索。";
}

/**
 * Merge the concrete per-platform collector debug across all three shapes:
 * single-source (collectorDebug is the platform's signals.debug), hybrid
 * (collectorDebug.fusion[platform].debug), and the always-present per-source
 * diagnostics (sourceResults[platform].debug). Later spreads win, so the
 * richest source (per-source debug) overrides.
 */
function resolvePlatformDebug(job: BuildJob | undefined, platform: SourcePlatform): Record<string, unknown> {
  const collectorDebug = asRecord(job?.diagnostics?.collectorDebug) ?? {};
  const fusion = Array.isArray(collectorDebug.fusion) ? collectorDebug.fusion : [];
  const fusionEntry = fusion.find((entry) => asRecord(entry)?.platform === platform);
  const fusionDebug = asRecord(asRecord(fusionEntry)?.debug) ?? {};
  const sourceDebug = asRecord(findSourceResult(job, platform)?.debug) ?? {};
  return { ...collectorDebug, ...fusionDebug, ...sourceDebug };
}

function isSyntheticDebug(debug: Record<string, unknown>) {
  return debug.synthetic === true || debug.syntheticFallback === true;
}

function buildGithubScrape(input: {
  sourceAccounts: SourceAccount[];
  activeJob?: BuildJob;
}): GithubScrapeView {
  const account = findSourceAccount(input.sourceAccounts, "github");
  const result = findSourceResult(input.activeJob, "github");
  const status = sourceStatusMeta(account, result);
  const debug = resolvePlatformDebug(input.activeJob, "github");
  const profile = asRecord(debug.githubProfile) ?? {};
  const collected = result?.status === "collected";
  const synthetic = result?.strategy === "synthetic" || (collected && !profile.username && isSyntheticDebug(debug));

  const languages = clipList(unique(stringArray(profile.languages)), 12, 24);
  const topics = clipList(unique([...stringArray(profile.topics), ...stringArray(debug.topicHighlights)]), 12, 28);

  return {
    platform: "github",
    configured: Boolean(account?.url.trim()),
    collected,
    synthetic,
    url: account?.url,
    statusLabel: status.label,
    statusTone: status.tone,
    strategyLabel: strategyLabel(result?.strategy),
    message: safeSourceMessage("github", account, result),
    recoveryTitle: result?.recoveryTitle,
    recoverySteps: result?.recoverySteps ?? [],
    requiresRelogin: Boolean(result?.requiresRelogin),
    lastCollectedAt: account?.lastCollectedAt,
    warnings: unique(stringArray(debug.collectionWarnings)).map((item) => redactSensitiveText(item)),
    username: firstText(profile.username) || undefined,
    profileName: firstText(profile.profileName) || undefined,
    bio: redactSensitiveText(firstText(profile.bio)) || undefined,
    repoCount: numberValue(profile.repoCount),
    followers: numberValue(profile.followers),
    following: numberValue(profile.following),
    collectionMode: firstText(profile.collectionMode) || undefined,
    languages,
    topics,
    organizations: clipList(unique(stringArray(profile.organizations)), 8, 40),
    pinnedRepos: clipList(unique(stringArray(profile.pinnedRepos)), 8, 60),
    repoHighlights: clipList(unique(stringArray(profile.repoHighlights)), 6, 120),
    starredRepos: clipList(unique(stringArray(profile.starredRepos)), 8, 60),
    recentEvents: clipList(unique(stringArray(profile.recentEvents)), 6, 80),
    readmeExcerpt: redactSensitiveText(firstText(profile.readmeExcerpt)) || undefined,
  };
}

function buildXhsScrape(input: {
  sourceAccounts: SourceAccount[];
  activeJob?: BuildJob;
}): XhsScrapeView {
  const account = findSourceAccount(input.sourceAccounts, "xiaohongshu");
  const result = findSourceResult(input.activeJob, "xiaohongshu");
  const status = sourceStatusMeta(account, result);
  const debug = resolvePlatformDebug(input.activeJob, "xiaohongshu");
  const resolvedProfile = asRecord(debug.resolvedProfile) ?? {};
  const collected = result?.status === "collected";

  const nickname = firstText(
    resolvedProfile.nickname ?? resolvedProfile.display_name ?? resolvedProfile.displayName ?? resolvedProfile.name,
  );
  const bio = redactSensitiveText(firstText(resolvedProfile.bio ?? resolvedProfile.description ?? resolvedProfile.summary));
  const keywordPhrases = clipList(unique(stringArray(debug.keywordPhrases)), 12, 24);
  const noteTitles = clipList(unique(stringArray(debug.audience)), 6, 60).map((item) => redactSensitiveText(item));

  return {
    platform: "xiaohongshu",
    configured: Boolean(account?.url.trim()),
    collected,
    synthetic: result?.strategy === "synthetic",
    url: account?.url,
    statusLabel: status.label,
    statusTone: status.tone,
    strategyLabel: strategyLabel(result?.strategy),
    message: safeSourceMessage("xiaohongshu", account, result),
    recoveryTitle: result?.recoveryTitle,
    recoverySteps: result?.recoverySteps ?? [],
    requiresRelogin: Boolean(result?.requiresRelogin),
    lastCollectedAt: account?.lastCollectedAt,
    warnings: unique(stringArray(debug.collectionWarnings)).map((item) => redactSensitiveText(item)),
    nickname: nickname || undefined,
    bio: bio || undefined,
    noteCount: numberValue(debug.noteCount),
    keywordPhrases,
    noteTitles: noteTitles.filter(Boolean),
  };
}

function buildKeywordGroups(input: {
  github: GithubScrapeView;
  xhs: XhsScrapeView;
  skillNodes: KnowledgeGraphNode[];
  topicNodes: KnowledgeGraphNode[];
  pathNodes: KnowledgeGraphNode[];
}): KeywordGroup[] {
  const groups: KeywordGroup[] = [
    {
      source: "github",
      label: "GitHub 技术栈与话题",
      description: "从公开仓库语言与 topic 直接抓取的技术关键词。",
      keywords: unique([...input.github.languages, ...input.github.topics]).slice(0, 16),
    },
    {
      source: "xiaohongshu",
      label: "小红书高频关键词",
      description: "从公开笔记标题与标签中提炼的高频表达关键词。",
      keywords: input.xhs.keywordPhrases.slice(0, 16),
    },
    {
      source: "distilled",
      label: "蒸馏技能标签",
      description: "融合多来源后写入技能图谱的能力关键词。",
      keywords: unique(input.skillNodes.filter((node) => node.kind === "skill").map((node) => node.label)).slice(0, 16),
    },
    {
      source: "distilled",
      label: "内容主题",
      description: "多来源共同指向的兴趣与主题方向。",
      keywords: unique(input.topicNodes.map((node) => node.label)).slice(0, 16),
    },
    {
      source: "distilled",
      label: "路径锚点",
      description: "用于路径匹配的方向性锚点关键词。",
      keywords: unique(input.pathNodes.map((node) => node.label)).slice(0, 16),
    },
  ];
  return groups.filter((group) => group.keywords.length > 0);
}

function buildPersonaIntro(input: {
  displayName: string;
  goal: string;
  targetVision: string;
  persona: PersonaPack;
  scenarios: string[];
}) {
  const scenarioText = input.scenarios.length > 0 ? input.scenarios.join("、") : "校园路径咨询";
  const goalText = input.goal || "当前阶段目标";
  const visionText = input.targetVision || goalText;
  return `${input.displayName} 的 Agent 会以“${input.persona.tone}”的方式对话，风格接近“${input.persona.archetype}”。它会围绕 ${goalText} 与 ${visionText} 组织建议，优先覆盖 ${scenarioText}，并尽量先引用已提取证据，再给出自然、像真人的回应。`;
}

export async function buildStudioInsightsViewModel(viewerId: string): Promise<StudioInsightsViewModel> {
  const profile = await getProfileByUserId(viewerId);
  const jobs = await getBuildJobsForViewer(viewerId);

  const activeJob = jobs.find((job) => job.activeResult) ?? jobs.find((job) => job.status === "completed");
  const latestCompletedJob = jobs.find((job) => job.status === "completed");
  const activeSnapshot = activeJob?.resultSnapshot;

  const summary =
    activeSnapshot?.summary?.trim() ||
    profile?.summary?.trim() ||
    activeJob?.summary?.trim() ||
    "完成一次提取构建后，这里会展示你的 Agent 摘要。";
  const targetVision = activeSnapshot?.targetVision?.trim() || profile?.targetVision?.trim() || profile?.goal?.trim() || "";
  const sourceAccounts = activeSnapshot?.sourceAccounts ?? profile?.sourceAccounts ?? [];
  const timeline = activeSnapshot?.experienceTimeline ?? profile?.experienceTimeline ?? [];
  const skillNodes = activeSnapshot?.skillGraph ?? profile?.skillGraph ?? [];
  const topicNodes = skillNodes.filter((node) => node.kind === "topic").slice(0, 12);
  const pathNodes = skillNodes.filter((node) => node.kind === "path").slice(0, 12);
  const evidenceExcerpts = unique(
    (activeSnapshot?.evidence ?? profile?.evidence ?? []).map((item) => redactSensitiveText(item)),
  ).slice(0, 8);
  const scenarios = (activeSnapshot?.scenarios ?? profile?.scenarios ?? []).map((value) => ({
    value,
    label: scenarioLabel(value),
  }));
  const persona = activeSnapshot?.persona ?? profile?.persona ?? FALLBACK_PERSONA;
  const completion = activeSnapshot?.completion ?? profile?.completion ?? EMPTY_COMPLETION;
  const badges = activeSnapshot?.badges ?? profile?.badges ?? [];

  const githubScrape = buildGithubScrape({ sourceAccounts, activeJob });
  const xhsScrape = buildXhsScrape({ sourceAccounts, activeJob });
  const keywordGroups = buildKeywordGroups({
    github: githubScrape,
    xhs: xhsScrape,
    skillNodes,
    topicNodes,
    pathNodes,
  });

  const configuredSourceCount = [githubScrape, xhsScrape].filter((item) => item.configured).length;
  const collectedSourceCount = [githubScrape, xhsScrape].filter((item) => item.statusTone === "success").length;
  const failedSourceCount = [githubScrape, xhsScrape].filter((item) => item.statusTone === "warning").length;

  const warnings = unique([
    ...(activeJob?.diagnostics?.warnings ?? []),
    ...githubScrape.warnings,
    ...xhsScrape.warnings,
  ]).map((item) => redactSensitiveText(item));

  const buildStatus = buildStatusMeta(activeJob);
  const isHistoricalOverride =
    Boolean(activeJob?.activeResult) &&
    Boolean(latestCompletedJob) &&
    activeJob?.id !== latestCompletedJob?.id;

  const diagnosticHighlights: DiagnosticFact[] = [
    {
      label: "当前生效结果",
      value: isHistoricalOverride ? "历史提取结果已被恢复并生效" : "最新完成构建正在生效",
    },
    {
      label: "构建策略",
      value: strategyLabel(activeJob?.diagnostics?.strategy),
    },
    {
      label: "Persona 蒸馏",
      value: personaProviderSummary(activeJob?.diagnostics?.personaProvider),
    },
    {
      label: "来源覆盖",
      value: `${collectedSourceCount}/${configuredSourceCount || 0} 个来源已成功写入`,
    },
    {
      label: "GitHub 抓取方式",
      value: githubScrape.collected ? `${githubScrape.strategyLabel}（${githubScrape.collectionMode || "public"}）` : "本轮未成功抓取",
    },
    {
      label: "小红书内容样本",
      value: xhsScrape.noteCount ? `${xhsScrape.noteCount} 条公开笔记` : "本轮未写入采样结果",
    },
  ].filter((item) => item.value);

  const hasInsightData =
    Boolean(activeJob?.resultSnapshot) ||
    timeline.length > 0 ||
    skillNodes.length > 0 ||
    evidenceExcerpts.length > 0 ||
    Boolean(activeJob?.summary?.trim());

  return {
    profile,
    activeJob,
    latestCompletedJob,
    hasAnyJobs: jobs.length > 0,
    hasInsightData,
    isHistoricalOverride,
    displayName: profile?.displayName || "你的 Agent",
    roleLabel: roleLabel(profile?.role),
    school: profile?.school || "待补充学校信息",
    major: profile?.major || "待补充专业信息",
    goal: profile?.goal || "待补充当前目标",
    targetVision: targetVision || "待补充 3-5 年目标愿景",
    summary,
    scenarios,
    privacyTier: activeSnapshot?.privacyTier ?? profile?.privacyTier ?? "public",
    privacyTierLabel: privacyLabel(activeSnapshot?.privacyTier ?? profile?.privacyTier ?? "public"),
    badges,
    completion,
    persona,
    personaProviderLabel: personaProviderSummary(activeJob?.diagnostics?.personaProvider),
    personaIntro: buildPersonaIntro({
      displayName: profile?.displayName || "这位用户",
      goal: profile?.goal || "当前目标",
      targetVision: targetVision || profile?.goal || "未来路径",
      persona,
      scenarios: scenarios.map((item) => item.label),
    }),
    sourceAccounts,
    configuredSourceCount,
    collectedSourceCount,
    failedSourceCount,
    lastBuildAt: activeJob?.completedAt ?? activeJob?.createdAt,
    buildStatusLabel: buildStatus.label,
    buildStatusTone: buildStatus.tone,
    buildStrategyLabel: strategyLabel(activeJob?.diagnostics?.strategy),
    activeResultLabel: isHistoricalOverride ? "历史覆盖结果" : "最新构建结果",
    timeline,
    skillNodes,
    topicNodes,
    pathNodes,
    evidenceExcerpts,
    githubScrape,
    xhsScrape,
    keywordGroups,
    warningMessages: warnings.filter(Boolean),
    diagnosticHighlights,
  };
}
