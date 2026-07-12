import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type {
  CollectorDebugPayload,
  ExperienceEvent,
  KnowledgeGraphNode,
  PersonalityAxes,
  SourceAccount,
  SourceCollectionDiagnostic,
  SourcePlatform,
} from "./domain";

interface CollectorInput {
  displayName: string;
  school: string;
  major: string;
  goal: string;
  targetVision: string;
  sourceAccounts: SourceAccount[];
  personalityAxes: PersonalityAxes;
  bannedTopics: string[];
}

export interface CollectorSignals {
  summary: string;
  evidence: string[];
  topics: string[];
  skills: string[];
  experienceTimeline: ExperienceEvent[];
  skillGraph: KnowledgeGraphNode[];
  personaHint: {
    archetype: string;
    tone: string;
    suggestedOpeners: string[];
  };
  debug?: CollectorDebugPayload;
}

export interface CollectorBridgeResult {
  signals: CollectorSignals;
  strategy: "legacy" | "python" | "synthetic" | "hybrid";
  warnings: string[];
  sourceResults: SourceCollectionDiagnostic[];
}

interface CollectorOutput {
  success: boolean;
  signals?: CollectorSignals;
  error?: string;
}

interface LegacyPipelineOutput {
  success?: boolean;
  profile?: Record<string, unknown>;
  collection_status?: {
    success?: boolean;
    warnings?: string[];
  };
  collection_diagnostics?: {
    platforms?: string[];
  };
  platforms?: string[];
}

interface LegacyBridgeSourceResult {
  platform?: string;
  input?: {
    identifier?: string;
    display_name_hint?: string | null;
  };
  resolved_profile?: Record<string, unknown>;
  notes?: Array<Record<string, unknown>>;
  diagnostics?: Record<string, unknown>;
  extraction_status?: {
    success?: boolean;
    partial?: boolean;
    failure_reason?: string;
    warnings?: string[];
  };
}

interface LegacyBridgeOutput {
  success?: boolean;
  action?: string;
  error?: string;
  ready?: boolean;
  message?: string;
  markers?: Record<string, unknown>;
  loginSummary?: string;
  cdp?: Record<string, unknown>;
  results?: LegacyBridgeSourceResult[];
}

interface CollectorRunResult {
  signals: CollectorSignals | null;
  debug?: CollectorDebugPayload;
}

export interface XhsSessionActionResult {
  ok: boolean;
  ready: boolean;
  message: string;
  action: "open-login" | "verify-login";
  markers?: Record<string, unknown>;
  loginSummary?: string;
  debug?: CollectorDebugPayload;
}

async function runLegacyBridgeAction(input: {
  action: "open-login" | "verify-login" | "collect";
  payload?: Record<string, unknown>;
}): Promise<{
  parsed: LegacyBridgeOutput | null;
  exitCode: number | null;
  stderr: string;
  stdout: string;
  legacyDir: string | null;
  legacyBridgeScript: string;
}> {
  const legacyBridgeScript = resolveLegacyBridgeScript();
  if (!fs.existsSync(legacyBridgeScript)) {
    return {
      parsed: null,
      exitCode: -1,
      stderr: "bridge_script_not_found",
      stdout: "",
      legacyDir: null,
      legacyBridgeScript,
    };
  }

  const legacyDir = resolveLegacyPipelineDirSafe() ?? resolveLegacyPipelineDir();
  if (!legacyDir) {
    return {
      parsed: null,
      exitCode: -1,
      stderr: "pipeline_not_found",
      stdout: "",
      legacyDir: null,
      legacyBridgeScript,
    };
  }

  const pythonBin = process.env.REFUDAN_PYTHON_BIN || "python";
  const tempFile = path.join(
    os.tmpdir(),
    `refudan-xhs-bridge-${input.action}-${Date.now()}-${Math.random().toString(36).slice(2)}.json`,
  );
  const payload = input.payload ?? {};
  fs.writeFileSync(tempFile, JSON.stringify(payload), "utf8");

  try {
    const result = await spawnJsonProcess(
      pythonBin,
      [legacyBridgeScript, "--action", input.action, "--json-file", tempFile, "--json-output"],
      path.dirname(path.dirname(legacyBridgeScript)),
    );
    return {
      ...result,
      parsed: parseLastJson<LegacyBridgeOutput>(result.stdout),
      legacyDir,
      legacyBridgeScript,
    };
  } finally {
    try {
      fs.unlinkSync(tempFile);
    } catch {
      // ignore temp cleanup failure
    }
  }
}

function unique(items: string[]) {
  return [...new Set(items.filter(Boolean))];
}

function looksLikeValidPersonaName(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.length <= 2 && /[\uE000-\uF8FF\u{1F300}-\u{1FAFF}]/u.test(trimmed)) return false;
  if (/^[^\p{L}\p{N}]+$/u.test(trimmed)) return false;
  return true;
}

function firstText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) {
    for (const item of value) {
      const text = firstText(item);
      if (text) return text;
    }
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const candidates = ["label", "title", "name", "text", "summary", "value"];
    for (const key of candidates) {
      const text = firstText(record[key]);
      if (text) return text;
    }
  }
  return "";
}

function stringArray(value: unknown): string[] {
  if (typeof value === "string") return [value.trim()].filter(Boolean);
  if (!Array.isArray(value)) return [];
  return value.map((item) => firstText(item)).filter(Boolean);
}

function numericValue(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function objectValue(value: unknown): CollectorDebugPayload | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  return value as CollectorDebugPayload;
}

function trimDiagnosticText(value: string, limit = 600): string {
  return value.replace(/\s+/g, " ").trim().slice(0, limit);
}

function mergeDebugPayload(
  ...payloads: Array<CollectorDebugPayload | undefined>
): CollectorDebugPayload | undefined {
  const merged = Object.assign({}, ...payloads.filter(Boolean));
  return Object.keys(merged).length > 0 ? merged : undefined;
}

function resolveProjectRoot(): string {
  return path.resolve(process.cwd(), "..", "..");
}

function resolveCollectorScript(): string {
  return path.resolve(resolveProjectRoot(), "services", "profile-collector", "app", "main.py");
}

function resolveLegacyBridgeScript(): string {
  return path.resolve(resolveProjectRoot(), "services", "profile-collector", "app", "xhs_legacy_bridge.py");
}

function resolveLegacyPipelineDirSafe(): string | null {
  const fallbacks = [
    process.env.REFUDAN_LEGACY_XHS_PIPELINE_DIR,
    "D:\\GitHub项目2\\REFUDAN\\re_fdu-main\\re_fdu-main\\services\\profile-extraction",
  ].filter(Boolean) as string[];

  for (const candidate of fallbacks) {
    if (fs.existsSync(path.join(candidate, "run_pipeline.py"))) {
      return candidate;
    }
  }
  return null;
}

function resolveLegacyPipelineDir(): string | null {
  const configured = process.env.REFUDAN_LEGACY_XHS_PIPELINE_DIR;
  const fallback = "D:\\GitHub项目2\\REFUDAN\\re_fdu-main\\re_fdu-main\\services\\profile-extraction";
  const candidate = configured || fallback;
  if (!candidate) return null;
  return fs.existsSync(path.join(candidate, "run_pipeline.py")) ? candidate : null;
}

function platformFromUrl(url: string): SourcePlatform {
  return url.includes("github") ? "github" : "xiaohongshu";
}

function topicList(input: CollectorInput, extraTopics: string[] = []): string[] {
  return unique([
    input.goal,
    input.targetVision || "path planning",
    input.major,
    ...extraTopics,
  ]).slice(0, 6);
}

function normalizeKeyword(value: string) {
  return value
    .trim()
    .replace(/[|/]+/g, " ")
    .replace(/[，。；、,.!?？！]+/g, " ")
    .replace(/\s+/g, " ");
}

function keepKeyword(value: string) {
  const normalized = normalizeKeyword(value);
  if (!normalized) return false;
  if (normalized.length < 2) return false;
  const lower = normalized.toLowerCase();
  if (
    lower === "xiaohongshu" ||
    lower === "github" ||
    lower === "note" ||
    lower === "public note archive" ||
    lower === "xhs profile evidence"
  ) {
    return false;
  }
  return true;
}

function topKeywordPhrases(rawValues: string[], limit = 6) {
  const filtered = rawValues.map(normalizeKeyword).filter(keepKeyword);
  const counts = new Map<string, number>();
  for (const value of filtered) {
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((left, right) => right[1] - left[1] || left[0].length - right[0].length)
    .map(([value]) => value)
    .slice(0, limit);
}

function keywordSkillHints(keywords: string[]) {
  const dictionary: Array<{ matcher: RegExp; labels: string[] }> = [
    { matcher: /编程|代码|python|算法|开发/i, labels: ["编程实践", "技术表达"] },
    { matcher: /数据|分析|处理|建模/i, labels: ["数据处理", "结构化分析"] },
    { matcher: /学习|方法|习惯|成长/i, labels: ["学习方法论", "经验复盘"] },
    { matcher: /效率|总结|规划|时间/i, labels: ["节奏规划", "执行管理"] },
  ];

  const hits: string[] = [];
  for (const keyword of keywords) {
    for (const item of dictionary) {
      if (item.matcher.test(keyword)) {
        hits.push(...item.labels);
      }
    }
  }
  return unique(hits).slice(0, 6);
}

function xhsToneFromKeywords(keywords: string[]) {
  const hasStudy = keywords.some((item) => /学习|方法|习惯|总结|规划/i.test(item));
  const hasCoding = keywords.some((item) => /编程|代码|开发|数据|算法/i.test(item));
  if (hasStudy && hasCoding) return "真诚、校园化、偏方法论，带一点技术学习分享感";
  if (hasStudy) return "真诚、细致、像在分享个人学习经验";
  if (hasCoding) return "自然、直接、偏技术学习记录";
  return "natural, contextual, and campus-native";
}

function xhsArchetypeFromKeywords(keywords: string[]) {
  const hasStudy = keywords.some((item) => /学习|方法|习惯|规划/i.test(item));
  const hasCoding = keywords.some((item) => /编程|代码|数据|开发|算法/i.test(item));
  if (hasStudy && hasCoding) return "技术学习型分享者";
  if (hasStudy) return "方法论型校园记录者";
  if (hasCoding) return "技术入门型创作者";
  return "social proof mentor";
}

function xhsKeywordSummary(input: CollectorInput, displayName: string, keywords: string[]) {
  if (keywords.length === 0) {
    return `${displayName} 的小红书内容目前主要提供了基础社媒存在信号，已被用来补充 ${input.goal} 阶段的表达风格。`;
  }
  return `${displayName} 在小红书上高频围绕 ${keywords.slice(0, 4).join("、")} 进行表达，这些关键词被用来塑造其在 ${input.goal} 场景下更真实的学习与交流画像。`;
}

function xhsKeywordOpeners(input: CollectorInput, keywords: string[]) {
  const firstKeyword = keywords[0];
  const secondKeyword = keywords[1];
  return unique([
    firstKeyword ? `如果把你在小红书上最常分享的“${firstKeyword}”继续延展，它最能证明你在哪个方向已经形成稳定方法论？` : "",
    secondKeyword ? `你在“${secondKeyword}”上的表达更像经验分享还是踩坑复盘？这会怎样影响你面对 ${input.goal} 时的判断方式？` : "",
    `围绕 ${input.goal}，你最希望别人先看到你在哪个真实关键词上的长期积累？`,
  ]).slice(0, 4);
}

function keywordPathLabels(keywords: string[]) {
  return keywords.slice(0, 3).map((keyword, index) => ({
    id: `xhs-path-${index}-${keyword}`,
    label: `${keyword} 导向`,
    kind: "path" as const,
    weight: Number((0.58 + index * 0.03).toFixed(2)),
    relations: keywords.filter((item) => item !== keyword).slice(0, 2),
  }));
}

function buildTimeline(
  input: CollectorInput,
  skills: string[],
  topics: string[],
  summary: string,
): ExperienceEvent[] {
  return [
    {
      id: `timeline-${input.displayName}-1`,
      title: `${input.goal} preparation`,
      organization: input.school,
      stage: "current",
      startedAt: "2026-01",
      summary,
      schoolTier: 5,
      majorCluster: input.major.toLowerCase().includes("math") || input.major.includes("数学") ? 5 : 4,
      domain: input.goal.includes("intern") || input.goal.includes("实习") ? 5 : 4,
      organizationType: 2,
      roleType: 3,
      phase: 2,
      skills: skills.slice(0, 4),
      outcomes: topics.slice(0, 3),
    },
    {
      id: `timeline-${input.displayName}-2`,
      title: `${input.targetVision || input.goal} reverse planning`,
      organization: "REFUDAN Persona Builder",
      stage: "future",
      startedAt: "2027-01",
      summary: "Turn the target vision into explicit decisions, proof points, and next actions.",
      schoolTier: 4,
      majorCluster: 4,
      domain: 4,
      organizationType: 4,
      roleType: 4,
      phase: 4,
      skills: ["path planning", "evidence organization", "priority judgment"],
      outcomes: ["action plan", "ice-breaking brief", "handoff readiness"],
    },
  ];
}

function buildGraph(skills: string[], topics: string[]): KnowledgeGraphNode[] {
  return [
    ...skills.slice(0, 5).map((skill, index) => ({
      id: `skill-${index}-${skill}`,
      label: skill,
      kind: "skill" as const,
      weight: Number((0.72 + index * 0.04).toFixed(2)),
      relations: topics.slice(0, 2),
    })),
    ...topics.slice(0, 3).map((topic, index) => ({
      id: `topic-${index}-${topic}`,
      label: topic,
      kind: "topic" as const,
      weight: Number((0.66 + index * 0.03).toFixed(2)),
      relations: skills.slice(0, 2),
    })),
  ];
}

function cloneInputWithSources(input: CollectorInput, sourceAccounts: SourceAccount[]): CollectorInput {
  return {
    ...input,
    sourceAccounts,
  };
}

function dedupeTimeline(events: ExperienceEvent[]) {
  const seen = new Set<string>();
  const merged: ExperienceEvent[] = [];
  for (const event of events) {
    const key = `${event.stage}:${event.title}:${event.organization}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(event);
  }
  return merged;
}

function mergeGraphSets(graphs: KnowledgeGraphNode[][]): KnowledgeGraphNode[] {
  const merged = new Map<string, KnowledgeGraphNode>();
  for (const graph of graphs) {
    for (const node of graph) {
      const key = `${node.kind}:${node.label.toLowerCase()}`;
      const existing = merged.get(key);
      if (!existing) {
        merged.set(key, {
          ...node,
          relations: unique(node.relations),
        });
        continue;
      }
      merged.set(key, {
        ...existing,
        weight: Math.max(existing.weight, node.weight),
        relations: unique([...existing.relations, ...node.relations]),
      });
    }
  }
  return [...merged.values()].slice(0, 18);
}

function xhsKeywordPhrasesFromSignals(signals: CollectorSignals | undefined) {
  const debug = objectValue(signals?.debug);
  return stringArray(debug?.keywordPhrases);
}

function mergePartialSignals(
  input: CollectorInput,
  partials: Array<{
    platform: SourcePlatform;
    strategy: "legacy" | "python";
    signals: CollectorSignals;
  }>,
): CollectorSignals {
  if (partials.length === 1) {
    return partials[0].signals;
  }

  const topics = unique(partials.flatMap((item) => item.signals.topics)).slice(0, 8);
  const skills = unique(partials.flatMap((item) => item.signals.skills)).slice(0, 8);
  const evidence = unique([
    `${input.displayName} completed multi-source fusion from ${partials.map((item) => item.platform).join(" + ")}`,
    ...partials.flatMap((item) => item.signals.evidence),
  ]).slice(0, 8);
  const experienceTimeline = dedupeTimeline(
    partials.flatMap((item) =>
      item.signals.experienceTimeline.map((event) => ({
        ...event,
        id: `${item.platform}-${event.id}`,
      })),
    ),
  );
  const skillGraph = mergeGraphSets(partials.map((item) => item.signals.skillGraph));

  const githubSignals = partials.find((item) => item.platform === "github")?.signals;
  const xhsSignals = partials.find((item) => item.platform === "xiaohongshu")?.signals;
  const xhsKeywords = xhsKeywordPhrasesFromSignals(xhsSignals);
  const githubThemes = stringArray(objectValue(githubSignals?.debug)?.pathThemes).slice(0, 2);
  const summary = xhsKeywords.length > 0
    ? `${input.displayName} 的 Agent 结合 GitHub 公开技术证据与小红书内容信号构建而成。目前最稳定的小红书关键词包括 ${xhsKeywords.slice(0, 4).join("、")}，用于补强其在 ${input.goal} 场景下的真实表达风格与方法论画像。`
    : `${input.displayName}'s agent blends GitHub public proof with Xiaohongshu expression signals for ${input.goal}, anchored to ${input.targetVision || input.goal}.`;

  return {
    summary,
    evidence: unique([
      ...evidence,
      ...(xhsKeywords.length > 0 ? [`xhs keywords: ${xhsKeywords.join(" / ")}`] : []),
      ...(githubThemes.length > 0 ? [`github themes: ${githubThemes.join(" / ")}`] : []),
    ]).slice(0, 10),
    topics,
    skills,
    experienceTimeline,
    skillGraph,
    personaHint: {
      archetype:
        githubSignals && xhsSignals
          ? `${githubSignals.personaHint.archetype} x ${xhsSignals.personaHint.archetype}`
          : partials[0].signals.personaHint.archetype,
      tone:
        githubSignals && xhsSignals
          ? `${githubSignals.personaHint.tone}; with ${xhsSignals.personaHint.tone}`
          : partials[0].signals.personaHint.tone,
      suggestedOpeners: unique(partials.flatMap((item) => item.signals.personaHint.suggestedOpeners)).slice(0, 4),
    },
    debug: {
      fusion: partials.map((item) => ({
        platform: item.platform,
        strategy: item.strategy,
        summary: item.signals.summary,
        debug: item.signals.debug,
      })),
    },
  };
}

function syntheticSignals(input: CollectorInput): CollectorSignals {
  const sourceLabels = input.sourceAccounts.map((item) => item.platform).join(" + ");
  const topics = topicList(input, [
    input.sourceAccounts.some((item) => item.platform === "github") ? "engineering evidence" : "structured notes",
    input.sourceAccounts.some((item) => item.platform === "xiaohongshu") ? "social style" : "clarity",
  ]);
  const skills = unique([
    "path decomposition",
    "experience synthesis",
    input.sourceAccounts.some((item) => item.platform === "github") ? "project evidence" : "question framing",
    input.sourceAccounts.some((item) => item.platform === "xiaohongshu") ? "content expression" : "interview prep",
  ]);
  const summary = `${input.displayName}'s agent is generated from ${sourceLabels} and manual profile inputs, with an active focus on ${input.goal} and ${input.targetVision || "the next 3-5 year path"}.`;

  return {
    summary,
    evidence: [
      `${input.displayName} authorized ${sourceLabels || "manual"} sources`,
      `school / major: ${input.school} / ${input.major}`,
      `target vision: ${input.targetVision || input.goal}`,
    ],
    topics,
    skills,
    experienceTimeline: buildTimeline(input, skills, topics, summary),
    skillGraph: buildGraph(skills, topics),
    personaHint: {
      archetype: input.personalityAxes.ambition > 70 ? "frontier explorer" : "steady builder",
      tone: input.personalityAxes.warmth > 60 ? "warm, professional, and human" : "clear, rational, and bounded",
      suggestedOpeners: [
        `If we split '${input.goal}' into the next 8 weeks, which move should be validated first?`,
        "Would you rather see the closest path first, or a branch-path contrast with higher decision value?",
      ],
    },
    debug: {
      synthetic: true,
      sourceLabels,
      personalityAxes: input.personalityAxes,
      bannedTopics: input.bannedTopics,
    },
  };
}

function legacySignalsFromProfile(
  input: CollectorInput,
  payload: LegacyPipelineOutput,
): CollectorSignals | null {
  const profile = payload.profile;
  if (!profile) return null;

  const basicInfo = (profile.basic_info as Record<string, unknown> | undefined) ?? {};
  const inferred = (profile.inferred_signals as Record<string, unknown> | undefined) ?? {};
  const style = (profile.style_profile as Record<string, unknown> | undefined) ?? {};
  const platforms = stringArray(profile.platforms_used ?? payload.platforms ?? payload.collection_diagnostics?.platforms);
  const notes = Array.isArray(profile.notes) ? (profile.notes as Array<Record<string, unknown>>) : [];
  const rawKeywords = [
    ...notes.flatMap((note) => stringArray(note.tags)),
    ...notes.map((note) => firstText(note.title)),
    ...notes.map((note) => firstText(note.text)),
    ...stringArray(profile.content_topics),
    ...stringArray(inferred.interests),
  ];
  const keywordPhrases = topKeywordPhrases(rawKeywords, 6);
  const inferredSkillHints = keywordSkillHints(keywordPhrases);
  const topics = unique([
    ...keywordPhrases,
    ...stringArray(profile.content_topics),
    ...stringArray(inferred.interests),
    ...stringArray(inferred.career_domains),
    input.goal,
    input.targetVision,
  ]).slice(0, 6);
  const skills = unique([
    ...inferredSkillHints,
    ...stringArray(inferred.skills_inferred),
    ...stringArray(inferred.capability_keywords),
    ...stringArray(profile.limitations).map((item) => `guardrail:${item}`),
  ]).slice(0, 6);

  const nickname = firstText(basicInfo.display_name);
  const display = looksLikeValidPersonaName(nickname) ? nickname : input.displayName;
  const bio = firstText(basicInfo.bio);
  const audience = stringArray((profile.audience_guess as Record<string, unknown> | undefined)?.audience_tags);
  const warnings = payload.collection_status?.warnings ?? [];
  const noteCount = numericValue((profile.diagnostics as Record<string, unknown> | undefined)?.note_count) ?? notes.length;

  const summary =
    bio ||
    xhsKeywordSummary(input, display, keywordPhrases);

  return {
    summary,
    evidence: unique([
      `legacy pipeline platforms: ${platforms.join(", ") || "manual"}`,
      ...(keywordPhrases.length > 0 ? [`xhs keywords: ${keywordPhrases.join(" / ")}`] : []),
      ...(noteCount ? [`xhs note count: ${noteCount}`] : []),
      ...topics.slice(0, 2).map((topic) => `topic: ${topic}`),
      ...audience.slice(0, 2).map((item) => `audience: ${item}`),
      ...warnings.slice(0, 2).map((item) => `warning: ${item}`),
    ]).slice(0, 6),
    topics: topics.length > 0 ? topics : topicList(input),
    skills: skills.length > 0 ? skills : ["path synthesis", "profile extraction"],
    experienceTimeline: [
      ...buildTimeline(
        input,
        skills.length > 0 ? skills : ["path synthesis", "profile extraction"],
        topics.length > 0 ? topics : topicList(input),
        summary,
      ),
      ...(keywordPhrases.length > 0
        ? [
            {
              id: `xhs-keyword-${input.displayName}-signal`,
              title: "小红书内容关键词画像",
              organization: "Xiaohongshu public notes",
              stage: "expression",
              startedAt: "2026-01",
              summary: `${display} 在小红书上的公开内容高频出现 ${keywordPhrases.slice(0, 4).join("、")}，这些关键词被用作当前 Agent 的表达与方法论锚点。`,
              schoolTier: 4,
              majorCluster: input.major.toLowerCase().includes("math") || input.major.includes("数学") ? 5 : 4,
              domain: 4,
              organizationType: 3,
              roleType: 3,
              phase: 3,
              skills: (skills.length > 0 ? skills : ["path synthesis", "profile extraction"]).slice(0, 4),
              outcomes: keywordPhrases.slice(0, 4),
            } satisfies ExperienceEvent,
          ]
        : []),
    ],
    skillGraph: [
      ...buildGraph(
        skills.length > 0 ? skills : ["path synthesis", "profile extraction"],
        topics.length > 0 ? topics : topicList(input),
      ),
      ...keywordPathLabels(keywordPhrases),
    ],
    personaHint: {
      archetype: xhsArchetypeFromKeywords(keywordPhrases) || firstText(style.archetype) || "evidence-backed mentor",
      tone: xhsToneFromKeywords(keywordPhrases) || firstText(style.communication_style) || "professional, specific, and natural",
      suggestedOpeners: xhsKeywordOpeners(input, keywordPhrases),
    },
    debug: {
      legacyPlatforms: platforms,
      collectionWarnings: warnings,
      keywordPhrases,
      noteCount,
      audience,
    },
  };
}

function parseLastJson<T>(stdout: string): T | null {
  const lines = stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    try {
      return JSON.parse(lines[index]) as T;
    } catch {
      // continue
    }
  }
  return null;
}

async function spawnJsonProcess(
  pythonBin: string,
  args: string[],
  cwd: string,
): Promise<{ stdout: string; stderr: string; exitCode: number | null }> {
  return new Promise((resolve) => {
    const processRef = spawn(pythonBin, args, {
      cwd,
      windowsHide: true,
      env: {
        ...process.env,
        PYTHONUTF8: "1",
        PYTHONIOENCODING: "utf-8",
      },
    });

    let stdout = "";
    let stderr = "";

    processRef.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });

    processRef.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });

    processRef.on("error", (error) => {
      resolve({
        stdout,
        stderr: `${stderr}\n${error.message}`,
        exitCode: -1,
      });
    });

    processRef.on("close", (exitCode) => {
      resolve({ stdout, stderr, exitCode });
    });
  });
}

async function runLegacyCollector(input: CollectorInput): Promise<CollectorRunResult> {
  if (process.env.REFUDAN_USE_LEGACY_PIPELINE === "false") {
    return {
      signals: null,
      debug: {
        collector: "legacy",
        skipped: "REFUDAN_USE_LEGACY_PIPELINE=false",
      },
    };
  }
  const payload = {
    displayName: input.displayName,
    school: input.school,
    major: input.major,
    goal: input.goal,
    targetVision: input.targetVision,
    sources: input.sourceAccounts.map((source) => ({
      platform: source.platform,
      url: source.url,
    })),
    personalityAxes: input.personalityAxes,
    bannedTopics: input.bannedTopics,
  };
  const { parsed, stdout, stderr, exitCode, legacyDir, legacyBridgeScript } =
    await runLegacyBridgeAction({
      action: "collect",
      payload,
    });

  if (!legacyDir) {
    return {
      signals: null,
      debug: {
        collector: "legacy",
        reason:
          stderr === "bridge_script_not_found"
            ? "bridge_script_not_found"
            : "pipeline_not_found",
        configuredDir: process.env.REFUDAN_LEGACY_XHS_PIPELINE_DIR || null,
        script: legacyBridgeScript,
      },
    };
  }

  if (exitCode !== 0) {
    return {
      signals: null,
      debug: {
        collector: "legacy",
        reason: "process_exit",
        exitCode,
        cwd: path.dirname(path.dirname(legacyBridgeScript)),
        stderr: trimDiagnosticText(stderr),
      },
    };
  }
  if (!parsed) {
    return {
      signals: null,
      debug: {
        collector: "legacy",
        reason: "invalid_json_output",
        stdoutPreview: trimDiagnosticText(stdout),
      },
    };
  }

  const successfulResult = (parsed.results ?? []).find((item) => item.extraction_status?.success);
  if (!successfulResult) {
    const firstFailure = parsed.results?.[0];
    return {
      signals: null,
      debug: mergeDebugPayload(
        {
          collector: "legacy",
          reason: parsed.error ? "bridge_error" : "no_structured_output",
          cwd: legacyDir,
          bridgeScript: legacyBridgeScript,
          bridgeError: parsed.error,
          stderr: trimDiagnosticText(stderr),
        },
        objectValue(parsed.cdp),
        objectValue(firstFailure?.diagnostics),
        {
          failureReason: firstFailure?.extraction_status?.failure_reason,
          failureWarnings: firstFailure?.extraction_status?.warnings ?? [],
        },
      ),
    };
  }

  const legacyProfile: LegacyPipelineOutput = {
    success: true,
    profile: {
      basic_info: {
        display_name:
          firstText(successfulResult.resolved_profile?.nickname) || input.displayName,
        bio: firstText(successfulResult.resolved_profile?.bio),
      },
      platforms_used: ["xiaohongshu"],
      content_topics: unique([
        input.goal,
        input.targetVision,
        input.major,
        ...((successfulResult.notes ?? [])
          .flatMap((note) => stringArray(note.tags).concat(firstText(note.title)))
          .slice(0, 6)),
      ]),
      inferred_signals: {
        skills_inferred: unique([
          "social storytelling",
          "experience narration",
          "campus path reflection",
        ]).slice(0, 6),
        capability_keywords: ["xhs profile evidence", "public note archive"],
        interests: unique(
          (successfulResult.notes ?? [])
            .flatMap((note) => stringArray(note.tags))
            .slice(0, 6),
        ),
        career_domains: [input.goal, input.targetVision].filter(Boolean),
      },
      style_profile: {
        archetype: "social proof mentor",
        communication_style: "natural, contextual, and campus-native",
      },
      audience_guess: {
        audience_tags: unique(
          (successfulResult.notes ?? [])
            .map((note) => firstText(note.title))
            .filter(Boolean)
            .slice(0, 3),
        ),
      },
      notes: successfulResult.notes ?? [],
      diagnostics: successfulResult.diagnostics ?? {},
    },
    collection_status: {
      success: true,
      warnings: successfulResult.extraction_status?.warnings ?? [],
    },
    collection_diagnostics: {
      platforms: ["xiaohongshu"],
    },
    platforms: ["xiaohongshu"],
  };

  return {
    signals: legacySignalsFromProfile(input, legacyProfile),
    debug: mergeDebugPayload(
      {
        collector: "legacy",
        cwd: legacyDir,
        exitCode,
        platforms: ["xiaohongshu"],
        collectionWarnings: successfulResult.extraction_status?.warnings ?? [],
      },
      objectValue(parsed.cdp),
      objectValue(successfulResult.diagnostics),
      {
        resolvedProfile: successfulResult.resolved_profile,
        noteCount: Array.isArray(successfulResult.notes) ? successfulResult.notes.length : 0,
      },
    ),
  };
}

async function runLocalCollector(input: CollectorInput): Promise<CollectorRunResult> {
  if (process.env.REFUDAN_USE_PYTHON_COLLECTOR === "false") {
    return {
      signals: null,
      debug: {
        collector: "python",
        skipped: "REFUDAN_USE_PYTHON_COLLECTOR=false",
      },
    };
  }

  const script = resolveCollectorScript();
  if (!fs.existsSync(script)) {
    return {
      signals: null,
      debug: {
        collector: "python",
        reason: "script_not_found",
        script,
      },
    };
  }

  const pythonBin = process.env.REFUDAN_PYTHON_BIN || "python";
  const tempFile = path.join(
    os.tmpdir(),
    `refudan-collector-${Date.now()}-${Math.random().toString(36).slice(2)}.json`,
  );

  const payload = {
    displayName: input.displayName,
    school: input.school,
    major: input.major,
    goal: input.goal,
    targetVision: input.targetVision,
    sources: input.sourceAccounts.map((item) => ({
      platform: item.platform || platformFromUrl(item.url),
      url: item.url,
    })),
    personalityAxes: input.personalityAxes,
    bannedTopics: input.bannedTopics,
  };

  fs.writeFileSync(tempFile, JSON.stringify(payload), "utf8");
  try {
    const { stdout, stderr, exitCode } = await spawnJsonProcess(
      pythonBin,
      [script, "--json-file", tempFile, "--json-output"],
      path.dirname(path.dirname(script)),
    );
    if (exitCode !== 0) {
      return {
        signals: null,
        debug: {
          collector: "python",
          reason: "process_exit",
          exitCode,
          script,
          stderr: trimDiagnosticText(stderr),
        },
      };
    }
    const parsed = parseLastJson<CollectorOutput>(stdout);
    if (!parsed?.success || !parsed.signals) {
      return {
        signals: null,
        debug: {
          collector: "python",
          reason: "invalid_json_output",
          script,
          stdoutPreview: trimDiagnosticText(stdout),
        },
      };
    }
    return {
      signals: parsed.signals,
      debug: mergeDebugPayload(
        {
          collector: "python",
          script,
          exitCode,
        },
        objectValue(parsed.signals.debug),
      ),
    };
  } finally {
    try {
      fs.unlinkSync(tempFile);
    } catch {
      // ignore temp cleanup failure
    }
  }
}

function buildSyntheticSourceResults(input: CollectorInput): CollectorBridgeResult["sourceResults"] {
  return input.sourceAccounts.map((item) => ({
    platform: item.platform,
    url: item.url,
    status: item.platform === "github" ? "collected" : "failed",
    message:
      item.platform === "github"
        ? "GitHub source was synthesized from the available public profile inputs."
        : "Xiaohongshu collector is not connected in the local scaffold. Re-login to the legacy CDP session and retry.",
    recoverable: item.platform === "xiaohongshu",
    strategy: "synthetic" as const,
    failureCode: item.platform === "xiaohongshu" ? "xhs_login_required" : "synthetic_fallback",
    recoveryTitle:
      item.platform === "xiaohongshu"
        ? "需要恢复小红书登录会话"
        : "当前使用了合成兜底结果",
    recoverySteps:
      item.platform === "xiaohongshu"
        ? [
            "在旧版 Chrome + CDP 会话中重新完成小红书登录。",
            "回到 Agent Studio，点击“仅重试失败来源”。",
            "如果 GitHub 已成功，无需重跑全部来源。",
          ]
        : [
            "补充更多公开资料或恢复失败来源后重建。",
            "优先保证至少 1 个真实来源抓取成功，再发布到 Plaza。",
          ],
    retryAction: item.platform === "xiaohongshu" ? "retry_failed_sources" : "rebuild_from_vault",
    requiresRelogin: item.platform === "xiaohongshu",
    debug: {
      syntheticFallback: true,
    },
  }));
}

export async function runCollectorBridge(input: CollectorInput): Promise<CollectorBridgeResult> {
  const githubSources = input.sourceAccounts.filter((item) => item.platform === "github");
  const xhsSources = input.sourceAccounts.filter((item) => item.platform === "xiaohongshu");
  const warnings: string[] = [];
  const partials: Array<{
    platform: SourcePlatform;
    strategy: "legacy" | "python";
    signals: CollectorSignals;
  }> = [];
  const sourceResults: CollectorBridgeResult["sourceResults"] = [];

  if (githubSources.length > 0) {
    const githubInput = cloneInputWithSources(input, githubSources);
    const githubResult = await runLocalCollector(githubInput);
    const githubFailureCode =
      githubResult.debug?.reason === "script_not_found"
        ? ("python_collector_unavailable" as const)
        : ("github_profile_unavailable" as const);
    const githubRetryAction =
      githubResult.debug?.reason === "script_not_found"
        ? ("rebuild_from_vault" as const)
        : ("retry_failed_sources" as const);
    if (githubResult.signals) {
      partials.push({
        platform: "github",
        strategy: "python",
        signals: githubResult.signals,
      });
      sourceResults.push(
        ...githubSources.map((item) => ({
          platform: item.platform,
          url: item.url,
          status: "collected" as const,
          message: "GitHub source was collected through the Python collector.",
          recoverable: false,
          strategy: "python" as const,
          retryAction: "rebuild_from_vault" as const,
          requiresRelogin: false,
          debug: githubResult.debug,
        })),
      );
    } else {
      warnings.push("GitHub collector did not return structured output. The profile will continue without GitHub proof until you retry.");
      sourceResults.push(
        ...githubSources.map((item) => ({
          platform: item.platform,
          url: item.url,
          status: "failed" as const,
          message: "GitHub public profile could not be parsed. Check the URL or retry later if the profile is temporarily unavailable.",
          recoverable: true,
          strategy: "python" as const,
          failureCode: githubFailureCode,
          recoveryTitle:
            githubResult.debug?.reason === "script_not_found"
              ? "本地 GitHub collector 不可用"
              : "GitHub 主页暂时不可解析",
          recoverySteps:
            githubResult.debug?.reason === "script_not_found"
              ? [
                  "检查 Python collector 脚本是否存在并可执行。",
                  "确认当前环境可运行 profile-collector 服务。",
                  "恢复后重新运行建档任务。",
                ]
              : [
                  "检查 GitHub URL 是否为公开 profile 页面。",
                  "稍后重试，或先保存来源后使用“仅重试失败来源”。",
                  "若 profile 私有或受限，请更换为可公开访问链接。",
                ],
          retryAction: githubRetryAction,
          requiresRelogin: false,
          debug: mergeDebugPayload(githubResult.debug, {
            collector: "python",
            reason: "no_structured_output",
          }),
        })),
      );
    }
  }

  if (xhsSources.length > 0) {
    const xhsInput = cloneInputWithSources(input, xhsSources);
    const xhsResult = await runLegacyCollector(xhsInput);
    const xhsFailureCode =
      xhsResult.debug?.reason === "pipeline_not_found"
        ? ("legacy_pipeline_missing" as const)
        : ("xhs_login_required" as const);
    if (xhsResult.signals) {
      partials.push({
        platform: "xiaohongshu",
        strategy: "legacy",
        signals: xhsResult.signals,
      });
      sourceResults.push(
        ...xhsSources.map((item) => ({
          platform: item.platform,
          url: item.url,
          status: "collected" as const,
          message: "Xiaohongshu source was collected through the legacy CDP pipeline.",
          recoverable: false,
          strategy: "legacy" as const,
          retryAction: "rebuild_from_vault" as const,
          requiresRelogin: false,
          debug: xhsResult.debug,
        })),
      );
    } else {
      warnings.push("Xiaohongshu collector did not return structured output. Re-login to the legacy CDP session and retry the failed source.");
      sourceResults.push(
        ...xhsSources.map((item) => ({
          platform: item.platform,
          url: item.url,
          status: "failed" as const,
          message: "Xiaohongshu requires the legacy logged-in CDP flow. GitHub can continue independently, and this source can be retried later.",
          recoverable: true,
          strategy: "legacy" as const,
          failureCode: xhsFailureCode,
          recoveryTitle:
            xhsResult.debug?.reason === "pipeline_not_found"
              ? "未找到旧版小红书抓取管线"
              : "小红书登录会话失效或未连接",
          recoverySteps:
            xhsResult.debug?.reason === "pipeline_not_found"
              ? [
                  "检查旧版 REFUDAN 的 profile-extraction 管线目录是否存在。",
                  "确认 REFUDAN_LEGACY_XHS_PIPELINE_DIR 指向正确目录。",
                  "恢复后再重试失败来源。",
                ]
              : [
                  "在旧版 Chrome + CDP 会话中重新完成小红书登录。",
                  "确认 legacy pipeline 所连浏览器仍保持登录状态。",
                  "回到 Agent Studio，仅重试失败来源即可。",
                ],
          retryAction: "retry_failed_sources" as const,
          requiresRelogin: xhsResult.debug?.reason !== "pipeline_not_found",
          debug: mergeDebugPayload(xhsResult.debug, {
            collector: "legacy",
            reason: "no_structured_output",
          }),
        })),
      );
    }
  }

  if (partials.length === 0) {
    warnings.push("No source collector returned structured output, so REFUDAN fell back to synthetic persona generation.");
    return {
      signals: syntheticSignals(input),
      strategy: "synthetic",
      warnings,
      sourceResults:
        sourceResults.length > 0
          ? sourceResults
          : buildSyntheticSourceResults(input).map((item) => ({
              ...item,
              status: "failed" as const,
            })),
    };
  }

  const signals = mergePartialSignals(input, partials);
  const strategy =
    partials.length > 1 || partials.some((item) => item.strategy !== partials[0].strategy) || sourceResults.some((item) => item.status === "failed")
      ? "hybrid"
      : partials[0].strategy;

  return {
    signals,
    strategy,
    warnings,
    sourceResults,
  };
}

export async function openXhsLoginSession(): Promise<XhsSessionActionResult> {
  const { parsed, exitCode, stderr, legacyDir, legacyBridgeScript } = await runLegacyBridgeAction({
    action: "open-login",
    payload: {},
  });

  if (!legacyDir) {
    return {
      ok: false,
      ready: false,
      action: "open-login",
      message:
        stderr === "bridge_script_not_found"
          ? "未找到小红书桥接脚本，无法打开真实 Chrome 登录页。"
          : "未找到旧版小红书抓取管线，请检查 REFUDAN_LEGACY_XHS_PIPELINE_DIR。",
      debug: {
        collector: "legacy",
        reason: stderr,
        script: legacyBridgeScript,
      },
    };
  }

  if (exitCode !== 0 || !parsed) {
    return {
      ok: false,
      ready: false,
      action: "open-login",
      message: "打开小红书登录页失败，请稍后重试。",
      debug: {
        collector: "legacy",
        reason: "open_login_failed",
        stderr: trimDiagnosticText(stderr),
      },
    };
  }

  return {
    ok: Boolean(parsed.success),
    ready: Boolean(parsed.ready),
    action: "open-login",
    message: parsed.message?.trim() || (parsed.success ? "已打开真实 Chrome。" : parsed.error || "打开失败。"),
    markers: parsed.markers,
    loginSummary: parsed.loginSummary,
    debug: mergeDebugPayload(objectValue(parsed.cdp)),
  };
}

export async function verifyXhsLoginSession(): Promise<XhsSessionActionResult> {
  const { parsed, exitCode, stderr, legacyDir, legacyBridgeScript } = await runLegacyBridgeAction({
    action: "verify-login",
    payload: {},
  });

  if (!legacyDir) {
    return {
      ok: false,
      ready: false,
      action: "verify-login",
      message:
        stderr === "bridge_script_not_found"
          ? "未找到小红书桥接脚本，无法校验登录状态。"
          : "尚未找到可用的小红书登录浏览器，请先打开登录页。",
      debug: {
        collector: "legacy",
        reason: stderr,
        script: legacyBridgeScript,
      },
    };
  }

  if (exitCode !== 0 || !parsed) {
    return {
      ok: false,
      ready: false,
      action: "verify-login",
      message: "校验小红书登录状态失败，请稍后重试。",
      debug: {
        collector: "legacy",
        reason: "verify_login_failed",
        stderr: trimDiagnosticText(stderr),
      },
    };
  }

  return {
    ok: Boolean(parsed.success),
    ready: Boolean(parsed.ready),
    action: "verify-login",
    message:
      parsed.message?.trim() ||
      (parsed.ready ? "小红书登录校验通过。" : parsed.error || "尚未检测到有效的小红书登录态。"),
    markers: parsed.markers,
    loginSummary: parsed.loginSummary,
    debug: mergeDebugPayload(objectValue(parsed.cdp), objectValue(parsed.markers)),
  };
}
