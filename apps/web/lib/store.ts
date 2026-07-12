import type {
  A2ASession,
  AgentProfile,
  AuditCenterSnapshot,
  AuditLogEntry,
  BuildJob,
  CompletionBreakdown,
  HandoffRequest,
  HandoffRequestStatus,
  MatchRecommendation,
  MatchScoreBreakdown,
  PrivacyTier,
  PublishReadiness,
  PublishReadinessIssue,
  ProfileVersion,
  RatingRecord,
  RefudanStore,
  Role,
  SeedSeniorDraft,
  SeedSeniorImportResult,
  SchoolMetricsSnapshot,
  ScenarioSpace,
  SourceAccount,
  SourcePlatform,
  SourceVaultSnapshot,
  ViewerRiskSummary,
  ViewerUser,
} from "./domain";
import { hashPassword } from "./auth";
import { IMPORTED_ACCOUNT_DEFAULT_PASSWORD } from "./auth-constants";
import {
  advanceConversation,
  appendJuniorMessage,
  createHandoffNote,
  createSeedConversation,
  generateIcebreakerRound,
  MAX_ICEBREAKER_ROUNDS,
  normalizeProtocolEvents,
  revealContact,
} from "./a2a";
import { buildHandoffBriefingPack } from "./handoff-briefing";
import { buildMatchBreakdown, rankSeniorMatches } from "./matching";
import { createStoreRepository, getPersistenceMode } from "./persistence";
import { buildPersonaPack } from "./persona-provider";
import { runCollectorBridge } from "./collector-bridge";
import { CURRENT_COLLECTION_CONSENT_VERSION } from "./consent";
import { updateAuthUserProfileFields } from "./mysql";
import {
  sanitizePublishReadiness,
  sanitizeRecoverySteps,
  sanitizeRecoveryTitle,
  sanitizeSourceDiagnostic,
  sanitizeUserFacingMessage,
} from "./user-facing";

const MAX_A2A_BATCH = 5;
const DAILY_SINCERITY_CREDITS = 10;
const MOJIBAKE_PATTERN =
  /[�]|(?:鏉|澶|瀛|闄|鏋|璧|鍒嗗弶|淇濈爺|璺緞|绯荤粺|鐢宠|鍏紑|鍥炵瓟|寰呰|锛|銆|€)/;

function nowIso() {
  return new Date().toISOString();
}

function slug(...parts: string[]) {
  return parts
    .join("-")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

function slugId(input: string) {
  return slug(input).replace(/^-|-$/g, "") || Math.random().toString(36).slice(2, 8);
}

function unique(items: string[]) {
  return [...new Set(items.filter(Boolean))];
}

function safeArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function currentUtcDayStamp() {
  return nowIso().slice(0, 10);
}

function normalizeSincereCredits(profile: AgentProfile): AgentProfile {
  if (profile.role !== "junior") {
    return {
      ...profile,
      sincereCreditsDailyLimit: profile.sincereCreditsDailyLimit ?? DAILY_SINCERITY_CREDITS,
      sincereCreditsLastResetAt: profile.sincereCreditsLastResetAt ?? currentUtcDayStamp(),
    };
  }

  const dailyLimit = profile.sincereCreditsDailyLimit ?? DAILY_SINCERITY_CREDITS;
  const today = currentUtcDayStamp();
  const lastReset = profile.sincereCreditsLastResetAt?.slice(0, 10);
  const shouldReset = !lastReset || lastReset !== today;
  const credits = shouldReset
    ? dailyLimit
    : Math.max(0, Math.min(profile.sincereCredits ?? dailyLimit, dailyLimit));

  return {
    ...profile,
    sincereCredits: credits,
    sincereCreditsDailyLimit: dailyLimit,
    sincereCreditsLastResetAt: today,
  };
}

function createAuditLog(input: {
  eventType: AuditLogEntry["eventType"];
  actorType: AuditLogEntry["actorType"];
  actorId?: string;
  subjectUserId?: string;
  severity?: AuditLogEntry["severity"];
  summary: string;
  metadata?: Record<string, unknown>;
}): AuditLogEntry {
  return {
    id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: nowIso(),
    eventType: input.eventType,
    actorType: input.actorType,
    actorId: input.actorId,
    subjectUserId: input.subjectUserId,
    severity: input.severity ?? "info",
    summary: input.summary,
    metadata: input.metadata,
  };
}

function appendAuditLog(store: RefudanStore, entry: AuditLogEntry) {
  store.auditLogs.unshift(entry);
  store.auditLogs = store.auditLogs.slice(0, 400);
}

function recentBuildFailureSeverity(risk: ViewerRiskSummary): AuditLogEntry["severity"] {
  return risk.activeWarnings.some((item) => item.severity === "risk") ? "warning" : "info";
}

function sameUtcDay(leftIso: string, rightIso: string) {
  return leftIso.slice(0, 10) === rightIso.slice(0, 10);
}

function detectAuditPatterns(events: AuditLogEntry[]) {
  const flagged: AuditCenterSnapshot["flaggedPatterns"] = [];
  const buildFailuresByUser = new Map<string, AuditLogEntry[]>();
  const viewerSwitchesByActor = new Map<string, AuditLogEntry[]>();
  const lowQualityA2AByActor = new Map<string, AuditLogEntry[]>();

  for (const event of events) {
    if (event.eventType === "build.failed" && event.subjectUserId) {
      const bucket = buildFailuresByUser.get(event.subjectUserId) ?? [];
      bucket.push(event);
      buildFailuresByUser.set(event.subjectUserId, bucket);
    }

    if (event.eventType === "viewer.switched" && event.actorId) {
      const bucket = viewerSwitchesByActor.get(event.actorId) ?? [];
      bucket.push(event);
      viewerSwitchesByActor.set(event.actorId, bucket);
    }

    if (event.eventType === "a2a.created" && event.actorId) {
      const sessionCount = Number(event.metadata?.seniorIds && Array.isArray(event.metadata.seniorIds)
        ? event.metadata.seniorIds.length
        : 0);
      const bucket = lowQualityA2AByActor.get(event.actorId) ?? [];
      if (sessionCount >= 4) {
        bucket.push(event);
        lowQualityA2AByActor.set(event.actorId, bucket);
      }
    }
  }

  for (const [userId, items] of buildFailuresByUser.entries()) {
    if (items.length >= 2 && sameUtcDay(items[0].createdAt, items[items.length - 1].createdAt)) {
      flagged.push({
        id: `pattern-build-failure-${userId}`,
        severity: "risk",
        title: "同一用户出现连续建档失败",
        detail: `${userId} 在同一天内出现 ${items.length} 次建档失败，建议检查来源授权或 collector 链路。`,
        relatedActorId: userId,
        eventIds: items.map((item) => item.id),
      });
    }
  }

  for (const [actorId, items] of viewerSwitchesByActor.entries()) {
    if (items.length >= 4 && sameUtcDay(items[0].createdAt, items[items.length - 1].createdAt)) {
      flagged.push({
        id: `pattern-viewer-switch-${actorId}`,
        severity: "warning",
        title: "短时间内频繁切换身份",
        detail: `${actorId} 在同一天内切换了 ${items.length} 次体验身份，建议确认是否存在测试混淆或流程回退。`,
        relatedActorId: actorId,
        eventIds: items.map((item) => item.id),
      });
    }
  }

  for (const [actorId, items] of lowQualityA2AByActor.entries()) {
    if (items.length >= 2 && sameUtcDay(items[0].createdAt, items[items.length - 1].createdAt)) {
      flagged.push({
        id: `pattern-a2a-broadcast-${actorId}`,
        severity: "warning",
        title: "高频批量外联",
        detail: `${actorId} 多次以接近上限的批量方式发起 A2A，建议复核其诚意积分与问题质量。`,
        relatedActorId: actorId,
        eventIds: items.map((item) => item.id),
      });
    }
  }

  return flagged;
}

function normalizeSession(session: A2ASession): A2ASession {
  const protocolStage = session.protocolStage ?? (session.status === "completed" ? "closed" : "intent_alignment");
  const roundIndex = session.roundIndex ?? 1;
  const nextActionHint =
    session.nextActionHint ??
    (session.status === "ready_for_handoff"
      ? "当前可以决定是否发起真人沟通请求。"
      : session.status === "completed"
        ? "当前会话已经结束，可以查看评分或真人沟通结果。"
        : "继续推进下一轮 A2A，完成资格澄清与路径建议。");

  return {
    ...session,
    protocolStage,
    roundIndex,
    nextActionHint: sanitizeAggregateText(
      nextActionHint,
      session.status === "ready_for_handoff"
        ? "The session is ready for a human handoff decision."
        : session.status === "completed"
          ? "This session is complete. Review the rating, briefing, or handoff outcome."
          : "Continue to the next A2A round and finish qualification clarification plus path advice.",
    ),
    mutualChecklist: safeArray<string>(session.mutualChecklist),
    openQuestions: safeArray<string>(session.openQuestions),
    protocolEvents: normalizeProtocolEvents(
      session.id,
      session.protocolEvents as A2ASession["protocolEvents"] | string[] | undefined,
      protocolStage,
      session.updatedAt ?? session.createdAt ?? nowIso(),
    ),
  };
}

function normalizeHandoffRequest(request: HandoffRequest): HandoffRequest {
  return {
    ...request,
    responseNote: request.responseNote ?? undefined,
    settledAt: request.settledAt ?? undefined,
    settlementStatus:
      request.settlementStatus ??
      (request.status === "approved"
        ? "pending_feedback"
        : request.status === "rejected"
          ? "settled"
          : undefined),
  };
}

function normalizeProfileVersion(version: ProfileVersion): ProfileVersion {
  return {
    ...version,
    personalityAxes: version.personalityAxes ?? {
      ambition: 70,
      academicPractical: 55,
      warmth: 65,
      directness: 55,
    },
    personaArchetype: version.personaArchetype ?? "",
    personaTone: version.personaTone ?? "",
    suggestedOpeners: safeArray<string>(version.suggestedOpeners),
    topSkills: safeArray<string>(version.topSkills),
    pathTags: safeArray<string>(version.pathTags),
    evidencePreview: safeArray<string>(version.evidencePreview),
    timelineTitles: safeArray<string>(version.timelineTitles),
  };
}

function containsMojibake(value: unknown): boolean {
  if (typeof value === "string") return MOJIBAKE_PATTERN.test(value);
  if (Array.isArray(value)) return value.some((item) => containsMojibake(item));
  if (value && typeof value === "object") {
    return Object.values(value as Record<string, unknown>).some((item) => containsMojibake(item));
  }
  return false;
}

function sanitizeAggregateText(value: string | undefined, fallback = "") {
  const trimmed = value?.trim() ?? "";
  if (!trimmed || containsMojibake(trimmed)) return fallback;

  const sanitized = trimmed
    .replace(/https?:\/\/\S+/gi, "[link]")
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[email]")
    .replace(/\b(?:wechat|weixin|vx)[:：]?\s*[A-Za-z0-9_-]{4,}\b/gi, "[contact]")
    .replace(/\b1[3-9]\d{9}\b/g, "[phone]")
    .replace(/@[A-Za-z0-9_.-]+/g, "[handle]")
    .replace(/\s+/g, " ")
    .trim();

  if (!sanitized) return fallback;
  return sanitized.length > 96 ? `${sanitized.slice(0, 93)}...` : sanitized;
}

function anonymizeAuditEntryForMetrics(event: AuditLogEntry, index: number): AuditLogEntry {
  return {
    ...event,
    id: `metrics-risk-${index}-${event.eventType}`,
    actorId: undefined,
    subjectUserId: undefined,
    summary: sanitizeAggregateText(event.summary, "Aggregate audit signal"),
    metadata: undefined,
  };
}

function sanitizeAuditSummary(summary: string, fallback: string) {
  return sanitizeAggregateText(summary, fallback);
}

function sanitizeFlaggedPattern(pattern: AuditCenterSnapshot["flaggedPatterns"][number]) {
  const titleFallback =
    pattern.severity === "risk" ? "Detected risk pattern" : "Detected warning pattern";
  const detailFallback =
    pattern.severity === "risk"
      ? "The system detected a repeated high-risk workflow issue that should be reviewed."
      : "The system detected a repeated warning-level workflow issue that should be reviewed.";

  return {
    ...pattern,
    title: sanitizeAggregateText(pattern.title, titleFallback),
    detail: sanitizeAggregateText(pattern.detail, detailFallback),
  };
}

function cleanAuditPattern(
  pattern: AuditCenterSnapshot["flaggedPatterns"][number],
): AuditCenterSnapshot["flaggedPatterns"][number] {
  if (pattern.id.startsWith("pattern-build-failure-")) {
    const buildCount = pattern.eventIds.length;
    return {
      ...pattern,
      title: "Repeated build failures detected",
      detail: `${pattern.relatedActorId ?? "This viewer"} hit ${buildCount} build failures within one day. Review source authorization and the collector pipeline.`,
    };
  }

  if (pattern.id.startsWith("pattern-viewer-switch-")) {
    const switchCount = pattern.eventIds.length;
    return {
      ...pattern,
      title: "Frequent viewer switching detected",
      detail: `${pattern.relatedActorId ?? "This viewer"} switched viewer context ${switchCount} times within one day. Confirm whether this is expected testing or a workflow issue.`,
    };
  }

  if (pattern.id.startsWith("pattern-a2a-broadcast-")) {
    const batchCount = pattern.eventIds.length;
    return {
      ...pattern,
      title: "High-frequency batch outreach detected",
      detail: `${pattern.relatedActorId ?? "This viewer"} launched near-limit A2A batches ${batchCount} times within one day. Review sincerity credits and outreach quality.`,
    };
  }

  return sanitizeFlaggedPattern(pattern);
}

function buildSafeAuditSummary(
  eventType: AuditLogEntry["eventType"],
  summary: string,
  metadata?: Record<string, unknown>,
) {
  void metadata;
  const fallbackByType: Partial<Record<AuditLogEntry["eventType"], string>> = {
    "build.failed": "The agent build job failed and needs a retry or source repair.",
    "profile.updated": "The viewer updated their agent profile settings.",
    "match.queried": "The viewer queried the Agent Plaza recommendation service.",
    "a2a.created": "The viewer launched one or more A2A sessions.",
    "a2a.advanced": "The viewer advanced the A2A protocol by one round.",
    "a2a.deleted": "The junior deleted an A2A session and cleared its task data.",
    "handoff.requested": "The junior viewer requested a human handoff.",
    "store.reset": "REFUDAN store was reset to the seeded dataset.",
  };

  const preferred = fallbackByType[eventType];
  if (preferred) return sanitizeAggregateText(preferred, preferred);
  return sanitizeAuditSummary(summary, "Audit activity recorded.");
}

function cleanAuditFocusEntity(
  entity: AuditCenterSnapshot["focusEntity"],
): AuditCenterSnapshot["focusEntity"] {
  if (!entity) return null;

  const cleanTitleFallback =
    entity.kind === "viewer"
      ? `Viewer ${entity.id}`
      : entity.kind === "session"
        ? `A2A session ${entity.id}`
        : entity.kind === "build_job"
          ? `Build job ${entity.id}`
          : entity.kind === "handoff_request"
            ? `Human handoff request ${entity.id}`
            : entity.id;

  const cleanSubtitleFallback =
    entity.kind === "viewer"
      ? "Profile summary"
      : entity.kind === "session"
        ? "Session relationship"
        : entity.kind === "build_job"
          ? "Build pipeline snapshot"
          : entity.kind === "handoff_request"
            ? "Request relationship"
            : "The related entity was not found in the current store, but audit activity exists for this identifier.";

  const metadataLabelMap: Record<
    NonNullable<AuditCenterSnapshot["focusEntity"]>["kind"],
    string[]
  > = {
    viewer: ["Agent completion", "Privacy tier", "Published scenarios", "Credits"],
    session: ["Status", "Protocol stage", "Round", "Proof score"],
    build_job: ["Build status", "Created at", "Latest strategy", "Sources"],
    handoff_request: ["Request status", "Settlement status", "Session ID", "Requested at"],
    unknown: [],
  };

  return {
    ...entity,
    title: sanitizeAggregateText(entity.title, cleanTitleFallback),
    subtitle: sanitizeAggregateText(entity.subtitle, cleanSubtitleFallback),
    metadata: entity.metadata.map((item, index) => ({
      label: metadataLabelMap[entity.kind][index] ?? sanitizeAggregateText(item.label, "Detail"),
      value: sanitizeAggregateText(item.value, item.value),
    })),
  };
}

function cleanViewerRiskSummary(summary: ViewerRiskSummary): ViewerRiskSummary {
  const activeWarnings = summary.activeWarnings.map((warning) => {
    if (warning.id.startsWith("pattern-build-failure-") || warning.id.startsWith("build-failure-")) {
      return {
        ...warning,
        title: "Recent build failures require attention",
        detail: "Review source authorization and the collector pipeline before retrying another build.",
      };
    }

    if (warning.id.startsWith("pattern-viewer-switch-")) {
      return {
        ...warning,
        title: "Frequent viewer switching detected",
        detail: "Confirm whether these viewer switches were expected for testing or whether the session flow needs review.",
      };
    }

    if (warning.id.startsWith("pattern-a2a-broadcast-") || warning.id.startsWith("a2a-broadcast-")) {
      return {
        ...warning,
        title: "Batch outreach frequency is elevated",
        detail:
          "The system observed repeated near-limit batch A2A launches. Narrow the target list and increase question quality before sending more requests.",
      };
    }

    return {
      ...warning,
      title: sanitizeAggregateText(
        warning.title,
        warning.severity === "risk" ? "Detected risk pattern" : "Detected warning pattern",
      ),
      detail: sanitizeAggregateText(
        warning.detail,
        warning.severity === "risk"
          ? "The system detected a repeated high-risk workflow issue that should be reviewed."
          : "The system detected a repeated warning-level workflow issue that should be reviewed.",
      ),
    };
  });

  const hasBuildWarning = activeWarnings.some(
    (warning) =>
      warning.id.startsWith("pattern-build-failure-") || warning.id.startsWith("build-failure-"),
  );
  const hasOutreachWarning = activeWarnings.some(
    (warning) =>
      warning.id.startsWith("pattern-a2a-broadcast-") || warning.id.startsWith("a2a-broadcast-"),
  );

  return {
    ...summary,
    activeWarnings,
    canLaunchA2A: !activeWarnings.some((warning) => warning.severity === "risk"),
    suggestedActions: [
      ...(hasBuildWarning
        ? ["Review source authorization and collector diagnostics before retrying a build."]
        : []),
      ...(hasOutreachWarning
        ? ["Reduce batch outreach size and focus each A2A request on one to three strong-fit seniors."]
        : []),
      ...(activeWarnings.length === 0
        ? ["No additional risk controls are active. You can continue the normal build, match, and A2A workflow."]
        : []),
    ],
  };
}

function buildViewerRiskSummary(input: {
  viewerId: string;
  patterns: Array<AuditCenterSnapshot["flaggedPatterns"][number]>;
  recentBuildFailures: number;
  recentBroadcasts: number;
}): ViewerRiskSummary {
  const activeWarnings: ViewerRiskSummary["activeWarnings"] = [
    ...input.patterns.map((item) => ({
      id: item.id,
      severity: item.severity,
      title: item.title,
      detail: item.detail,
    })),
    ...(input.recentBuildFailures >= 2
      ? [
          {
            id: `build-failure-${input.viewerId}`,
            severity: "risk" as const,
            title: "Recent build failures require attention",
            detail: `This account has ${input.recentBuildFailures} recent build failures. Review source authorization and the collector pipeline before retrying.`,
          },
        ]
      : []),
    ...(input.recentBroadcasts >= 2
      ? [
          {
            id: `a2a-broadcast-${input.viewerId}`,
            severity: "warning" as const,
            title: "Batch outreach frequency is elevated",
            detail:
              "The system observed repeated near-limit batch A2A launches. Narrow the target list and increase question quality before sending more requests.",
          },
        ]
      : []),
  ];

  return cleanViewerRiskSummary({
    viewerId: input.viewerId,
    activeWarnings,
    canRetryBuilds: input.recentBuildFailures < 5,
    canLaunchA2A: !activeWarnings.some((item) => item.severity === "risk"),
    suggestedActions: [],
  });
}

function completionScore(input: {
  sourceCount: number;
  evidenceCount: number;
  bannedTopicsCount: number;
  timelineCount: number;
}): CompletionBreakdown {
  const structured = Math.min(100, 45 + input.timelineCount * 18);
  const sourceCoverage = Math.min(100, 40 + input.sourceCount * 30);
  const shadowTraining = Math.min(100, 55 + input.bannedTopicsCount * 10);
  const evidenceDensity = Math.min(100, 35 + input.evidenceCount * 12);
  const total = Math.round(
    structured * 0.4 +
      sourceCoverage * 0.3 +
      shadowTraining * 0.2 +
      evidenceDensity * 0.1,
  );

  return { structured, sourceCoverage, shadowTraining, evidenceDensity, total };
}

function latestCompletedBuildJob(buildJobs: BuildJob[], viewerId: string) {
  return [...buildJobs]
    .filter((item) => item.viewerId === viewerId && item.status === "completed")
    .sort((left, right) => (left.completedAt ?? left.createdAt) < (right.completedAt ?? right.createdAt) ? 1 : -1)[0];
}

function uniqueRecommendations(items: string[]) {
  return unique(items.map((item) => item.trim()).filter(Boolean));
}

function eventMatchesKeyword(event: AuditLogEntry, keyword: string) {
  const normalized = keyword.trim().toLowerCase();
  if (!normalized) return true;

  const haystack = [
    event.id,
    event.eventType,
    event.actorType,
    event.actorId,
    event.subjectUserId,
    event.summary,
    event.createdAt,
    ...(event.metadata
      ? Object.entries(event.metadata).flatMap(([key, value]) => [
          key,
          Array.isArray(value) ? value.join(" ") : String(value),
        ])
      : []),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  return haystack.includes(normalized);
}

function eventMatchesRelatedId(event: AuditLogEntry, relatedId: string) {
  const normalized = relatedId.trim().toLowerCase();
  if (!normalized) return true;
  if (event.id.toLowerCase() === normalized) return true;
  if (event.actorId?.toLowerCase() === normalized) return true;
  if (event.subjectUserId?.toLowerCase() === normalized) return true;

  return Object.values(event.metadata ?? {}).some((value) => {
    if (Array.isArray(value)) {
      return value.some((item) => String(item).toLowerCase() === normalized);
    }
    return String(value).toLowerCase() === normalized;
  });
}

function buildAuditFocusEntity(store: RefudanStore, relatedId?: string) {
  const normalized = relatedId?.trim();
  if (!normalized) return null;

  const relatedEvents = store.auditLogs.filter((event) => eventMatchesRelatedId(event, normalized));
  const riskEventCount = relatedEvents.filter((event) => event.severity === "risk").length;
  const warningEventCount = relatedEvents.filter((event) => event.severity === "warning").length;
  const eventTypeCount = new Map<AuditLogEntry["eventType"], number>();

  for (const event of relatedEvents) {
    eventTypeCount.set(event.eventType, (eventTypeCount.get(event.eventType) ?? 0) + 1);
  }

  const topEventTypes = [...eventTypeCount.entries()]
    .map(([eventType, count]) => ({ eventType, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const profile = store.profiles.find((item) => item.userId === normalized);
  if (profile) {
    return {
      kind: "viewer" as const,
      id: normalized,
      title: `${profile.displayName} · ${profile.role === "junior" ? "需求方" : "提供方"}`,
      subtitle: `${profile.school} / ${profile.major} / ${profile.goal}`,
      relatedEventCount: relatedEvents.length,
      riskEventCount,
      warningEventCount,
      lastEventAt: relatedEvents[0]?.createdAt,
      topEventTypes,
      metadata: [
        { label: "Agent 完成度", value: `${profile.completion.total}%` },
        { label: "隐私层级", value: profile.privacyTier },
        { label: "发布场景", value: profile.scenarios.join(" / ") },
        { label: "积分", value: `${profile.sincereCredits} sincere / ${profile.mentorCredits} mentor` },
      ],
    };
  }

  const session = store.sessions.find((item) => item.id === normalized);
  if (session) {
    return {
      kind: "session" as const,
      id: normalized,
      title: `A2A 会话 · ${session.query}`,
      subtitle: `${session.juniorId} → ${session.seniorId} / ${session.scenario}`,
      relatedEventCount: relatedEvents.length,
      riskEventCount,
      warningEventCount,
      lastEventAt: relatedEvents[0]?.createdAt ?? session.updatedAt,
      topEventTypes,
      metadata: [
        { label: "状态", value: session.status },
        { label: "协议阶段", value: session.protocolStage },
        { label: "轮次", value: `${session.roundIndex}` },
        { label: "诚意证明分", value: `${session.proofOfWork.qualityScore}` },
      ],
    };
  }

  const buildJob = store.buildJobs.find((item) => item.id === normalized);
  if (buildJob) {
    return {
      kind: "build_job" as const,
      id: normalized,
      title: `建档任务 · ${buildJob.viewerId}`,
      subtitle: `${buildJob.status} / ${buildJob.sourceAccounts.map((item) => item.platform).join(" + ")}`,
      relatedEventCount: relatedEvents.length,
      riskEventCount,
      warningEventCount,
      lastEventAt: relatedEvents[0]?.createdAt ?? buildJob.completedAt ?? buildJob.createdAt,
      topEventTypes,
      metadata: [
        { label: "建档状态", value: buildJob.status },
        { label: "创建时间", value: buildJob.createdAt.slice(0, 16).replace("T", " ") },
        { label: "最近策略", value: buildJob.diagnostics?.strategy ?? "unknown" },
        { label: "来源", value: buildJob.sourceAccounts.map((item) => item.platform).join(" / ") },
      ],
    };
  }

  const handoffRequest = store.handoffRequests.find((item) => item.id === normalized);
  if (handoffRequest) {
    return {
      kind: "handoff_request" as const,
      id: normalized,
      title: `真人沟通请求 · ${handoffRequest.status}`,
      subtitle: `${handoffRequest.juniorId} → ${handoffRequest.seniorId}`,
      relatedEventCount: relatedEvents.length,
      riskEventCount,
      warningEventCount,
      lastEventAt: relatedEvents[0]?.createdAt ?? handoffRequest.respondedAt ?? handoffRequest.requestedAt,
      topEventTypes,
      metadata: [
        { label: "请求状态", value: handoffRequest.status },
        { label: "结算状态", value: handoffRequest.settlementStatus ?? "pending" },
        { label: "会话 ID", value: handoffRequest.sessionId },
        { label: "发起时间", value: handoffRequest.requestedAt.slice(0, 16).replace("T", " ") },
      ],
    };
  }

  return {
    kind: "unknown" as const,
    id: normalized,
    title: normalized,
    subtitle: "未在已知对象中找到，但存在相关审计线索。",
    relatedEventCount: relatedEvents.length,
    riskEventCount,
    warningEventCount,
    lastEventAt: relatedEvents[0]?.createdAt,
    topEventTypes,
    metadata: [],
  };
}

function topCounterEntries(map: Map<string, number>, limit: number) {
  return [...map.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

function buildPublishReadiness(input: {
  profile: AgentProfile;
  buildJobs: BuildJob[];
}): PublishReadiness {
  const { profile } = input;
  const latestBuild = latestCompletedBuildJob(input.buildJobs, profile.userId);
  const authorizedSources = profile.sourceAccounts.filter((item) => item.consentGranted && item.url.trim());
  const collectedSources = authorizedSources.filter((item) => item.status === "collected");
  const failedSources = authorizedSources.filter((item) => item.status === "failed");
  const pathNodes = profile.skillGraph.filter((item) => item.kind === "path" || item.kind === "topic");
  const skillNodes = profile.skillGraph.filter((item) => item.kind === "skill");
  const hasRecentBuild = Boolean(latestBuild);
  const buildUsedSyntheticFallback =
    latestBuild?.diagnostics?.strategy === "synthetic" ||
    (latestBuild?.diagnostics?.warnings ?? []).some((item) =>
      item.toLowerCase().includes("synthetic persona generation"),
    );

  const checklist = {
    authorizedSources: authorizedSources.length > 0,
    collectedSources: collectedSources.length > 0,
    timeline: profile.experienceTimeline.length >= 2,
    skillGraph: skillNodes.length >= 3 && pathNodes.length >= 1,
    evidence: profile.evidence.length >= 3,
    shadowTraining:
      profile.persona.bannedTopics.length >= 2 &&
      profile.persona.suggestedOpeners.length >= 2 &&
      profile.completion.shadowTraining >= 65,
    privacy: profile.privacyTier !== "public",
    recentBuild: hasRecentBuild,
  };

  const issues: PublishReadinessIssue[] = [];

  if (!checklist.authorizedSources) {
    issues.push({
      code: "missing_authorized_source",
      severity: "blocking",
      title: "还没有可用的数据来源",
      detail: "当前 Agent 没有已授权的 GitHub 或小红书主页，系统无法建立可靠的经历与证据基础。",
      recommendation: "先在 Source Vault 中至少授权 1 个真实来源，再重新发起建档任务。",
    });
  }

  if (checklist.authorizedSources && !checklist.collectedSources) {
    issues.push({
      code: "source_not_collected",
      severity: "blocking",
      title: "来源已填写，但尚未完成抓取",
      detail: "当前来源还停留在待抓取或失败状态，Agent 主要信息仍不足以支撑匹配与 A2A。",
      recommendation: "重新运行建档任务，并优先确认至少 1 个来源成功抓取。",
    });
  }

  if (failedSources.length > 0 && collectedSources.length > 0) {
    issues.push({
      code: "source_partial_failure",
      severity: "warning",
      title: "存在部分来源抓取失败",
      detail: `当前有 ${failedSources.length} 个来源失败，分身仍可使用，但匹配解释和证据密度会偏弱。`,
      recommendation: "修复失败来源后再次建档，尤其是补齐 GitHub 或小红书中的另一端画像。",
    });
  }

  if (buildUsedSyntheticFallback) {
    issues.push({
      code: "synthetic_fallback",
      severity: collectedSources.length > 0 ? "warning" : "blocking",
      title: "本次分身主要依赖兜底合成结果",
      detail: "最近一次建档没有拿到足够的结构化抓取结果，当前 persona 更接近占位生成而不是真实蒸馏。",
      recommendation: "优先修复抓取链路，再重新建档，避免广场推荐与代聊内容过于泛化。",
    });
  }

  if (!checklist.timeline) {
    issues.push({
      code: "thin_timeline",
      severity: "blocking",
      title: "经历时间轴还太薄",
      detail: "当前时间轴节点不足 2 个，系统很难判断你的阶段变化、分叉选择与路径锚点。",
      recommendation: "补齐来源后重新建档，至少让 Agent 能抽出当前阶段与一个关键成果/转折节点。",
    });
  }

  if (!checklist.skillGraph) {
    issues.push({
      code: "thin_skill_graph",
      severity: "warning",
      title: "技能树和路径标签还不够完整",
      detail: "当前技能或路径节点较少，会直接影响标签检索、相似路径召回和榜单解释能力。",
      recommendation: "尽量补齐公开项目、README、笔记或小红书内容，让技能和主题抽取更充分。",
    });
  }

  if (!checklist.evidence) {
    issues.push({
      code: "thin_evidence",
      severity: "blocking",
      title: "证据引用太少",
      detail: "当前证据不足 3 条，A2A 很难像真人一样引用你的真实经历来回答问题。",
      recommendation: "优先补到至少 3 条脱敏证据，再发布到 Plaza。",
    });
  }

  if (!checklist.shadowTraining) {
    issues.push({
      code: "shadow_training_weak",
      severity: "warning",
      title: "Shadow Training 还不够充分",
      detail: "人格坐标、禁说主题或开场方式还比较薄，代聊时更容易出现 AI 腔或边界不清。",
      recommendation: "继续微调人格坐标，至少补齐 2 个禁说主题和 2 条建议开场白。",
    });
  }

  if (!checklist.privacy) {
    issues.push({
      code: "privacy_not_ready",
      severity: "warning",
      title: "隐私层级仍停留在 public",
      detail: "当前档案默认只适合做公开展示，不适合直接进入更深的握手和真人引荐链路。",
      recommendation: "在 Shadow Training 中把发布层级调整到 handshake，以启用脱敏证据与受控交流。",
    });
  }

  if (!checklist.recentBuild) {
    issues.push({
      code: "stale_or_missing_build",
      severity: "blocking",
      title: "还没有完成过一次正式建档",
      detail: "当前 Agent 仍主要是初始化种子状态，缺少最近一次 collector 生成的结构化结果。",
      recommendation: "先完成至少一次建档任务，再进入 Plaza 和 A2A。",
    });
  }

  const blockingIssues = issues.filter((item) => item.severity === "blocking");
  const warningIssues = issues.filter((item) => item.severity === "warning");
  const penalty = blockingIssues.length * 18 + warningIssues.length * 7;
  const score = Math.max(0, Math.min(100, profile.completion.total - penalty + collectedSources.length * 6));

  const level =
    blockingIssues.length > 0 ? "blocked" : warningIssues.length >= 2 || score < 75 ? "caution" : "ready";
  const canEnterPlaza = level !== "blocked";
  const canStartA2A = blockingIssues.length === 0 && checklist.collectedSources && checklist.evidence && checklist.timeline;

  const strengths = uniqueRecommendations([
    profile.completion.total >= 78 ? `整体完成度 ${profile.completion.total}%` : "",
    collectedSources.length >= 2 ? "双源资料已成功抓取" : collectedSources.length === 1 ? "已完成单源真实抓取" : "",
    profile.evidence.length >= 4 ? `已有 ${profile.evidence.length} 条可引用证据` : "",
    profile.experienceTimeline.length >= 3 ? "时间轴已包含多个阶段节点" : "",
    skillNodes.length >= 4 ? "技能图谱已具备核心技能簇" : "",
    profile.persona.suggestedOpeners.length >= 2 ? "Persona Pack 已具备开场策略" : "",
    profile.privacyTier === "handshake" || profile.privacyTier === "handoff_only"
      ? `隐私层级已切换到 ${profile.privacyTier}`
      : "",
  ]);

  const recommendations = uniqueRecommendations(
    issues.slice(0, 4).map((item) => item.recommendation),
  );

  const summary =
    level === "ready"
      ? "当前 Agent 已具备进入 Plaza 与发起 A2A 的基础质量，可以继续通过评分与对话数据迭代。"
      : level === "caution"
        ? "当前 Agent 可以进入 Plaza，但仍建议先补齐关键薄弱项，再进行大规模外联。"
        : "当前 Agent 暂不建议进入 Plaza 或批量 A2A，先完成至少一轮高质量建档与微调更稳妥。";

  return {
    level,
    score,
    summary,
    canEnterPlaza,
    canStartA2A,
    lastCompletedBuildAt: latestBuild?.completedAt,
    strengths,
    recommendations,
    checklist,
    issues,
  };
}

function createSourceAccount(
  platform: SourcePlatform,
  url: string,
  options?: {
    collected?: boolean;
    consentGranted?: boolean;
    consentVersion?: string;
    consentedAt?: string;
    lastConsentScope?: string;
  },
): SourceAccount {
  const collected = options?.collected ?? true;
  const consentGranted = options?.consentGranted ?? true;
  return {
    id: slug(platform, url),
    platform,
    url,
    consentGranted,
    consentVersion: consentGranted ? options?.consentVersion ?? CURRENT_COLLECTION_CONSENT_VERSION : undefined,
    consentedAt: consentGranted ? options?.consentedAt ?? nowIso() : undefined,
    lastConsentScope: consentGranted ? options?.lastConsentScope ?? "source_vault" : undefined,
    status: collected ? "collected" : "pending",
    evidenceCount: collected ? 3 : 0,
    lastCollectedAt: collected ? nowIso() : undefined,
  };
}

function sourceByPlatform(sourceAccounts: SourceAccount[], platform: SourcePlatform) {
  return sourceAccounts.find((item) => item.platform === platform);
}

function reconcileSourceAccounts(
  existing: SourceAccount[],
  drafts: Array<{
    platform: SourcePlatform;
    url: string;
    consentGranted: boolean;
    consentVersion?: string;
    consentedAt?: string;
    lastConsentScope?: string;
  }>,
) {
  return drafts.flatMap((draft) => {
    const url = draft.url.trim();
    if (!url) return [];

    const previous = sourceByPlatform(existing, draft.platform);
    if (previous && previous.url === url) {
      return [
        {
          ...previous,
          consentGranted: draft.consentGranted,
          consentVersion: draft.consentGranted
            ? draft.consentVersion ?? previous.consentVersion ?? CURRENT_COLLECTION_CONSENT_VERSION
            : undefined,
          consentedAt: draft.consentGranted
            ? draft.consentedAt ?? previous.consentedAt ?? nowIso()
            : undefined,
          lastConsentScope: draft.consentGranted
            ? draft.lastConsentScope ?? previous.lastConsentScope ?? "source_vault"
            : undefined,
        } satisfies SourceAccount,
      ];
    }

    return [
      createSourceAccount(draft.platform, url, {
        collected: false,
        consentGranted: draft.consentGranted,
        consentVersion: draft.consentVersion,
        consentedAt: draft.consentedAt,
        lastConsentScope: draft.lastConsentScope,
      }),
    ];
  });
}

function mergeBuildSourceStatuses(
  existing: SourceAccount[],
  sourceResults: Array<{
    platform: SourcePlatform;
    url: string;
    status: "collected" | "failed";
  }>,
) {
  const statusMap = new Map(sourceResults.map((item) => [item.platform, item]));
  return existing.map((item) => {
    const result = statusMap.get(item.platform);
    if (!result) return item;
    return {
      ...item,
      url: result.url || item.url,
      status: result.status,
      evidenceCount: result.status === "collected" ? Math.max(item.evidenceCount, 1) : item.evidenceCount,
      lastCollectedAt: result.status === "collected" ? nowIso() : item.lastCollectedAt,
    } satisfies SourceAccount;
  });
}

function overlaySourceAccounts(
  base: SourceAccount[],
  updates: SourceAccount[],
) {
  const updateMap = new Map(updates.map((item) => [item.platform, item]));
  return base.map((item) => updateMap.get(item.platform) ?? item);
}

function authorizedSourceAccounts(sourceAccounts: SourceAccount[]) {
  return sourceAccounts.filter((item) => item.consentGranted && item.url.trim());
}

function sourceResultForPlatform(
  diagnostics: BuildJob["diagnostics"] | undefined,
  platform: SourcePlatform,
) {
  return diagnostics?.sourceResults?.find((item) => item.platform === platform);
}

function buildSourceVaultSnapshot(profile: AgentProfile, buildJobs: BuildJob[]): SourceVaultSnapshot {
  const viewerJobs = buildJobs.filter((item) => item.viewerId === profile.userId);
  const latestJob = viewerJobs[0];
  const latestCompletedBuild = latestCompletedBuildJob(buildJobs, profile.userId);
  const platforms: SourcePlatform[] = ["github", "xiaohongshu"];

  const platformSnapshots = platforms.map((platform) => {
    const source = sourceByPlatform(profile.sourceAccounts, platform);
    const relatedJobs = viewerJobs.filter((job) =>
      job.sourceAccounts.some((account) => account.platform === platform),
    );
    const successfulJobs = relatedJobs.filter(
      (job) => sourceResultForPlatform(job.diagnostics, platform)?.status === "collected",
    );
    const failedJobs = relatedJobs.filter(
      (job) => sourceResultForPlatform(job.diagnostics, platform)?.status === "failed",
    );
    const latestPlatformJob = relatedJobs[0];
    const latestSuccessfulJob = successfulJobs[0];
    const latestFailedJob = failedJobs[0];
    const latestFailure = latestFailedJob
      ? sourceResultForPlatform(latestFailedJob.diagnostics, platform)
      : undefined;
    const latestSuccess = latestSuccessfulJob
      ? sourceResultForPlatform(latestSuccessfulJob.diagnostics, platform)
      : undefined;
    return {
      platform,
      configured: Boolean(source?.url.trim()),
      currentUrl: source?.url,
      consentGranted: source?.consentGranted ?? false,
      consentVersion: source?.consentVersion,
      consentedAt: source?.consentedAt,
      consentScope: source?.lastConsentScope,
      sourceStatus: (source?.status ?? "missing") as SourceVaultSnapshot["platforms"][number]["sourceStatus"],
      evidenceCount: source?.evidenceCount ?? 0,
      lastCollectedAt: source?.lastCollectedAt,
      latestJobId: latestPlatformJob?.id,
      latestJobStatus: latestPlatformJob?.status,
      latestJobSummary: latestPlatformJob?.summary,
      latestJobCreatedAt: latestPlatformJob?.createdAt,
      latestSuccessAt:
        latestSuccessfulJob?.completedAt ??
        latestSuccessfulJob?.createdAt ??
        (latestSuccess?.status === "collected" ? source?.lastCollectedAt : undefined),
      latestFailedJobId: latestFailedJob?.id,
      latestFailureAt: latestFailedJob?.completedAt ?? latestFailedJob?.createdAt,
      latestFailureCode: latestFailure?.failureCode,
      latestFailureMessage: latestFailure
        ? sanitizeSourceDiagnostic(latestFailure).message
        : undefined,
      latestRecoveryTitle: latestFailure
        ? sanitizeRecoveryTitle(latestFailure.failureCode, latestFailure.recoveryTitle)
        : undefined,
      latestRecoverySteps: latestFailure
        ? sanitizeRecoverySteps(latestFailure.failureCode, latestFailure.recoverySteps)
        : [],
      latestRetryAction: latestFailure?.retryAction,
      requiresRelogin: latestFailure?.requiresRelogin ?? false,
      buildUsageCount: relatedJobs.length,
      successfulBuildCount: successfulJobs.length,
      failedBuildCount: failedJobs.length,
      usedInLatestCompletedBuild: Boolean(
        latestCompletedBuild?.sourceAccounts.some((item) => item.platform === platform),
      ),
    };
  });

  return {
    viewerId: profile.userId,
    totalConfiguredSources: platformSnapshots.filter((item) => item.configured).length,
    authorizedSources: platformSnapshots.filter((item) => item.consentGranted && item.configured).length,
    collectedSources: platformSnapshots.filter((item) => item.sourceStatus === "collected").length,
    latestJobId: latestJob?.id,
    latestJobStatus: latestJob?.status,
    latestCompletedBuildAt: latestCompletedBuild?.completedAt ?? latestCompletedBuild?.createdAt,
    platforms: platformSnapshots,
  };
}

function sameSourceAccounts(left: SourceAccount[], right: SourceAccount[]) {
  if (left.length !== right.length) return false;

  const sortByPlatform = (items: SourceAccount[]) =>
    [...items].sort((a, b) => a.platform.localeCompare(b.platform));
  const sortedLeft = sortByPlatform(left);
  const sortedRight = sortByPlatform(right);

  return sortedLeft.every((item, index) => {
    const candidate = sortedRight[index];
    return (
      item.platform === candidate.platform &&
      item.url === candidate.url &&
      item.consentGranted === candidate.consentGranted
    );
  });
}

function sameBuildInput(left: BuildJob["input"], right: BuildJob["input"]) {
  return JSON.stringify(left ?? null) === JSON.stringify(right ?? null);
}

function profileVersionFromProfile(
  profile: AgentProfile,
  reason: ProfileVersion["reason"],
): ProfileVersion {
  const topSkills = profile.skillGraph
    .filter((node) => node.kind === "skill")
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 4)
    .map((node) => node.label);
  const pathTags = profile.skillGraph
    .filter((node) => node.kind === "path" || node.kind === "topic")
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 4)
    .map((node) => node.label);

  return {
    id: `version-${profile.userId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    profileId: profile.id,
    userId: profile.userId,
    summary: profile.summary,
    targetVision: profile.targetVision,
    privacyTier: profile.privacyTier,
    bannedTopics: profile.persona.bannedTopics,
    personalityAxes: profile.persona.personalityAxes,
    sourceCount: profile.sourceAccounts.length,
    evidenceCount: profile.evidence.length,
    completionTotal: profile.completion.total,
    personaArchetype: profile.persona.archetype,
    personaTone: profile.persona.tone,
    suggestedOpeners: profile.persona.suggestedOpeners.slice(0, 3),
    topSkills,
    pathTags,
    evidencePreview: profile.evidence.slice(0, 3),
    timelineTitles: profile.experienceTimeline.slice(0, 4).map((item) => item.title),
    reason,
    createdAt: nowIso(),
  };
}

export async function restoreProfileVersion(input: {
  viewerId: string;
  versionId: string;
}) {
  const store = await readStore();
  const profile = store.profiles.find((item) => item.userId === input.viewerId);
  if (!profile) throw new Error("Profile not found");

  const version = store.profileVersions.find(
    (item) => item.id === input.versionId && item.userId === input.viewerId,
  );
  if (!version) throw new Error("Profile version not found");

  const normalizedVersion = normalizeProfileVersion(version);
  const updated: AgentProfile = {
    ...profile,
    summary: normalizedVersion.summary,
    targetVision: normalizedVersion.targetVision,
    privacyTier: normalizedVersion.privacyTier,
    persona: {
      ...profile.persona,
      bannedTopics: normalizedVersion.bannedTopics,
      personalityAxes: normalizedVersion.personalityAxes,
    },
    updatedAt: nowIso(),
  };

  store.profiles = store.profiles.map((item) => (item.userId === input.viewerId ? updated : item));
  recordProfileVersion(store, updated, "shadow_training");
  appendAuditLog(
    store,
    createAuditLog({
      eventType: "profile.updated",
      actorType: "viewer",
      actorId: input.viewerId,
      subjectUserId: input.viewerId,
      summary: "The viewer restored an earlier Shadow Training version.",
      metadata: {
        restoredVersionId: normalizedVersion.id,
        restoredVersionCreatedAt: normalizedVersion.createdAt,
        privacyTier: updated.privacyTier,
        bannedTopicsCount: updated.persona.bannedTopics.length,
      },
    }),
  );
  await writeStore(store);
  return updated;
}

export async function restoreBuildResult(input: {
  viewerId: string;
  jobId: string;
}) {
  const store = await readStore();
  const profile = store.profiles.find((item) => item.userId === input.viewerId);
  if (!profile) throw new Error("Profile not found");

  const job = store.buildJobs.find(
    (item) => item.id === input.jobId && item.viewerId === input.viewerId && item.status === "completed",
  );
  if (!job) throw new Error("Build result not found");
  if (!job.resultSnapshot) throw new Error("This build result cannot be restored yet.");

  const snapshot = job.resultSnapshot;
  const restoredProfile: AgentProfile = {
    ...profile,
    summary: snapshot.summary,
    targetVision: snapshot.targetVision,
    privacyTier: snapshot.privacyTier,
    sourceAccounts: snapshot.sourceAccounts,
    experienceTimeline: snapshot.experienceTimeline,
    skillGraph: snapshot.skillGraph,
    evidence: snapshot.evidence,
    scenarios: snapshot.scenarios,
    completion: snapshot.completion,
    persona: snapshot.persona,
    badges: snapshot.badges,
    updatedAt: nowIso(),
  };

  store.profiles = store.profiles.map((item) => (item.userId === input.viewerId ? restoredProfile : item));
  markBuildJobAsActiveResult(store, input.viewerId, input.jobId);
  recordProfileVersion(store, restoredProfile, "build_job");
  appendAuditLog(
    store,
    createAuditLog({
      eventType: "profile.updated",
      actorType: "viewer",
      actorId: input.viewerId,
      subjectUserId: input.viewerId,
      summary: "The viewer restored a previous completed extraction result as the current agent state.",
      metadata: {
        restoredBuildJobId: input.jobId,
        restoredBuildCreatedAt: job.createdAt,
        restoredBuildCompletedAt: job.completedAt,
      },
    }),
  );
  await writeStore(store);
  return restoredProfile;
}

function createSeniorProfile(input: {
  userId: string;
  displayName: string;
  email: string;
  school: string;
  major: string;
  goal: string;
  targetVision: string;
  summary: string;
  scenarios: ScenarioSpace[];
  badges: string[];
  evidence: string[];
  skillLabels: string[];
  xhsUrl: string;
  githubUrl: string;
  contact: { wechat: string; email: string; xiaohongshu: string };
  ratingAverage: number;
  ratingCount: number;
}) {
  const timeline = [
    {
      id: `${input.userId}-t1`,
      title: "校园探索与方向切换",
      organization: input.school,
      stage: "campus",
      startedAt: "2022-09",
      endedAt: "2023-06",
      summary: `从 ${input.major} 出发，逐步聚焦到 ${input.goal}，形成可复述的方法论。`,
      schoolTier: 5,
      majorCluster: 4,
      domain: input.goal.includes("科研") ? 4 : 5,
      organizationType: 1,
      roleType: 2,
      phase: 1,
      skills: input.skillLabels.slice(0, 3),
      outcomes: ["方向澄清", "材料沉淀"],
    },
    {
      id: `${input.userId}-t2`,
      title: "核心成果节点",
      organization: "Target Path",
      stage: "result",
      startedAt: "2024-01",
      endedAt: "2025-05",
      summary: input.summary,
      schoolTier: 5,
      majorCluster: 4,
      domain: 5,
      organizationType: 3,
      roleType: 4,
      phase: 4,
      skills: input.skillLabels,
      outcomes: [input.targetVision, "路径总结", "复盘资料"],
    },
  ];

  const completion = completionScore({
    sourceCount: 2,
    evidenceCount: input.evidence.length,
    bannedTopicsCount: 2,
    timelineCount: timeline.length,
  });

  return {
    id: `profile-${input.userId}`,
    userId: input.userId,
    displayName: input.displayName,
    role: "senior" as Role,
    email: input.email,
    school: input.school,
    major: input.major,
    goal: input.goal,
    targetVision: input.targetVision,
    summary: input.summary,
    scenarios: input.scenarios,
    privacyTier: "handshake" as const,
    sourceAccounts: [
      createSourceAccount("github", input.githubUrl),
      createSourceAccount("xiaohongshu", input.xhsUrl),
    ],
    experienceTimeline: timeline,
    skillGraph: input.skillLabels.map((skill, index) => ({
      id: `${input.userId}-skill-${index}`,
      label: skill,
      kind: "skill" as const,
      weight: 0.7 + index * 0.04,
      relations: [input.goal, input.targetVision],
    })),
    persona: {
      archetype: "经验导航者",
      tone: "像真人学长一样真诚、专业、保留边界",
      personalityAxes: {
        ambition: 78,
        academicPractical: 58,
        warmth: 75,
        directness: 66,
      },
      bannedTopics: ["公司内部机密", "未公开导师信息"],
      suggestedOpeners: [
        "你现在最难判断的是路径选择，还是下一阶段行动顺序？",
        "你希望我先分享时间线，还是先拆最容易踩坑的节点？",
      ],
      citationStyle: "每轮引用 1-2 条证据，不暴露敏感原文",
    },
    evidence: input.evidence,
    contactUnlock: input.contact,
    completion,
    rating: {
      average: input.ratingAverage,
      count: input.ratingCount,
    },
    badges: input.badges,
    sincereCredits: 0,
    sincereCreditsDailyLimit: DAILY_SINCERITY_CREDITS,
    sincereCreditsLastResetAt: currentUtcDayStamp(),
    mentorCredits: Math.max(0, input.ratingCount * 2),
    verifiedByEmail: true,
    publishedAt: nowIso(),
    unpublishedAt: undefined,
    updatedAt: nowIso(),
  } satisfies AgentProfile;
}

function createSeniorUser(input: {
  userId: string;
  displayName: string;
  email: string;
  school: string;
  major: string;
  graduationYear: number;
}): ViewerUser {
  return {
    id: input.userId,
    role: "senior",
    displayName: input.displayName,
    email: input.email,
    school: input.school,
    major: input.major,
    graduationYear: input.graduationYear,
  };
}

function normalizeScenarioList(input: string[]) {
  const allowed: ScenarioSpace[] = ["career", "research", "collaboration"];
  const normalized = unique(input)
    .map((item) => item.trim())
    .filter((item): item is ScenarioSpace => allowed.includes(item as ScenarioSpace));
  return normalized.length ? normalized : (["career"] as ScenarioSpace[]);
}

function seniorProfileFromDraft(input: SeedSeniorDraft) {
  const normalizedUserId = input.userId?.trim()
    ? slugId(input.userId.trim())
    : `senior-${slugId(input.displayName || input.email || nowIso())}`;

  return {
    user: createSeniorUser({
      userId: normalizedUserId,
      displayName: input.displayName,
      email: input.email,
      school: input.school,
      major: input.major,
      graduationYear: input.graduationYear,
    }),
    profile: createSeniorProfile({
      userId: normalizedUserId,
      displayName: input.displayName,
      email: input.email,
      school: input.school,
      major: input.major,
      goal: input.goal,
      targetVision: input.targetVision,
      summary: input.summary,
      scenarios: normalizeScenarioList(input.scenarios),
      badges: unique(["种子学长", ...input.badges]),
      evidence: input.evidence,
      skillLabels: input.skillLabels,
      xhsUrl: input.xhsUrl,
      githubUrl: input.githubUrl,
      contact: {
        email: input.contact.email || input.email,
        wechat: input.contact.wechat || "",
        xiaohongshu: input.contact.xiaohongshu || "",
      },
      ratingAverage: input.ratingAverage ?? 4.6,
      ratingCount: input.ratingCount ?? 0,
    }),
  };
}

function createJuniorProfile(user: ViewerUser): AgentProfile {
  const evidence = [
    `${user.school} / ${user.major}`,
    "已完成角色入口、基本资料填写与隐私协议确认",
    "等待导入 GitHub / 小红书资料并生成专属 Agent",
  ];

  return {
    id: `profile-${user.id}`,
    userId: user.id,
    displayName: user.displayName,
    role: "junior",
    email: user.email,
    school: user.school,
    major: user.major,
    goal: "保研 / 大厂实习",
    targetVision: "3 年内形成可迁移的 AI + 数理建模路径",
    summary: "待通过外部资料和 Shadow Training 生成完整分身。",
    scenarios: ["career", "research"],
    privacyTier: "public",
    sourceAccounts: [],
    experienceTimeline: [
      {
        id: `${user.id}-seed-1`,
        title: "当前阶段画像",
        organization: user.school,
        stage: "current",
        startedAt: "2026-01",
        summary: "还处于资料聚合与路径探索期，适合先和多位学长 Agent 进行 A2A 预沟通。",
        schoolTier: 5,
        majorCluster: 5,
        domain: 3,
        organizationType: 1,
        roleType: 2,
        phase: 1,
        skills: ["问题拆解", "资料归档"],
        outcomes: ["方向确认"],
      },
    ],
    skillGraph: [
      {
        id: `${user.id}-graph-1`,
        label: "路径探索",
        kind: "topic",
        weight: 0.72,
        relations: ["保研 / 大厂实习"],
      },
    ],
    persona: {
      archetype: "待训练观察者",
      tone: "礼貌、真诚、愿意复盘",
      personalityAxes: {
        ambition: 70,
        academicPractical: 52,
        warmth: 68,
        directness: 54,
      },
      bannedTopics: ["真实联系方式"],
      suggestedOpeners: ["我该先找最像自己的学长，还是先找走过分叉路径的人？"],
      citationStyle: "回答前先确认信息来源",
    },
    evidence,
    contactUnlock: {
      email: user.email,
    },
    completion: completionScore({
      sourceCount: 0,
      evidenceCount: evidence.length,
      bannedTopicsCount: 1,
      timelineCount: 1,
    }),
    rating: {
      average: 0,
      count: 0,
    },
    badges: ["待训练"],
    sincereCredits: DAILY_SINCERITY_CREDITS,
    sincereCreditsDailyLimit: DAILY_SINCERITY_CREDITS,
    sincereCreditsLastResetAt: currentUtcDayStamp(),
    mentorCredits: 0,
    verifiedByEmail: true,
    publishedAt: undefined,
    unpublishedAt: undefined,
    updatedAt: nowIso(),
  };
}

function seedStore(): RefudanStore {
  const users: ViewerUser[] = [
    {
      id: "junior-liya",
      role: "junior",
      displayName: "李芽",
      email: "liya@fudan.edu.cn",
      school: "复旦大学",
      major: "数学与应用数学",
      graduationYear: 2028,
    },
    {
      id: "senior-chen",
      role: "senior",
      displayName: "陈思睿",
      email: "chen@fudan.edu.cn",
      school: "复旦大学",
      major: "统计学",
      graduationYear: 2025,
    },
    {
      id: "senior-lin",
      role: "senior",
      displayName: "林亦舟",
      email: "lin@fudan.edu.cn",
      school: "复旦大学",
      major: "计算机科学",
      graduationYear: 2024,
    },
    {
      id: "senior-zhao",
      role: "senior",
      displayName: "赵和音",
      email: "zhao@fudan.edu.cn",
      school: "复旦大学",
      major: "金融工程",
      graduationYear: 2025,
    },
  ];

  const profiles: AgentProfile[] = [
    createJuniorProfile(users[0]),
    createSeniorProfile({
      userId: "senior-chen",
      displayName: "陈思睿",
      email: "chen@fudan.edu.cn",
      school: "复旦大学",
      major: "统计学",
      goal: "保研 / 量化研究实习",
      targetVision: "量化研究 + 学术申请双通道",
      summary: "从数学竞赛转向统计研究和量化实习，擅长用可解释路径拆解申请节奏。",
      scenarios: ["career", "research"],
      badges: ["种子学长", "高回应率"],
      evidence: [
        "已授权 GitHub 和小红书资料，包含项目总结与面试复盘",
        "完成 Shadow Training，能区分公开层与握手后内容",
        "历史真人引荐转化率高于平均值",
      ],
      skillLabels: ["路径设计", "量化研究", "申请材料", "面试复盘"],
      xhsUrl: "https://www.xiaohongshu.com/user/profile/chen",
      githubUrl: "https://github.com/chen-stats",
      contact: {
        wechat: "chen-sirui-refudan",
        email: "chen@fudan.edu.cn",
        xiaohongshu: "@陈思睿学长",
      },
      ratingAverage: 4.8,
      ratingCount: 14,
    }),
    createSeniorProfile({
      userId: "senior-lin",
      displayName: "林亦舟",
      email: "lin@fudan.edu.cn",
      school: "复旦大学",
      major: "计算机科学",
      goal: "大厂实习 / AI 工程",
      targetVision: "从研究工程化到 AI 创业",
      summary: "走过从科研助理到大厂 AI 工程的分叉路径，适合回答工程落地与实习节奏问题。",
      scenarios: ["career", "collaboration"],
      badges: ["分叉参考", "项目协作达人"],
      evidence: [
        "公开项目仓库包含系统设计文档与实验复盘",
        "A2A 回答偏实操，适合问题清单化沟通",
        "近期活跃更新 Agent 档案与技能图谱",
      ],
      skillLabels: ["系统设计", "模型部署", "实习策略", "项目协作"],
      xhsUrl: "https://www.xiaohongshu.com/user/profile/lin",
      githubUrl: "https://github.com/lin-ai-lab",
      contact: {
        wechat: "lin-yizhou-ai",
        email: "lin@fudan.edu.cn",
        xiaohongshu: "@林亦舟",
      },
      ratingAverage: 4.6,
      ratingCount: 11,
    }),
    createSeniorProfile({
      userId: "senior-zhao",
      displayName: "赵和音",
      email: "zhao@fudan.edu.cn",
      school: "复旦大学",
      major: "金融工程",
      goal: "保研 / 金融科技实习",
      targetVision: "交叉学科路径设计",
      summary: "擅长帮助同学从数学、统计等背景切入金融科技与跨学科项目。",
      scenarios: ["career", "collaboration"],
      badges: ["高评分", "交叉路径"],
      evidence: [
        "有多次跨专业协作经验，可解释差异化闪光点",
        "可提供脱敏项目总结与材料组织建议",
        "破冰简报质量稳定，适合目标倒推",
      ],
      skillLabels: ["交叉路径", "项目包装", "实习申请", "路径比较"],
      xhsUrl: "https://www.xiaohongshu.com/user/profile/zhao",
      githubUrl: "https://github.com/zhao-fintech",
      contact: {
        wechat: "zhao-heyin",
        email: "zhao@fudan.edu.cn",
        xiaohongshu: "@赵和音",
      },
      ratingAverage: 4.9,
      ratingCount: 9,
    }),
  ];

  return {
    users,
    profiles,
    buildJobs: [],
    sessions: [],
    handoffRequests: [],
    ratings: [],
    profileVersions: profiles.map((profile) => profileVersionFromProfile(profile, "seed")),
    auditLogs: [
      createAuditLog({
        eventType: "seed.imported",
        actorType: "system",
        severity: "info",
        summary: "系统已初始化 REFUDAN 种子用户、学长档案与默认版本历史。",
        metadata: {
          seededUsers: users.length,
          seededProfiles: profiles.length,
        },
      }),
    ],
  };
}

function normalizeStore(raw: unknown): RefudanStore {
  const seed = seedStore();
  if (!raw || typeof raw !== "object") return seed;

  const record = raw as Partial<RefudanStore>;
  const users = safeArray<ViewerUser>(record.users);
  const profiles = safeArray<AgentProfile>(record.profiles);
  const buildJobs = safeArray<BuildJob>(record.buildJobs);
  const sessions = safeArray<A2ASession>(record.sessions);
  const handoffRequests = safeArray<HandoffRequest>(record.handoffRequests);
  const ratings = safeArray<RatingRecord>(record.ratings);
  const profileVersions = safeArray<ProfileVersion>(record.profileVersions);
  const auditLogs = safeArray<AuditLogEntry>(record.auditLogs);

  // A store that has no users/profiles at all is genuinely uninitialized
  // (first boot or a wiped file), so seeding is the correct behavior.
  const isUninitialized = users.length === 0 || profiles.length === 0;
  if (isUninitialized) {
    return {
      ...seed,
      buildJobs,
      sessions: sessions.map((session) => normalizeSession(session)),
      handoffRequests: handoffRequests.map((request) => normalizeHandoffRequest(request)),
      ratings,
      auditLogs,
    };
  }

  // IMPORTANT: never wipe existing user data on mojibake detection.
  // Historically a single corrupted field reset the whole store back to the
  // seed dataset, silently destroying every agent a user had built. The root
  // cause (an unpinned MySQL client charset) is fixed at the connection layer;
  // here we only preserve what the user already created. Corrupted-looking text
  // is left in place and cleaned per-field by the sanitize layer at read time.
  return {
    users,
    profiles: profiles.map((profile) => normalizeSincereCredits(profile)),
    buildJobs,
    sessions: sessions.map((session) => normalizeSession(session)),
    handoffRequests: handoffRequests.map((request) => normalizeHandoffRequest(request)),
    ratings,
    profileVersions:
      profileVersions.length > 0
        ? profileVersions.map((version) => normalizeProfileVersion(version))
        : profiles.map((profile) => profileVersionFromProfile(normalizeSincereCredits(profile), "seed")),
    auditLogs,
  };
}

async function readStore(): Promise<RefudanStore> {
  const repository = createStoreRepository();
  const store = await repository.readStore();
  const normalized = normalizeStore(store);

  if (!store) {
    await repository.writeStore(normalized);
  } else if (JSON.stringify(store) !== JSON.stringify(normalized)) {
    await repository.writeStore(normalized);
  }

  return normalized;
}

async function writeStore(store: RefudanStore) {
  const repository = createStoreRepository();
  await repository.writeStore(normalizeStore(store));
}

export async function resetStore() {
  const store = seedStore();
  appendAuditLog(
    store,
    createAuditLog({
      eventType: "store.reset",
      actorType: "system",
      severity: "warning",
      summary: "REFUDAN store 已被重置为种子数据。",
    }),
  );
  await writeStore(store);
}

function recordProfileVersion(
  store: RefudanStore,
  profile: AgentProfile,
  reason: ProfileVersion["reason"],
) {
  store.profileVersions.unshift(profileVersionFromProfile(profile, reason));
}

function buildJobResultSnapshot(profile: AgentProfile): NonNullable<BuildJob["resultSnapshot"]> {
  return {
    summary: profile.summary,
    targetVision: profile.targetVision,
    privacyTier: profile.privacyTier,
    sourceAccounts: profile.sourceAccounts,
    experienceTimeline: profile.experienceTimeline,
    skillGraph: profile.skillGraph,
    evidence: profile.evidence,
    scenarios: profile.scenarios,
    completion: profile.completion,
    persona: profile.persona,
    badges: profile.badges,
    profileUpdatedAt: profile.updatedAt,
  };
}

function markBuildJobAsActiveResult(store: RefudanStore, viewerId: string, jobId: string) {
  store.buildJobs = store.buildJobs.map((item) =>
    item.viewerId !== viewerId
      ? item
      : {
          ...item,
          activeResult: item.id === jobId,
        },
  );
}

function maskSourceAccountUrl(source: SourceAccount, tier: PrivacyTier): SourceAccount {
  if (tier === "handoff_only") return source;

  return {
    ...source,
    url:
      tier === "handshake"
        ? `${source.platform} source authorized`
        : `${source.platform} source hidden until handoff`,
  };
}

function visibleEvidence(profile: AgentProfile, tier: PrivacyTier) {
  if (tier === "handoff_only") return profile.evidence;
  if (tier === "handshake") return profile.evidence.slice(0, 3);
  return profile.evidence.slice(0, 2);
}

function visibleTimeline(profile: AgentProfile, tier: PrivacyTier) {
  if (tier === "handoff_only") return profile.experienceTimeline;
  if (tier === "handshake") {
    return profile.experienceTimeline.slice(0, 3).map((item) => ({
      ...item,
      summary: item.summary,
      outcomes: item.outcomes.slice(0, 2),
    }));
  }
  return profile.experienceTimeline.slice(0, 2).map((item) => ({
    ...item,
    organization: item.organization === profile.school ? profile.school : "路径节点",
    summary: `阶段 ${item.phase} · ${item.stage} · 已提炼为公开路径摘要`,
    skills: item.skills.slice(0, 2),
    outcomes: item.outcomes.slice(0, 1),
  }));
}

function visibleSkillGraph(profile: AgentProfile, tier: PrivacyTier) {
  if (tier === "handoff_only") return profile.skillGraph;
  if (tier === "handshake") {
    return profile.skillGraph.slice(0, 6).map((item) => ({
      ...item,
      relations: item.relations.slice(0, 3),
    }));
  }
  return profile.skillGraph
    .filter((item) => item.kind === "skill" || item.kind === "topic" || item.kind === "path")
    .slice(0, 4)
    .map((item) => ({
      ...item,
      relations: item.relations.slice(0, 2),
      weight: Number(item.weight.toFixed(2)),
    }));
}

function visibleSummary(profile: AgentProfile, tier: PrivacyTier) {
  if (tier === "handoff_only") return profile.summary;
  if (tier === "handshake") return profile.summary;
  return `${profile.displayName} 的 Agent 当前公开展示能力标签、高层路径与脱敏目标方向。`;
}

function visibleTargetVision(profile: AgentProfile, tier: PrivacyTier) {
  if (tier === "handoff_only") return profile.targetVision;
  if (tier === "handshake") return profile.targetVision;
  return "已设置中长期目标方向，可在握手后查看更完整愿景表达。";
}

function visiblePersona(profile: AgentProfile, tier: PrivacyTier): AgentProfile["persona"] {
  if (tier === "handoff_only") return profile.persona;
  if (tier === "handshake") {
    return {
      ...profile.persona,
      suggestedOpeners: profile.persona.suggestedOpeners.slice(0, 2),
    };
  }
  return {
    ...profile.persona,
    bannedTopics: [],
    suggestedOpeners: [],
    citationStyle: "仅展示公开能力标签与脱敏经历摘要",
  };
}

function visibleBadges(profile: AgentProfile, tier: PrivacyTier) {
  if (tier === "handoff_only") return profile.badges;
  if (tier === "handshake") return profile.badges.slice(0, 4);
  return profile.badges.slice(0, 3);
}

function cleanVisibleSummary(profile: AgentProfile, tier: PrivacyTier) {
  const fallback =
    tier === "public"
      ? `${profile.displayName}'s public agent highlights capability tags, high-level path signals, and a desensitized target direction.`
      : profile.summary;
  return sanitizeUserFacingMessage(visibleSummary(profile, tier), fallback);
}

function cleanVisibleTargetVision(profile: AgentProfile, tier: PrivacyTier) {
  const fallback =
    tier === "public"
      ? "A long-term target direction is already set and becomes more detailed after a successful handshake."
      : profile.targetVision;
  return sanitizeUserFacingMessage(visibleTargetVision(profile, tier), fallback);
}

function cleanVisibleTimeline(profile: AgentProfile, tier: PrivacyTier) {
  return visibleTimeline(profile, tier).map((item) => ({
    ...item,
    organization:
      tier === "public" && item.organization !== profile.school
        ? "Path milestone"
        : sanitizeUserFacingMessage(item.organization, item.organization),
    summary:
      tier === "public"
        ? sanitizeUserFacingMessage(
            item.summary,
            `Stage ${item.phase} / ${item.stage} is shown here as a public path summary.`,
          )
        : sanitizeUserFacingMessage(item.summary, item.summary),
  }));
}

function cleanVisiblePersona(profile: AgentProfile, tier: PrivacyTier): AgentProfile["persona"] {
  const persona = visiblePersona(profile, tier);
  const fallbackCitationStyle =
    tier === "public"
      ? "Only public capability tags and desensitized path summaries are visible at this tier."
      : profile.persona.citationStyle;

  return {
    ...persona,
    archetype: sanitizeUserFacingMessage(persona.archetype, profile.persona.archetype),
    tone: sanitizeUserFacingMessage(persona.tone, profile.persona.tone),
    citationStyle: sanitizeUserFacingMessage(persona.citationStyle, fallbackCitationStyle),
    bannedTopics: persona.bannedTopics.map((item) => sanitizeUserFacingMessage(item, item)),
    suggestedOpeners: persona.suggestedOpeners.map((item) => sanitizeUserFacingMessage(item, item)),
  };
}

function queryTokens(query: string) {
  const tokens = query
    .toLowerCase()
    .split(/\s+|\/|,|，|、|。|；|;|：|:|\(|\)|（|）|\||\n/)
    .map((item) => item.trim())
    .filter(Boolean);

  const expanded = tokens.flatMap((token) => {
    if (!/[\u4e00-\u9fff]/.test(token)) return [token];
    const compact = token.replace(/[^\u4e00-\u9fffA-Za-z0-9]/g, "");
    if (compact.length <= 3) return [compact];

    const chunks = new Set<string>([compact]);
    for (let size = 2; size <= 4; size += 1) {
      for (let index = 0; index <= compact.length - size; index += 1) {
        chunks.add(compact.slice(index, index + size));
        if (chunks.size >= 24) break;
      }
      if (chunks.size >= 24) break;
    }
    return [...chunks];
  });

  return [...new Set(expanded)];
}

function searchableText(profile: AgentProfile) {
  return [
    profile.displayName,
    profile.major,
    profile.goal,
    profile.targetVision,
    profile.summary,
    profile.badges.join(" "),
    profile.skillGraph.map((item) => item.label).join(" "),
    profile.evidence.join(" "),
  ]
    .join(" ")
    .toLowerCase();
}

function isPublishedSenior(profile: AgentProfile) {
  return profile.role === "senior" && Boolean(profile.publishedAt) && !profile.unpublishedAt;
}

function orderProfilesByIds(profiles: AgentProfile[], orderedIds: string[] | null) {
  if (!orderedIds || orderedIds.length === 0) return profiles;
  const profileMap = new Map(profiles.map((item) => [item.userId, item]));
  return unique([...orderedIds, ...profiles.map((item) => item.userId)])
    .map((id) => profileMap.get(id))
    .filter((item): item is AgentProfile => Boolean(item));
}

async function rankedRecommendationsForJunior(input: {
  junior: AgentProfile;
  scenario: ScenarioSpace;
  query: string;
  seniors: AgentProfile[];
}) {
  const tokens = queryTokens(input.query);
  const scenarioSeniors = input.seniors.filter((item) => item.scenarios.includes(input.scenario));
  const vectorRecallIds = getPersistenceMode() === "mysql" ? null : null;
  const orderedSeniors = orderProfilesByIds(scenarioSeniors, vectorRecallIds);
  const keywordMatched =
    tokens.length === 0
      ? orderedSeniors
      : orderedSeniors.filter((item) => {
          const haystack = searchableText(item);
          return tokens.some((token) => haystack.includes(token));
        });
  const candidates = keywordMatched.length > 0 ? keywordMatched : orderedSeniors;

  return rankSeniorMatches({
    junior: input.junior,
    seniors: candidates.slice(0, 12),
    query: input.query,
  });
}

export async function listUsers() {
  return (await readStore()).users;
}

export async function listProfiles() {
  return (await readStore()).profiles;
}

export async function ensureProfileForUser(user: ViewerUser) {
  const store = await readStore();
  const existingUser = store.users.find((item) => item.id === user.id);
  const existingProfile = store.profiles.find((item) => item.userId === user.id);

  let changed = false;

  if (!existingUser) {
    store.users.push({
      ...user,
      school: user.school || "",
      major: user.major || "",
      graduationYear: user.graduationYear || 0,
    });
    changed = true;
  } else {
    store.users = store.users.map((item) =>
      item.id === user.id
        ? {
            ...item,
            displayName: user.displayName,
            email: user.email,
            role: user.role,
            school: user.school || item.school,
            major: user.major || item.major,
            graduationYear: user.graduationYear || item.graduationYear,
          }
        : item,
    );
    changed = true;
  }

  if (user.role !== "admin" && !existingProfile) {
    const profile =
      user.role === "senior"
        ? createSeniorProfile({
            userId: user.id,
            displayName: user.displayName,
            email: user.email,
            school: user.school || "",
            major: user.major || "",
            goal: "待补充学长路径与经验标签",
            targetVision: "形成可复用的校园数字资产",
            summary: "待通过资料导入与 Shadow Training 完成完整学长 Agent。",
            scenarios: ["career", "research", "collaboration"],
            badges: ["新注册"],
            evidence: ["待补充公开来源与结构化经历"],
            skillLabels: ["待建档"],
            xhsUrl: "",
            githubUrl: "",
            contact: {
              wechat: "",
              email: user.email,
              xiaohongshu: "",
            },
            ratingAverage: 0,
            ratingCount: 0,
          })
        : createJuniorProfile({
            ...user,
            school: user.school || "",
            major: user.major || "",
            graduationYear: user.graduationYear || 0,
          });

    store.profiles.unshift(profile);
    store.profileVersions.unshift(profileVersionFromProfile(profile, "seed"));
    changed = true;
  }

  if (changed) {
    await writeStore(store);
  }

  if (user.role === "admin") {
    return null;
  }

  return store.profiles.find((item) => item.userId === user.id) ?? null;
}

export async function getViewer(viewerId: string) {
  const store = await readStore();
  return store.users.find((item) => item.id === viewerId) ?? store.users[0];
}

export async function getProfileByUserId(userId: string) {
  return (await readStore()).profiles.find((item) => item.userId === userId) ?? null;
}

export async function getBuildJobsForViewer(viewerId: string) {
  return (await readStore()).buildJobs
    .filter((item) => item.viewerId === viewerId)
    .map((item) => ({
      ...item,
      summary: item.summary
        ? sanitizeUserFacingMessage(item.summary, item.summary)
        : item.summary,
      error: item.error
        ? sanitizeUserFacingMessage(item.error, "The build job failed. Review the source diagnostics and retry.")
        : item.error,
      diagnostics: item.diagnostics
        ? {
            ...item.diagnostics,
            warnings: item.diagnostics.warnings.map((warning) =>
              sanitizeUserFacingMessage(warning, "A build warning was recorded during collection or persona generation."),
            ),
            sourceResults: item.diagnostics.sourceResults.map((result) =>
              sanitizeSourceDiagnostic(result),
            ),
          }
        : item.diagnostics,
    }));
}

export async function getSourceVaultSnapshot(viewerId: string) {
  const store = await readStore();
  const profile = store.profiles.find((item) => item.userId === viewerId);
  if (!profile) return null;
  return buildSourceVaultSnapshot(profile, store.buildJobs);
}

export async function getPublishReadinessForViewer(viewerId: string) {
  const store = await readStore();
  const profile = store.profiles.find((item) => item.userId === viewerId);
  if (!profile) return null;
  return sanitizePublishReadiness(
    buildPublishReadiness({
      profile,
      buildJobs: store.buildJobs,
    }),
  );
}

export async function getAuditCenterSnapshot(input?: {
  severity?: AuditLogEntry["severity"] | "all";
  eventType?: AuditLogEntry["eventType"] | "all";
  keyword?: string;
  actorId?: string;
  subjectUserId?: string;
  relatedId?: string;
  limit?: number;
}) {
  const store = await readStore();
  const severity = input?.severity ?? "all";
  const eventType = input?.eventType ?? "all";
  const keyword = input?.keyword?.trim() ?? "";
  const actorId = input?.actorId?.trim() ?? "";
  const subjectUserId = input?.subjectUserId?.trim() ?? "";
  const relatedId = input?.relatedId?.trim() ?? "";
  const limit = Math.max(10, Math.min(input?.limit ?? 80, 200));

  const filteredEvents = store.auditLogs.filter((item) => {
    const severityOk = severity === "all" ? true : item.severity === severity;
    const eventTypeOk = eventType === "all" ? true : item.eventType === eventType;
    const keywordOk = keyword ? eventMatchesKeyword(item, keyword) : true;
    const actorOk = actorId ? item.actorId === actorId : true;
    const subjectOk = subjectUserId ? item.subjectUserId === subjectUserId : true;
    const relatedOk = relatedId ? eventMatchesRelatedId(item, relatedId) : true;
    return severityOk && eventTypeOk && keywordOk && actorOk && subjectOk && relatedOk;
  });

  const last24hEvents = store.auditLogs.filter(
    (item) => Date.now() - new Date(item.createdAt).getTime() <= 24 * 60 * 60 * 1000,
  ).length;
  const riskEvents = store.auditLogs.filter((item) => item.severity === "risk").length;
  const warningEvents = store.auditLogs.filter((item) => item.severity === "warning").length;
  const infoEvents = store.auditLogs.filter((item) => item.severity === "info").length;

  return {
    filters: {
      severity,
      eventType,
      keyword: keyword || undefined,
      actorId: actorId || undefined,
      subjectUserId: subjectUserId || undefined,
      relatedId: relatedId || undefined,
      limit,
    },
    totalEvents: store.auditLogs.length,
    matchedEvents: filteredEvents.length,
    riskEvents,
    warningEvents,
    infoEvents,
    last24hEvents,
    focusEntity: cleanAuditFocusEntity(
      buildAuditFocusEntity(store, relatedId || actorId || subjectUserId || undefined),
    ),
    flaggedPatterns: detectAuditPatterns(store.auditLogs).map(cleanAuditPattern),
    events: filteredEvents.slice(0, limit).map((item) => ({
      ...item,
      summary: buildSafeAuditSummary(item.eventType, item.summary, item.metadata),
    })),
  } satisfies AuditCenterSnapshot;
}

async function getViewerRiskSummaryLegacy(viewerId: string) {
  void viewerId;
  const store = await readStore();
  const events = store.auditLogs.filter(
    (item) => item.actorId === viewerId || item.subjectUserId === viewerId,
  );
  const patterns = detectAuditPatterns(store.auditLogs).filter(
    (item) => item.relatedActorId === viewerId,
  );
  const recentBuildFailures = events.filter((item) => item.eventType === "build.failed").length;
  const recentBroadcasts = events.filter((item) => item.eventType === "a2a.created" && item.severity !== "info").length;

  const activeWarnings = [
    ...patterns.map((item) => ({
      id: item.id,
      severity: item.severity,
      title: item.title,
      detail: item.detail,
    })),
    ...(recentBuildFailures >= 2
      ? [
          {
            id: `build-failure-${viewerId}`,
            severity: "risk" as const,
            title: "最近建档失败偏多",
            detail: `当前账号已有 ${recentBuildFailures} 次建档失败记录，建议优先修复来源或 collector 环节。`,
          },
        ]
      : []),
    ...(recentBroadcasts >= 2
      ? [
          {
            id: `a2a-broadcast-${viewerId}`,
            severity: "warning" as const,
            title: "最近批量外联频率偏高",
            detail: "系统观察到你多次接近上限地批量发起 A2A，建议先缩小目标名单、提高问题聚焦度。",
          },
        ]
      : []),
  ];

  return {
    viewerId,
    activeWarnings,
    canRetryBuilds: recentBuildFailures < 5,
    canLaunchA2A: !activeWarnings.some((item) => item.severity === "risk"),
    suggestedActions: [
      ...(recentBuildFailures > 0 ? ["优先检查失败来源的授权状态，再重试建档。"] : []),
      ...(recentBroadcasts > 0 ? ["减少一次性批量外联人数，先聚焦 1-3 位学长。"] : []),
      ...(activeWarnings.length === 0 ? ["当前没有额外风控限制，可继续推进正常流程。"] : []),
    ],
  } satisfies ViewerRiskSummary;
}

void getViewerRiskSummaryLegacy;

export async function getViewerRiskSummary(viewerId: string) {
  const store = await readStore();
  const events = store.auditLogs.filter(
    (item) => item.actorId === viewerId || item.subjectUserId === viewerId,
  );
  const patterns = detectAuditPatterns(store.auditLogs)
    .filter((item) => item.relatedActorId === viewerId)
    .map(cleanAuditPattern);
  const recentBuildFailures = events.filter((item) => item.eventType === "build.failed").length;
  const recentBroadcasts = events.filter(
    (item) => item.eventType === "a2a.created" && item.severity !== "info",
  ).length;

  return buildViewerRiskSummary({
    viewerId,
    patterns,
    recentBuildFailures,
    recentBroadcasts,
  });
}

export async function getSeniorDashboardSnapshot(viewerId: string) {
  const store = await readStore();
  const profile = store.profiles.find((item) => item.userId === viewerId && item.role === "senior");
  if (!profile) return null;

  const sessions = store.sessions.filter((item) => item.seniorId === viewerId);
  const requests = store.handoffRequests.filter((item) => item.seniorId === viewerId);
  const topicCount = new Map<string, number>();
  const scenarioCount = new Map<ScenarioSpace, number>();

  let proofScoreTotal = 0;
  let politenessScoreTotal = 0;
  let reciprocityScoreTotal = 0;
  let responseHoursTotal = 0;
  let respondedRequestCount = 0;

  for (const session of sessions) {
    scenarioCount.set(session.scenario, (scenarioCount.get(session.scenario) ?? 0) + 1);
    proofScoreTotal += session.proofOfWork.qualityScore;
    politenessScoreTotal += session.negotiationSummary.politenessScore;
    reciprocityScoreTotal += session.negotiationSummary.reciprocityScore;

    const normalizedTopics = queryTokens(session.query).filter((item) => item.length >= 2).slice(0, 6);
    for (const topic of normalizedTopics) {
      topicCount.set(topic, (topicCount.get(topic) ?? 0) + 1);
    }
  }

  const approvedRequests = requests.filter((item) => item.status === "approved").length;
  const rejectedRequests = requests.filter((item) => item.status === "rejected").length;
  const pendingRequests = requests.filter((item) => item.status === "pending").length;
  const settledRequests = requests.filter((item) => item.settlementStatus === "settled").length;
  const requestBase = approvedRequests + rejectedRequests;
  const sortedRequests = [...requests].sort((left, right) =>
    (right.respondedAt ?? right.requestedAt).localeCompare(left.respondedAt ?? left.requestedAt),
  );

  for (const request of requests) {
    if (!request.respondedAt) continue;
    const requestedAt = new Date(request.requestedAt).getTime();
    const respondedAt = new Date(request.respondedAt).getTime();
    if (Number.isFinite(requestedAt) && Number.isFinite(respondedAt) && respondedAt >= requestedAt) {
      responseHoursTotal += (respondedAt - requestedAt) / (1000 * 60 * 60);
      respondedRequestCount += 1;
    }
  }

  const latestApprovedAt = sortedRequests.find((item) => item.status === "approved")?.respondedAt;
  const latestSettledAt = sortedRequests.find((item) => item.settlementStatus === "settled")?.settledAt;

  return {
    viewerId,
    published: Boolean(profile.publishedAt) && !profile.unpublishedAt,
    publishedAt: profile.publishedAt,
    unpublishedAt: profile.unpublishedAt,
    mentorCredits: profile.mentorCredits,
    ratingAverage: profile.rating.average,
    ratingCount: profile.rating.count,
    completionTotal: profile.completion.total,
    totalSessions: sessions.length,
    activeSessions: sessions.filter((item) => item.status !== "completed").length,
    pendingRequests,
    approvedRequests,
    rejectedRequests,
    approvalRate: requestBase > 0 ? Math.round((approvedRequests / requestBase) * 100) : 0,
    settledRequests,
    averageProofScore: sessions.length > 0 ? Math.round(proofScoreTotal / sessions.length) : 0,
    averagePolitenessScore: sessions.length > 0 ? Math.round(politenessScoreTotal / sessions.length) : 0,
    averageReciprocityScore: sessions.length > 0 ? Math.round(reciprocityScoreTotal / sessions.length) : 0,
    topIncomingTopics: topCounterEntries(topicCount, 6),
    topMatchedScenarios: [...scenarioCount.entries()]
      .map(([scenario, count]) => ({ scenario, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 3),
    recentSessionIds: sessions.slice(0, 5).map((item) => item.id),
    recentRequestIds: sortedRequests.slice(0, 5).map((item) => item.id),
    averageResponseHours: respondedRequestCount > 0 ? Number((responseHoursTotal / respondedRequestCount).toFixed(1)) : 0,
    latestRequestAt: sortedRequests[0]?.requestedAt,
    latestApprovedAt,
    latestSettledAt,
  };
}

export async function getSessionById(sessionId: string) {
  return (await readStore()).sessions.find((item) => item.id === sessionId) ?? null;
}

export async function getSessionsForViewer(viewerId: string) {
  const store = await readStore();
  const viewer = store.users.find((item) => item.id === viewerId) ?? store.users[0];
  return viewer.role === "junior"
    ? store.sessions.filter((item) => item.juniorId === viewerId)
    : store.sessions.filter((item) => item.seniorId === viewerId);
}

export async function getHandoffRequestsForSenior(seniorId: string) {
  return (await readStore()).handoffRequests.filter((item) => item.seniorId === seniorId);
}

export async function getHandoffRequestsForViewer(viewerId: string) {
  const store = await readStore();
  const viewer = store.users.find((item) => item.id === viewerId) ?? store.users[0];
  return viewer.role === "junior"
    ? store.handoffRequests.filter((item) => item.juniorId === viewerId)
    : store.handoffRequests.filter((item) => item.seniorId === viewerId);
}

export async function getApprovedContactForSession(sessionId: string) {
  const store = await readStore();
  const request = store.handoffRequests.find(
    (item) => item.sessionId === sessionId && item.status === "approved",
  );
  if (!request) return null;
  const senior = store.profiles.find((item) => item.userId === request.seniorId);
  if (!senior) return null;
  return revealContact(request, senior);
}

export async function getHandoffRequestForSession(sessionId: string) {
  return (await readStore()).handoffRequests.find((item) => item.sessionId === sessionId) ?? null;
}

export async function getHandoffBriefingSnapshot(input: {
  sessionId: string;
  viewerId: string;
  focusProfile?: "junior" | "senior";
}) {
  const store = await readStore();
  const session = store.sessions.find((item) => item.id === input.sessionId);
  if (!session) return null;

  const juniorBase = store.profiles.find((item) => item.userId === session.juniorId);
  const seniorBase = store.profiles.find((item) => item.userId === session.seniorId);
  if (!juniorBase || !seniorBase) return null;

  const junior = previewProfileAtTier(
    juniorBase,
    visiblePrivacyTierFromStore(store, input.viewerId, juniorBase),
  );
  const senior = previewProfileAtTier(
    seniorBase,
    visiblePrivacyTierFromStore(store, input.viewerId, seniorBase),
  );
  const handoffRequest = store.handoffRequests.find((item) => item.sessionId === session.id) ?? null;
  const approvedRequest =
    store.handoffRequests.find((item) => item.sessionId === session.id && item.status === "approved") ?? null;
  const approvedContact = approvedRequest ? revealContact(approvedRequest, seniorBase) : null;
  const viewerIsJuniorOwner = input.viewerId === session.juniorId;
  const viewerIsSeniorOwner = input.viewerId === session.seniorId;
  const viewerCanSeeUnlockedContact =
    Boolean(approvedContact) && (viewerIsJuniorOwner || viewerIsSeniorOwner);
  const visibleApprovedContact = viewerCanSeeUnlockedContact ? approvedContact : null;
  const unlockedContacts = [
    visibleApprovedContact?.email ? `Email: ${visibleApprovedContact.email}` : null,
    visibleApprovedContact?.wechat ? `WeChat: ${visibleApprovedContact.wechat}` : null,
    visibleApprovedContact?.xiaohongshu ? `Xiaohongshu: ${visibleApprovedContact.xiaohongshu}` : null,
  ].filter(Boolean) as string[];
  const focusProfile = input.focusProfile ?? "senior";
  const visibleProfile = focusProfile === "junior" ? junior : senior;
  const recommendedFollowUps =
    session.openQuestions.length > 0 ? session.openQuestions.slice(0, 2) : session.mutualChecklist.slice(0, 2);
  const canAdvance = viewerIsJuniorOwner && session.status === "running";
  const canRequestHandoff =
    viewerIsJuniorOwner && session.status === "ready_for_handoff" && handoffRequest?.status !== "approved";
  const canRate = viewerIsJuniorOwner && session.status !== "running";
  const handoffSummary = viewerCanSeeUnlockedContact
    ? "The senior approved the introduction. Contact details are now unlocked for this session."
    : approvedRequest
      ? "The senior approved the introduction. Contact details stay visible only to the matched participants."
      : handoffRequest?.status === "pending"
        ? "The request has been sent and is waiting in the senior inbox for review."
        : handoffRequest?.status === "rejected"
          ? "The senior declined the human handoff. You can still keep the result as a useful agent recap."
          : session.status === "running"
            ? "Finish the current A2A rounds first. The session must reach the handoff gate before a request can be sent."
            : viewerIsSeniorOwner
              ? "Human handoff requests are always initiated by the junior side and reviewed in the senior inbox."
              : "This session is not yet eligible for a human handoff.";

  return {
    session,
    junior,
    senior,
    handoffRequest,
    approvedContact: visibleApprovedContact,
    unlockedContacts,
    handoffSummary,
    recommendedFollowUps,
    canAdvance,
    canRequestHandoff,
    canRate,
    viewerIsJuniorOwner,
    viewerIsSeniorOwner,
    viewerCanSeeUnlockedContact,
    focusProfile,
    briefingPack: buildHandoffBriefingPack({
      session,
      visibleProfile,
      handoffRequest,
      approvedContactUnlocked: viewerCanSeeUnlockedContact,
    }),
  };
}

function visiblePrivacyTierFromStore(store: RefudanStore, viewerId: string, target: AgentProfile): PrivacyTier {
  if (viewerId === target.userId) return "handoff_only";
  const approvedRequest = store.handoffRequests.find(
    (item) =>
      item.status === "approved" &&
      item.seniorId === target.userId &&
      item.juniorId === viewerId,
  );
  if (approvedRequest) return "handoff_only";
  return target.privacyTier === "public" ? "public" : "handshake";
}

async function visiblePrivacyTier(viewerId: string, target: AgentProfile): Promise<PrivacyTier> {
  return visiblePrivacyTierFromStore(await readStore(), viewerId, target);
}

export function previewProfileAtTier(profile: AgentProfile, tier: PrivacyTier) {
  return {
    ...profile,
    privacyTier: tier,
    summary: cleanVisibleSummary(profile, tier),
    targetVision: cleanVisibleTargetVision(profile, tier),
    experienceTimeline: cleanVisibleTimeline(profile, tier),
    skillGraph: visibleSkillGraph(profile, tier),
    persona: cleanVisiblePersona(profile, tier),
    evidence: visibleEvidence(profile, tier),
    badges: visibleBadges(profile, tier),
    sourceAccounts: profile.sourceAccounts.map((item) => maskSourceAccountUrl(item, tier)),
    contactUnlock: tier === "handoff_only" ? profile.contactUnlock : {},
  } satisfies AgentProfile;
}

export async function presentProfileForViewer(viewerId: string, targetUserId: string) {
  const profile = await getProfileByUserId(targetUserId);
  if (!profile) return null;
  const tier = await visiblePrivacyTier(viewerId, profile);
  return previewProfileAtTier(profile, tier);
}

export async function getPrivacyVaultPreviewForViewer(viewerId: string) {
  const profile = await getProfileByUserId(viewerId);
  if (!profile) return null;

  return {
    public: previewProfileAtTier(profile, "public"),
    handshake: previewProfileAtTier(profile, "handshake"),
    handoff_only: previewProfileAtTier(profile, "handoff_only"),
  } satisfies Record<PrivacyTier, AgentProfile>;
}

export async function saveSourceAccounts(input: {
  viewerId: string;
  githubUrl?: string;
  xhsUrl?: string;
  githubConsent: boolean;
  xhsConsent: boolean;
  consentVersion?: string;
  consentRecordedAt?: string;
}) {
  const store = await readStore();
  const profile = store.profiles.find((item) => item.userId === input.viewerId);
  if (!profile) throw new Error("Profile not found");

  const nextSources = reconcileSourceAccounts(profile.sourceAccounts, [
    {
      platform: "github",
      url: input.githubUrl ?? "",
      consentGranted: input.githubConsent,
      consentVersion: input.githubConsent ? input.consentVersion ?? CURRENT_COLLECTION_CONSENT_VERSION : undefined,
      consentedAt: input.githubConsent ? input.consentRecordedAt ?? nowIso() : undefined,
      lastConsentScope: input.githubConsent ? "source_vault" : undefined,
    },
    {
      platform: "xiaohongshu",
      url: input.xhsUrl ?? "",
      consentGranted: input.xhsConsent,
      consentVersion: input.xhsConsent ? input.consentVersion ?? CURRENT_COLLECTION_CONSENT_VERSION : undefined,
      consentedAt: input.xhsConsent ? input.consentRecordedAt ?? nowIso() : undefined,
      lastConsentScope: input.xhsConsent ? "source_vault" : undefined,
    },
  ]);

  const updatedProfile: AgentProfile = {
    ...profile,
    sourceAccounts: nextSources,
    updatedAt: nowIso(),
  };

  store.profiles = store.profiles.map((item) => (item.userId === profile.userId ? updatedProfile : item));
  appendAuditLog(
    store,
    createAuditLog({
      eventType: "source.saved",
      actorType: "viewer",
      actorId: input.viewerId,
      subjectUserId: input.viewerId,
      summary: "用户更新了 Source Vault 授权来源。",
      metadata: {
        githubAuthorized: Boolean(input.githubUrl?.trim() && input.githubConsent),
        xiaohongshuAuthorized: Boolean(input.xhsUrl?.trim() && input.xhsConsent),
        consentVersion: input.consentVersion ?? CURRENT_COLLECTION_CONSENT_VERSION,
      },
    }),
  );
  await writeStore(store);
  return updatedProfile.sourceAccounts;
}

export async function getProfileVersionsForViewer(viewerId: string) {
  return (await readStore())
    .profileVersions.filter((item) => item.userId === viewerId)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

export async function createBuildJob(input: {
  viewerId: string;
  school: string;
  major: string;
  goal: string;
  targetVision: string;
  githubUrl?: string;
  xhsUrl?: string;
  collectionConsent: boolean;
  consentVersion?: string;
  consentRecordedAt?: string;
  bannedTopics: string[];
  personalityAxes: {
    ambition: number;
    academicPractical: number;
    warmth: number;
    directness: number;
  };
}): Promise<BuildJob> {
  const store = await readStore();
  const viewer = store.users.find((item) => item.id === input.viewerId);
  if (!viewer) throw new Error("Viewer not found");
  const profile = store.profiles.find((item) => item.userId === input.viewerId);
  if (!profile) throw new Error("Profile not found");

  const sourceAccounts = authorizedSourceAccounts(
    reconcileSourceAccounts(profile.sourceAccounts, [
      {
        platform: "github",
        url: input.githubUrl ?? "",
        consentGranted: Boolean(input.githubUrl),
        consentVersion: input.githubUrl ? input.consentVersion ?? CURRENT_COLLECTION_CONSENT_VERSION : undefined,
        consentedAt: input.githubUrl ? input.consentRecordedAt ?? nowIso() : undefined,
        lastConsentScope: input.githubUrl ? "build_job" : undefined,
      },
      {
        platform: "xiaohongshu",
        url: input.xhsUrl ?? "",
        consentGranted: Boolean(input.xhsUrl),
        consentVersion: input.xhsUrl ? input.consentVersion ?? CURRENT_COLLECTION_CONSENT_VERSION : undefined,
        consentedAt: input.xhsUrl ? input.consentRecordedAt ?? nowIso() : undefined,
        lastConsentScope: input.xhsUrl ? "build_job" : undefined,
      },
    ]),
  );
  if (sourceAccounts.length === 0) {
    throw new Error("At least one authorized source URL is required.");
  }

  const job: BuildJob = {
    id: `job-${Date.now()}`,
    viewerId: viewer.id,
    status: "queued",
    createdAt: nowIso(),
    sourceAccounts,
    input: {
      school: input.school,
      major: input.major,
      goal: input.goal,
      targetVision: input.targetVision,
      bannedTopics: input.bannedTopics,
      personalityAxes: input.personalityAxes,
      consentVersion: input.consentVersion ?? CURRENT_COLLECTION_CONSENT_VERSION,
      consentRecordedAt: input.consentRecordedAt ?? nowIso(),
    },
  };

  store.buildJobs.unshift(job);
  store.profiles = store.profiles.map((item) =>
    item.userId === profile.userId
      ? {
          ...item,
          sourceAccounts: reconcileSourceAccounts(item.sourceAccounts, [
            {
              platform: "github",
              url: input.githubUrl ?? "",
              consentGranted: Boolean(input.githubUrl),
              consentVersion: input.githubUrl ? input.consentVersion ?? CURRENT_COLLECTION_CONSENT_VERSION : undefined,
              consentedAt: input.githubUrl ? input.consentRecordedAt ?? nowIso() : undefined,
              lastConsentScope: input.githubUrl ? "build_job" : undefined,
            },
            {
              platform: "xiaohongshu",
              url: input.xhsUrl ?? "",
              consentGranted: Boolean(input.xhsUrl),
              consentVersion: input.xhsUrl ? input.consentVersion ?? CURRENT_COLLECTION_CONSENT_VERSION : undefined,
              consentedAt: input.xhsUrl ? input.consentRecordedAt ?? nowIso() : undefined,
              lastConsentScope: input.xhsUrl ? "build_job" : undefined,
            },
          ]),
          updatedAt: nowIso(),
        }
      : item,
  );
  appendAuditLog(
    store,
    createAuditLog({
      eventType: "build.created",
      actorType: "viewer",
      actorId: input.viewerId,
      subjectUserId: input.viewerId,
      summary: "用户发起了新的 Agent 建档任务。",
      metadata: {
        sources: sourceAccounts.map((item) => item.platform),
        goal: input.goal,
        consentVersion: input.consentVersion ?? CURRENT_COLLECTION_CONSENT_VERSION,
      },
    }),
  );
  await writeStore(store);
  return job;
}

export async function rebuildAgentFromVault(input: {
  viewerId: string;
  school?: string;
  major?: string;
  goal?: string;
  targetVision?: string;
}) {
  const store = await readStore();
  const profile = store.profiles.find((item) => item.userId === input.viewerId);
  if (!profile) throw new Error("Profile not found");

  const sourceAccounts = authorizedSourceAccounts(profile.sourceAccounts);
  if (sourceAccounts.length === 0) {
    throw new Error("Save at least one authorized source in Source Vault before rebuilding.");
  }

  const normalizedInput: NonNullable<BuildJob["input"]> = {
    school: input.school?.trim() || profile.school,
    major: input.major?.trim() || profile.major,
    goal: input.goal?.trim() || profile.goal,
    targetVision: input.targetVision?.trim() || profile.targetVision || profile.goal,
    bannedTopics: profile.persona.bannedTopics,
    personalityAxes: profile.persona.personalityAxes,
  };

  const activeJob = store.buildJobs.find(
    (item) =>
      item.viewerId === input.viewerId &&
      (item.status === "queued" || item.status === "running") &&
      sameSourceAccounts(item.sourceAccounts, sourceAccounts) &&
      sameBuildInput(item.input, normalizedInput),
  );
  if (activeJob) {
    return activeJob;
  }

  const job: BuildJob = {
    id: `job-${Date.now()}`,
    viewerId: input.viewerId,
    status: "queued",
    createdAt: nowIso(),
    sourceAccounts,
    input: normalizedInput,
    summary: "Rebuilding agent from the latest authorized Source Vault sources.",
  };

  store.buildJobs.unshift(job);
  appendAuditLog(
    store,
    createAuditLog({
      eventType: "build.rebuilt",
      actorType: "viewer",
      actorId: input.viewerId,
      subjectUserId: input.viewerId,
      summary: "用户使用 Source Vault 重新发起了 Agent 建档任务。",
      metadata: {
        sources: sourceAccounts.map((item) => item.platform),
        goal: normalizedInput.goal,
      },
    }),
  );
  await writeStore(store);
  return job;
}

export async function retryFailedSourcesForBuildJob(input: {
  viewerId: string;
  jobId: string;
}) {
  const store = await readStore();
  const viewerRisk = await getViewerRiskSummary(input.viewerId);
  if (!viewerRisk.canRetryBuilds) {
    throw new Error("当前失败重试次数过多，请先检查来源授权或 collector 配置后再继续。");
  }
  const failedJob = store.buildJobs.find((item) => item.id === input.jobId && item.viewerId === input.viewerId);
  if (!failedJob) throw new Error("Build job not found.");
  if (!failedJob.input) throw new Error("Build job input is missing.");

  const failedSources = failedJob.sourceAccounts.filter((item) => item.status === "failed");
  if (failedSources.length === 0) {
    throw new Error("This build job does not have failed sources to retry.");
  }

  const job: BuildJob = {
    id: `job-${Date.now()}`,
    viewerId: input.viewerId,
    status: "queued",
    createdAt: nowIso(),
    sourceAccounts: failedSources.map((item) => ({
      ...item,
      status: "pending",
      evidenceCount: 0,
    })),
    input: failedJob.input,
    summary: `Retrying ${failedSources.map((item) => item.platform).join(" + ")} sources from ${failedJob.id}.`,
  };

  store.buildJobs.unshift(job);
  appendAuditLog(
    store,
    createAuditLog({
      eventType: "build.rebuilt",
      actorType: "viewer",
      actorId: input.viewerId,
      subjectUserId: input.viewerId,
      severity: recentBuildFailureSeverity(viewerRisk),
      summary: "用户针对失败来源发起了定向重试建档。",
      metadata: {
        retryFromJobId: input.jobId,
        sources: failedSources.map((item) => item.platform),
      },
    }),
  );
  await writeStore(store);
  return job;
}

export async function processBuildJob(jobId: string): Promise<BuildJob> {
  const store = await readStore();
  const job = store.buildJobs.find((item) => item.id === jobId);
  if (!job) throw new Error("Build job not found");
  if (job.status === "completed" || job.status === "failed") return job;

  const viewer = store.users.find((item) => item.id === job.viewerId);
  if (!viewer) throw new Error("Viewer not found");
  if (!job.input) throw new Error("Build job input is missing");

  store.buildJobs = store.buildJobs.map((item) =>
    item.id === job.id
      ? {
          ...item,
          status: "running",
          error: undefined,
        }
      : item,
  );
  await writeStore(store);

  try {
    const bridgeResult = await runCollectorBridge({
      displayName: viewer.displayName,
      school: job.input.school,
      major: job.input.major,
      goal: job.input.goal,
      targetVision: job.input.targetVision,
      sourceAccounts: job.sourceAccounts,
      personalityAxes: job.input.personalityAxes,
      bannedTopics: job.input.bannedTopics,
    });
    const personaResult = await buildPersonaPack({
      displayName: viewer.displayName,
      school: job.input.school,
      major: job.input.major,
      goal: job.input.goal,
      targetVision: job.input.targetVision,
      bannedTopics: job.input.bannedTopics,
      personalityAxes: job.input.personalityAxes,
      signals: bridgeResult.signals,
      selfDescription: store.profiles.find((item) => item.userId === viewer.id)?.selfDescription,
    });

    const updatedStore = await readStore();
    const profile = updatedStore.profiles.find((item) => item.userId === viewer.id);
    if (!profile) throw new Error("Profile not found");

    const sourceResultsByPlatform = new Map(
      bridgeResult.sourceResults.map((item) => [item.platform, item]),
    );
    const updatedSourceAccounts = job.sourceAccounts.map((item) => {
      const result = sourceResultsByPlatform.get(item.platform);
      if (!result) return item;
      return {
        ...item,
        status: result.status,
        evidenceCount: result.status === "collected" ? 3 : 0,
        lastCollectedAt: result.status === "collected" ? nowIso() : item.lastCollectedAt,
      } satisfies SourceAccount;
    });
    const mergedProfileSourceAccounts = overlaySourceAccounts(
      profile.sourceAccounts,
      updatedSourceAccounts,
    );
    const collectedSources = mergedProfileSourceAccounts.filter((item) => item.status === "collected");

    const completion = completionScore({
      sourceCount: collectedSources.length,
      evidenceCount: bridgeResult.signals.evidence.length,
      bannedTopicsCount: job.input.bannedTopics.length,
      timelineCount: bridgeResult.signals.experienceTimeline.length,
    });

    const updatedProfile: AgentProfile = {
      ...profile,
      school: job.input.school,
      major: job.input.major,
      goal: job.input.goal,
      targetVision: job.input.targetVision,
      summary: bridgeResult.signals.summary,
      privacyTier: "handshake",
      sourceAccounts: mergeBuildSourceStatuses(mergedProfileSourceAccounts, bridgeResult.sourceResults),
      experienceTimeline: bridgeResult.signals.experienceTimeline,
      skillGraph: bridgeResult.signals.skillGraph,
      evidence: bridgeResult.signals.evidence,
      scenarios: ["career", "research", "collaboration"],
      persona: {
        archetype: bridgeResult.signals.personaHint.archetype,
        tone: bridgeResult.signals.personaHint.tone,
        personalityAxes: job.input.personalityAxes,
        bannedTopics: job.input.bannedTopics,
        suggestedOpeners: bridgeResult.signals.personaHint.suggestedOpeners,
        citationStyle: "优先引用脱敏证据，再输出自然语言回应",
      },
      completion,
      badges: unique(["已训练", ...(collectedSources.length === 2 ? ["双源档案"] : []), ...profile.badges]),
      updatedAt: nowIso(),
    };

    const normalizedProfile: AgentProfile = {
      ...updatedProfile,
      summary: personaResult.summary?.trim() || updatedProfile.summary,
      persona: personaResult.persona,
      badges: unique([
        "Trained",
        ...(collectedSources.length === 2 ? ["Dual-source profile"] : []),
        ...updatedProfile.badges,
      ]),
    };

    updatedStore.profiles = updatedStore.profiles.map((item) =>
      item.userId === viewer.id ? normalizedProfile : item,
    );
    updatedStore.buildJobs = updatedStore.buildJobs.map((item) =>
      item.id === job.id
        ? {
            ...item,
            status: "completed",
            completedAt: nowIso(),
            sourceAccounts: updatedSourceAccounts,
            profileId: normalizedProfile.id,
            summary: normalizedProfile.summary,
            activeResult: true,
            resultSnapshot: buildJobResultSnapshot(normalizedProfile),
            diagnostics: {
              strategy: bridgeResult.strategy,
              warnings: [...bridgeResult.warnings, ...personaResult.diagnostics.warnings],
              personaProvider: personaResult.diagnostics,
              collectorDebug: bridgeResult.signals.debug,
              sourceResults: bridgeResult.sourceResults,
            },
            error: undefined,
          }
        : item,
    );
    markBuildJobAsActiveResult(updatedStore, viewer.id, job.id);
    recordProfileVersion(updatedStore, normalizedProfile, "build_job");
    appendAuditLog(
      updatedStore,
      createAuditLog({
        eventType: "build.completed",
        actorType: "collector",
        actorId: "profile-collector",
        subjectUserId: viewer.id,
        severity: bridgeResult.warnings.length > 0 || personaResult.diagnostics.warnings.length > 0 ? "warning" : "info",
        summary: "Agent 建档任务完成并生成了新的分身版本。",
        metadata: {
          jobId: job.id,
          strategy: bridgeResult.strategy,
          personaProvider: personaResult.diagnostics.used,
          collectedSources: collectedSources.map((item) => item.platform),
          warningCount: bridgeResult.warnings.length + personaResult.diagnostics.warnings.length,
        },
      }),
    );
    await writeStore(updatedStore);

    return updatedStore.buildJobs.find((item) => item.id === job.id) ?? job;
  } catch (error) {
    const updatedStore = await readStore();
    updatedStore.buildJobs = updatedStore.buildJobs.map((item) =>
      item.id === job.id
        ? {
            ...item,
            status: "failed",
            error: error instanceof Error ? error.message : "Unknown error",
            completedAt: nowIso(),
            diagnostics: {
              strategy: item.diagnostics?.strategy ?? "synthetic",
              warnings: [
                ...(item.diagnostics?.warnings ?? []),
                error instanceof Error ? error.message : "Unknown error",
              ],
              personaProvider: item.diagnostics?.personaProvider,
              collectorDebug: item.diagnostics?.collectorDebug ?? {
                stage: "processBuildJob",
                failure: true,
              },
              sourceResults: item.diagnostics?.sourceResults ?? [],
            },
            sourceAccounts: item.sourceAccounts.map((source) => ({
              ...source,
              status: "failed",
            })),
          }
        : item,
    );
    appendAuditLog(
      updatedStore,
      createAuditLog({
        eventType: "build.failed",
        actorType: "collector",
        actorId: "profile-collector",
        subjectUserId: job.viewerId,
        severity: "risk",
        summary: "Agent 建档任务失败，需要人工重试或修复来源。",
        metadata: {
          jobId: job.id,
          error: error instanceof Error ? error.message : "Unknown error",
        },
      }),
    );
    await writeStore(updatedStore);
    return updatedStore.buildJobs.find((item) => item.id === job.id) ?? job;
  }
}

export async function updateAgentProfile(input: {
  viewerId: string;
  displayName?: string;
  email?: string;
  school?: string;
  major?: string;
  graduationYear?: number;
  summary?: string;
  privacyTier?: AgentProfile["privacyTier"];
  targetVision?: string;
  bannedTopics?: string[];
  selfDescription?: string;
  personalityAxes?: AgentProfile["persona"]["personalityAxes"];
  sourceAccounts?: SourceAccount[];
  publishAction?: "publish" | "unpublish";
}) {
  const store = await readStore();
  const profile = store.profiles.find((item) => item.userId === input.viewerId);
  if (!profile) throw new Error("Profile not found");

  const readiness = buildPublishReadiness({
    profile,
    buildJobs: store.buildJobs,
  });
  if (input.publishAction === "publish" && profile.role === "senior" && !readiness.canEnterPlaza) {
    const primaryIssue = readiness.issues[0];
    throw new Error(
      primaryIssue
        ? `当前 Agent 暂不适合发布：${primaryIssue.title}。${primaryIssue.recommendation}`
        : "当前 Agent 暂不适合发布，请先完成建档、证据补齐与 Shadow Training。",
    );
  }

  const updated: AgentProfile = {
    ...profile,
    displayName: input.displayName ?? profile.displayName,
    email: input.email ?? profile.email,
    school: input.school ?? profile.school,
    major: input.major ?? profile.major,
    summary: input.summary ?? profile.summary,
    selfDescription: input.selfDescription ?? profile.selfDescription,
    privacyTier: input.privacyTier ?? profile.privacyTier,
    targetVision: input.targetVision ?? profile.targetVision,
    persona: {
      ...profile.persona,
      personalityAxes: input.personalityAxes ?? profile.persona.personalityAxes,
      bannedTopics: input.bannedTopics ?? profile.persona.bannedTopics,
    },
    sourceAccounts: input.sourceAccounts ?? profile.sourceAccounts,
    publishedAt:
      input.publishAction === "publish"
        ? profile.publishedAt ?? nowIso()
        : input.publishAction === "unpublish"
          ? undefined
          : profile.publishedAt,
    unpublishedAt:
      input.publishAction === "unpublish"
        ? nowIso()
        : input.publishAction === "publish"
          ? undefined
          : profile.unpublishedAt,
    updatedAt: nowIso(),
  };

  store.profiles = store.profiles.map((item) => (item.userId === input.viewerId ? updated : item));
  store.users = store.users.map((item) =>
    item.id === input.viewerId
      ? {
          ...item,
          displayName: input.displayName ?? item.displayName,
          email: input.email ?? item.email,
          school: input.school ?? item.school,
          major: input.major ?? item.major,
          graduationYear: input.graduationYear ?? item.graduationYear,
        }
      : item,
  );
  recordProfileVersion(
    store,
    updated,
    input.privacyTier && !input.summary && !input.targetVision && !input.bannedTopics
      ? "privacy_update"
      : "shadow_training",
  );
  appendAuditLog(
    store,
    createAuditLog({
      eventType: "profile.updated",
      actorType: "viewer",
      actorId: input.viewerId,
      subjectUserId: input.viewerId,
      summary:
        input.publishAction === "publish"
          ? "用户将自己的 Agent 发布到了 Plaza。"
          : input.publishAction === "unpublish"
            ? "用户将自己的 Agent 从 Plaza 暂时下架。"
            : "用户更新了 Agent 的 Shadow Training 或隐私设置。",
      metadata: {
        privacyTier: updated.privacyTier,
        bannedTopicsCount: updated.persona.bannedTopics.length,
        publishAction: input.publishAction,
        publishedAt: updated.publishedAt,
      },
    }),
  );
  await writeStore(store);
  await updateAuthUserProfileFields({
    id: input.viewerId,
    ...(input.displayName !== undefined ? { displayName: updated.displayName } : {}),
    ...(input.email !== undefined ? { email: updated.email } : {}),
    ...(input.school !== undefined ? { school: updated.school } : {}),
    ...(input.major !== undefined ? { major: updated.major } : {}),
    ...(input.graduationYear !== undefined ? { graduationYear: input.graduationYear } : {}),
  });
  return updated;
}

export async function queryMatches(input: {
  viewerId: string;
  query: string;
  scenario: ScenarioSpace;
}) {
  const store = await readStore();
  const junior = store.profiles.find((item) => item.userId === input.viewerId);
  if (!junior) throw new Error("Junior profile not found");

  const matches = await rankedRecommendationsForJunior({
    junior,
    seniors: store.profiles.filter((item) => isPublishedSenior(item)),
    scenario: input.scenario,
    query: input.query,
  });
  appendAuditLog(
    store,
    createAuditLog({
      eventType: "match.queried",
      actorType: "viewer",
      actorId: input.viewerId,
      subjectUserId: input.viewerId,
      summary: "用户发起了一次 Agent Plaza 匹配查询。",
      metadata: {
        scenario: input.scenario,
        candidateCount: matches.length,
      },
    }),
  );
  await writeStore(store);

  return Promise.all(
    matches.map(async ({ senior, breakdown }) => ({
      senior: (await presentProfileForViewer(input.viewerId, senior.userId)) ?? senior,
      breakdown,
    })),
  );
}

export async function createSessions(input: {
  viewerId: string;
  seniorIds: string[];
  query: string;
  scenario: ScenarioSpace;
  sincerityNote: string;
  qualificationAnswer: string;
  exchangeOffer: string;
}): Promise<{
  sessions: A2ASession[];
  createdCount: number;
  reusedCount: number;
  remainingSincereCredits: number;
}> {
  const store = await readStore();
  const juniorProfile = store.profiles.find((item) => item.userId === input.viewerId);
  const junior = juniorProfile ? normalizeSincereCredits(juniorProfile) : undefined;
  if (!junior) throw new Error("Junior profile not found");
  if (junior.role !== "junior") {
    throw new Error("Only junior viewers can start A2A sessions.");
  }
  const viewerRisk = await getViewerRiskSummary(input.viewerId);
  if (!viewerRisk.canLaunchA2A) {
    throw new Error(
      viewerRisk.activeWarnings[0]?.detail || "当前账号存在风控风险，请先处理建档或外联异常后再发起 A2A。",
    );
  }
  const juniorReadiness = buildPublishReadiness({
    profile: junior,
    buildJobs: store.buildJobs,
  });
  if (!juniorReadiness.canStartA2A) {
    const primaryIssue = juniorReadiness.issues[0];
    throw new Error(
      primaryIssue
        ? `当前 Agent 还不适合发起 A2A：${primaryIssue.title}。${primaryIssue.recommendation}`
        : "当前 Agent 还不适合发起 A2A，请先补齐建档与 Shadow Training。",
    );
  }
  if (junior.sincereCredits <= 0) {
    throw new Error("No sincere credits left for today.");
  }

  const createdSessions: A2ASession[] = [];
  const newlyCreatedSessions: A2ASession[] = [];
  const pickedSeniorIds = unique(input.seniorIds).slice(
    0,
    Math.min(MAX_A2A_BATCH, junior.sincereCredits),
  );
  const recommendationMap = new Map<string, MatchScoreBreakdown>(
    (
      await rankedRecommendationsForJunior({
      junior,
      seniors: store.profiles.filter(
        (item) => isPublishedSenior(item) && item.scenarios.includes(input.scenario),
      ),
      scenario: input.scenario,
      query: input.query,
    })
    ).map((item) => [item.senior.userId, item.breakdown]),
  );

  for (const seniorId of pickedSeniorIds) {
    const senior = store.profiles.find((item) => item.userId === seniorId && isPublishedSenior(item));
    if (!senior) continue;

    const existing = store.sessions.find(
      (item) =>
        item.juniorId === input.viewerId &&
        item.seniorId === seniorId &&
        item.query === input.query &&
        item.status !== "completed",
    );
    if (existing) {
      createdSessions.push(existing);
      continue;
    }

    createdSessions.push(
      createSeedConversation({
        sessionId: `session-${Date.now()}-${slug(seniorId)}`,
        junior,
        senior,
        scenario: input.scenario,
        query: input.query,
        sincerityNote: input.sincerityNote,
        qualificationAnswer: input.qualificationAnswer,
        exchangeOffer: input.exchangeOffer,
        matchBreakdown:
          recommendationMap.get(seniorId) ?? buildMatchBreakdown(junior, senior, input.query),
      }),
    );
    newlyCreatedSessions.push(createdSessions[createdSessions.length - 1]);
  }

  if (createdSessions.length === 0) {
    throw new Error("当前没有可发起的学长 Agent。对方可能尚未发布、已下架，或不在当前场景中可接待。");
  }

  store.profiles = store.profiles.map((item) =>
    item.userId === junior.userId
      ? {
          ...item,
          sincereCredits: Math.max(0, junior.sincereCredits - newlyCreatedSessions.length),
          sincereCreditsDailyLimit: junior.sincereCreditsDailyLimit ?? DAILY_SINCERITY_CREDITS,
          sincereCreditsLastResetAt: junior.sincereCreditsLastResetAt ?? currentUtcDayStamp(),
          updatedAt: nowIso(),
        }
      : item,
  );
  if (newlyCreatedSessions.length > 0) {
    store.sessions.unshift(...newlyCreatedSessions);
  }
  appendAuditLog(
    store,
    createAuditLog({
      eventType: "a2a.created",
      actorType: "viewer",
      actorId: input.viewerId,
      subjectUserId: input.viewerId,
      severity: createdSessions.length >= 4 ? "warning" : "info",
      summary: `用户批量发起了 ${createdSessions.length} 个 A2A 会话。`,
      metadata: {
        seniorIds: createdSessions.map((item) => item.seniorId),
        scenario: input.scenario,
      },
    }),
  );
  await writeStore(store);
  return {
    sessions: createdSessions,
    createdCount: newlyCreatedSessions.length,
    reusedCount: createdSessions.length - newlyCreatedSessions.length,
    remainingSincereCredits: Math.max(0, junior.sincereCredits - newlyCreatedSessions.length),
  };
}

export async function advanceSession(input: { sessionId: string; viewerId: string }) {
  const store = await readStore();
  const session = store.sessions.find((item) => item.id === input.sessionId);
  if (!session) throw new Error("Session not found");
  if (session.juniorId !== input.viewerId) {
    throw new Error("Only the junior owner can advance this session.");
  }
  const junior = store.profiles.find((item) => item.userId === session.juniorId);
  const senior = store.profiles.find((item) => item.userId === session.seniorId);
  if (!junior || !senior) throw new Error("Profiles missing");

  const advanced = advanceConversation(session, junior, senior);
  store.sessions = store.sessions.map((item) => (item.id === input.sessionId ? advanced : item));
  appendAuditLog(
    store,
    createAuditLog({
      eventType: "a2a.advanced",
      actorType: "viewer",
      actorId: input.viewerId,
      subjectUserId: input.viewerId,
      summary: "用户推进了一轮 A2A 协议。",
      metadata: {
        sessionId: input.sessionId,
        protocolStage: advanced.protocolStage,
        status: advanced.status,
      },
    }),
  );
  await writeStore(store);
  return advanced;
}

export async function advanceIcebreakerRound(input: { sessionId: string; viewerId: string }) {
  const store = await readStore();
  const session = store.sessions.find((item) => item.id === input.sessionId);
  if (!session) throw new Error("Session not found");
  if (session.juniorId !== input.viewerId) {
    throw new Error("只有会话所属的学弟本人可以推进这段 A2A 破冰对话。");
  }

  const currentRound = session.icebreakerRound ?? 0;
  if (currentRound >= MAX_ICEBREAKER_ROUNDS) {
    // Already at the round cap — nothing more to generate.
    return session;
  }

  const junior = store.profiles.find((item) => item.userId === session.juniorId);
  const senior = store.profiles.find((item) => item.userId === session.seniorId);
  if (!junior || !senior) throw new Error("Profiles missing");

  const { turns: roundTurns, viaLlm } = await generateIcebreakerRound({
    session,
    junior,
    senior,
    roundIndex: currentRound,
  });
  const turns = [...session.turns, ...roundTurns];
  const nextRound = currentRound + 1;

  const updated: A2ASession = {
    ...session,
    turns,
    turnCount: turns.length,
    icebreakerRound: nextRound,
    updatedAt: nowIso(),
  };
  store.sessions = store.sessions.map((item) => (item.id === session.id ? updated : item));
  appendAuditLog(
    store,
    createAuditLog({
      eventType: "a2a.advanced",
      actorType: "viewer",
      actorId: input.viewerId,
      subjectUserId: session.juniorId,
      summary: viaLlm
        ? `学弟推进了第 ${nextRound} 轮 A2A 破冰对话（LLM 生成）。`
        : `学弟推进了第 ${nextRound} 轮 A2A 破冰对话（模板兜底）。`,
      metadata: {
        sessionId: session.id,
        seniorId: session.seniorId,
        round: nextRound,
        viaLlm,
      },
    }),
  );
  await writeStore(store);
  return updated;
}

export async function sendJuniorMessage(input: {
  sessionId: string;
  viewerId: string;
  content: string;
}) {
  const content = input.content.trim();
  if (!content) throw new Error("消息内容不能为空。");
  if (content.length > 1000) throw new Error("单条消息过长，请精简到 1000 字以内。");

  const store = await readStore();
  const session = store.sessions.find((item) => item.id === input.sessionId);
  if (!session) throw new Error("Session not found");
  if (session.juniorId !== input.viewerId) {
    throw new Error("只有会话所属的学弟本人可以直接向学长 Agent 提问。");
  }
  const junior = store.profiles.find((item) => item.userId === session.juniorId);
  const senior = store.profiles.find((item) => item.userId === session.seniorId);
  if (!junior || !senior) throw new Error("Profiles missing");

  const updated = await appendJuniorMessage(session, junior, senior, content);
  store.sessions = store.sessions.map((item) => (item.id === input.sessionId ? updated : item));
  appendAuditLog(
    store,
    createAuditLog({
      eventType: "a2a.advanced",
      actorType: "viewer",
      actorId: input.viewerId,
      subjectUserId: input.viewerId,
      summary: "学弟本人直接向学长 Agent 发送了一条消息。",
      metadata: {
        sessionId: input.sessionId,
        seniorId: session.seniorId,
        turnCount: updated.turnCount,
      },
    }),
  );
  await writeStore(store);
  return updated;
}

export async function deleteSession(input: { sessionId: string; viewerId: string }) {
  const store = await readStore();
  const session = store.sessions.find((item) => item.id === input.sessionId);
  if (!session) throw new Error("Session not found");
  if (session.juniorId !== input.viewerId) {
    throw new Error("只有会话所属的学弟本人可以删除这个 A2A 对话。");
  }

  // Remove the session and every piece of task-related data attached to it,
  // regardless of whether it was still running / generating. Wiping the arrays
  // here makes writeStore re-persist the store without any of them.
  store.sessions = store.sessions.filter((item) => item.id !== session.id);
  store.handoffRequests = store.handoffRequests.filter((item) => item.sessionId !== session.id);
  store.ratings = store.ratings.filter((item) => item.sessionId !== session.id);

  appendAuditLog(
    store,
    createAuditLog({
      eventType: "a2a.deleted",
      actorType: "viewer",
      actorId: input.viewerId,
      subjectUserId: input.viewerId,
      summary: "学弟删除了一个 A2A 对话，并清空了相关任务内容。",
      metadata: {
        sessionId: session.id,
        seniorId: session.seniorId,
        status: session.status,
      },
    }),
  );
  await writeStore(store);
  return { ok: true, deletedId: session.id };
}

export async function createHandoffRequest(input: {
  sessionId: string;
  viewerId: string;
  note?: string;
}) {
  const store = await readStore();
  const session = store.sessions.find((item) => item.id === input.sessionId);
  if (!session) throw new Error("Session not found");
  if (session.juniorId !== input.viewerId) {
    throw new Error("Only the junior owner can request真人沟通。");
  }
  const junior = store.profiles.find((item) => item.userId === session.juniorId);
  const senior = store.profiles.find((item) => item.userId === session.seniorId);
  if (!junior || !senior) throw new Error("Profiles missing");

  const existing = store.handoffRequests.find(
    (item) =>
      item.sessionId === session.id && (item.status === "pending" || item.status === "approved"),
  );
  if (existing) return existing;

  let activeSession = session;
  if (session.status === "running") {
    activeSession = advanceConversation(session, junior, senior);
    store.sessions = store.sessions.map((item) => (item.id === session.id ? activeSession : item));
  }
  if (activeSession.status !== "ready_for_handoff") {
    await writeStore(store);
    throw new Error("This A2A session is not eligible for handoff yet.");
  }

  const request: HandoffRequest = {
    id: `handoff-${Date.now()}`,
    sessionId: activeSession.id,
    juniorId: activeSession.juniorId,
    seniorId: activeSession.seniorId,
    status: "pending",
    requestedAt: nowIso(),
    note: input.note || createHandoffNote(activeSession, junior, senior),
  };

  store.handoffRequests.unshift(request);
  appendAuditLog(
    store,
    createAuditLog({
      eventType: "handoff.requested",
      actorType: "viewer",
      actorId: input.viewerId,
      subjectUserId: input.viewerId,
      severity: "warning",
      summary: "学弟发起了真人沟通请求。",
      metadata: {
        sessionId: activeSession.id,
        seniorId: activeSession.seniorId,
      },
    }),
  );
  await writeStore(store);
  return request;
}

export async function respondToHandoffRequest(input: {
  requestId: string;
  viewerId: string;
  status: Extract<HandoffRequestStatus, "approved" | "rejected">;
  responseNote?: string;
}) {
  const store = await readStore();
  const request = store.handoffRequests.find((item) => item.id === input.requestId);
  if (!request) throw new Error("Request not found");
  if (request.seniorId !== input.viewerId) {
    throw new Error("Only the senior owner can respond to this request.");
  }
  if (request.status !== "pending") {
    throw new Error("This request has already been resolved.");
  }
  const session = store.sessions.find((item) => item.id === request.sessionId);
  const senior = store.profiles.find((item) => item.userId === request.seniorId);
  if (!session || !senior) throw new Error("Related records not found");

  const updatedRequest: HandoffRequest = {
    ...request,
    status: input.status,
    respondedAt: nowIso(),
    responseNote: input.responseNote?.trim() || undefined,
    settlementStatus: input.status === "approved" ? "pending_feedback" : "settled",
    settledAt: input.status === "rejected" ? nowIso() : undefined,
  };

  store.handoffRequests = store.handoffRequests.map((item) =>
    item.id === input.requestId ? updatedRequest : item,
  );
  store.sessions = store.sessions.map((item) =>
    item.id === session.id
      ? {
          ...item,
          status: "completed",
          protocolEvents: [
            ...item.protocolEvents,
            input.status === "approved"
              ? `handoff.approved:已开放联系方式 ${senior.contactUnlock.email ?? ""}${updatedRequest.responseNote ? `；附言 ${updatedRequest.responseNote}` : ""}`
              : `handoff.rejected:学长选择保留边界并礼貌拒绝${updatedRequest.responseNote ? `；附言 ${updatedRequest.responseNote}` : ""}`,
          ],
          updatedAt: nowIso(),
        }
      : item,
  );
  appendAuditLog(
    store,
    createAuditLog({
      eventType: "handoff.responded",
      actorType: "viewer",
      actorId: input.viewerId,
      subjectUserId: request.juniorId,
      severity: input.status === "approved" ? "warning" : "info",
      summary: `学长${input.status === "approved" ? "批准" : "拒绝"}了真人沟通请求。`,
      metadata: {
        requestId: input.requestId,
        sessionId: request.sessionId,
        status: input.status,
      },
    }),
  );
  await writeStore(store);
  return updatedRequest;
}

export async function addRating(input: {
  sessionId: string;
  viewerId: string;
  score: number;
  note: string;
}) {
  const store = await readStore();
  const session = store.sessions.find((item) => item.id === input.sessionId);
  if (!session) throw new Error("Session not found");
  if (session.juniorId !== input.viewerId) {
    throw new Error("Only the junior owner can rate this session.");
  }
  if (session.status === "running") {
    throw new Error("Finish at least one full A2A round before submitting a rating.");
  }

  const existing = store.ratings.find(
    (item) => item.sessionId === input.sessionId && item.juniorId === input.viewerId,
  );

  const rating: RatingRecord = existing
    ? {
        ...existing,
        score: input.score,
        note: input.note,
        createdAt: nowIso(),
      }
    : {
        id: `rating-${Date.now()}`,
        sessionId: input.sessionId,
        juniorId: input.viewerId,
        seniorId: session.seniorId,
        score: input.score,
        note: input.note,
        createdAt: nowIso(),
      };

  store.ratings = existing
    ? store.ratings.map((item) => (item.id === existing.id ? rating : item))
    : [rating, ...store.ratings];

  const related = store.ratings.filter((item) => item.seniorId === session.seniorId);
  const average = related.reduce((sum, item) => sum + item.score, 0) / related.length;
  store.profiles = store.profiles.map((item) =>
    item.userId === session.seniorId
      ? {
          ...item,
          rating: {
            average: Number(average.toFixed(1)),
            count: related.length,
          },
          mentorCredits: item.mentorCredits + input.score * 2,
          badges:
            average >= 4.7 && !item.badges.includes("高评分")
              ? [...item.badges, "高评分"]
              : item.badges,
          updatedAt: nowIso(),
        }
      : item,
  );
  store.handoffRequests = store.handoffRequests.map((item) =>
    item.sessionId === input.sessionId && item.juniorId === input.viewerId
      ? {
          ...item,
          settlementStatus: "settled",
          settledAt: nowIso(),
        }
      : item,
  );
  store.sessions = store.sessions.map((item) =>
    item.id === input.sessionId
      ? {
          ...item,
          protocolEvents: [
            ...item.protocolEvents,
            `rating.settled:学弟提交 ${input.score} 分反馈，学长积分 +${input.score * 2}`,
          ],
          updatedAt: nowIso(),
        }
      : item,
  );
  appendAuditLog(
    store,
    createAuditLog({
      eventType: "rating.submitted",
      actorType: "viewer",
      actorId: input.viewerId,
      subjectUserId: session.seniorId,
      summary: "学弟提交了会话评分，积分与结算已回流。",
      metadata: {
        sessionId: input.sessionId,
        score: input.score,
      },
    }),
  );
  await writeStore(store);
  return rating;
}

export async function buildSchoolMetrics(
  scenarioFocus: ScenarioSpace | "all" = "all",
): Promise<SchoolMetricsSnapshot> {
  const store = await readStore();
  const scenarioCount = new Map<ScenarioSpace, number>();
  const destinationCount = new Map<string, number>();
  const pathArchetypeCount = new Map<string, number>();
  const branchPatternCount = new Map<string, { count: number; sampleSignals: string[] }>();
  const targetVisionCount = new Map<string, number>();
  const completionBandCount = new Map<string, number>();
  const auditTypeCount = new Map<AuditLogEntry["eventType"], number>();
  const profileScope = store.profiles.filter((profile) =>
    scenarioFocus === "all" ? true : profile.scenarios.includes(scenarioFocus),
  );
  const scopedViewerIds = new Set(profileScope.map((item) => item.userId));
  const sessionScope = store.sessions.filter((session) =>
    scenarioFocus === "all"
      ? true
      : session.scenario === scenarioFocus ||
        scopedViewerIds.has(session.juniorId) ||
        scopedViewerIds.has(session.seniorId),
  );
  const sessionIds = new Set(sessionScope.map((item) => item.id));
  const handoffScope = store.handoffRequests.filter((request) =>
    scenarioFocus === "all"
      ? true
      : sessionIds.has(request.sessionId) ||
        scopedViewerIds.has(request.juniorId) ||
        scopedViewerIds.has(request.seniorId),
  );
  const auditScope = store.auditLogs.filter((event) =>
    scenarioFocus === "all"
      ? true
      : (event.actorId ? scopedViewerIds.has(event.actorId) : false) ||
        (event.subjectUserId ? scopedViewerIds.has(event.subjectUserId) : false) ||
        (typeof event.metadata?.scenario === "string" && event.metadata.scenario === scenarioFocus) ||
        (typeof event.metadata?.sessionId === "string" && sessionIds.has(event.metadata.sessionId)) ||
        (Array.isArray(event.metadata?.seniorIds) &&
          event.metadata.seniorIds.some((item) => typeof item === "string" && scopedViewerIds.has(item))),
  );
  let approvedHandoffs = 0;
  let pendingHandoffs = 0;
  let rejectedHandoffs = 0;
  let proofScoreTotal = 0;
  let qualificationDepthTotal = 0;
  let reciprocityScoreTotal = 0;
  let scoredSessions = 0;
  let last24hEvents = 0;
  let riskEvents = 0;

  const normalizeSchoolName = (value: string | undefined) => {
    if (!value) return "Fudan University";
    if (containsMojibake(value) || value.includes("澶嶆棪")) return "Fudan University";
    return value;
  };

  const hasBranchCue = (text: string) => {
    const lower = text.toLowerCase();
    return (
      text.includes("转向") ||
      text.includes("分叉") ||
      text.includes("跨界") ||
      text.includes("路径") ||
      lower.includes("switch") ||
      lower.includes("cross") ||
      lower.includes("pivot") ||
      lower.includes("transition")
    );
  };

  const pathArchetype = (profile: AgentProfile) => {
    const hasResearch = profile.scenarios.includes("research");
    const hasCollaboration = profile.scenarios.includes("collaboration");
    const goal = `${profile.goal} ${profile.targetVision}`.toLowerCase();

    if ((goal.includes("保研") || goal.includes("grad")) && hasResearch) return "Research progression path";
    if (goal.includes("实习") || goal.includes("intern") || goal.includes("工程") || goal.includes("大厂")) {
      return "Career acceleration path";
    }
    if (hasCollaboration) return "Collaboration builder path";
    return "General exploration path";
  };

  const completionBand = (score: number) => {
    if (score >= 85) return "High completion";
    if (score >= 65) return "Mid completion";
    return "Early build";
  };

  for (const profile of profileScope) {
    for (const scenario of profile.scenarios) {
      scenarioCount.set(scenario, (scenarioCount.get(scenario) ?? 0) + 1);
    }

    const goalLabel = sanitizeAggregateText(profile.goal, "Undeclared goal");
    const visionLabel = sanitizeAggregateText(profile.targetVision, "Undeclared target vision");
    const majorLabel = sanitizeAggregateText(profile.major, "Unknown major");

    destinationCount.set(goalLabel, (destinationCount.get(goalLabel) ?? 0) + 1);
    targetVisionCount.set(visionLabel, (targetVisionCount.get(visionLabel) ?? 0) + 1);

    const archetype = pathArchetype(profile);
    pathArchetypeCount.set(archetype, (pathArchetypeCount.get(archetype) ?? 0) + 1);

    const band = completionBand(profile.completion.total);
    completionBandCount.set(band, (completionBandCount.get(band) ?? 0) + 1);

    const profileBranchSignals = profile.experienceTimeline
      .map((item) => sanitizeAggregateText(item.summary))
      .filter((item) => item && hasBranchCue(item));

    if (profileBranchSignals.length > 0) {
      const label = `${majorLabel} -> ${goalLabel}`;
      const existing = branchPatternCount.get(label) ?? { count: 0, sampleSignals: [] };
      branchPatternCount.set(label, {
        count: existing.count + 1,
        sampleSignals: [...new Set([...existing.sampleSignals, ...profileBranchSignals])].slice(0, 3),
      });
    }
  }

  for (const request of handoffScope) {
    if (request.status === "approved") approvedHandoffs += 1;
    if (request.status === "pending") pendingHandoffs += 1;
    if (request.status === "rejected") rejectedHandoffs += 1;
  }

  for (const session of sessionScope) {
    if (session.proofOfWork?.qualityScore) {
      proofScoreTotal += session.proofOfWork.qualityScore;
      qualificationDepthTotal += session.negotiationSummary.qualificationDepth;
      reciprocityScoreTotal += session.negotiationSummary.reciprocityScore;
      scoredSessions += 1;
    }
  }

  for (const event of auditScope) {
    auditTypeCount.set(event.eventType, (auditTypeCount.get(event.eventType) ?? 0) + 1);
    const ageMs = Date.now() - new Date(event.createdAt).getTime();
    if (ageMs <= 24 * 60 * 60 * 1000) {
      last24hEvents += 1;
    }
    if (event.severity === "risk") {
      riskEvents += 1;
    }
  }

  const approvalBase = approvedHandoffs + rejectedHandoffs;

  return {
    scenarioFocus,
    school: normalizeSchoolName(store.users[0]?.school || store.profiles[0]?.school || "Fudan University"),
    totalAgents: profileScope.length,
    seniors: profileScope.filter((item) => item.role === "senior").length,
    juniors: profileScope.filter((item) => item.role === "junior").length,
    topScenarios: [...scenarioCount.entries()]
      .map(([scenario, count]) => ({ scenario, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 3),
    destinationHeat: [...destinationCount.entries()]
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5),
    activeSessions: sessionScope.filter((item) => item.status !== "completed").length,
    approvedHandoffs,
    pathArchetypes: [...pathArchetypeCount.entries()]
      .map(([label, count]) => ({
        label,
        count,
        share: profileScope.length > 0 ? Math.round((count / profileScope.length) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 4),
    branchPatterns: [...branchPatternCount.entries()]
      .map(([label, value]) => ({
        label,
        count: value.count,
        sampleSignals: value.sampleSignals,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 4),
    targetVisionHeat: [...targetVisionCount.entries()]
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5),
    completionBands: [...completionBandCount.entries()]
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count),
    negotiationQuality: {
      averageProofScore: scoredSessions > 0 ? Math.round(proofScoreTotal / scoredSessions) : 0,
      averageQualificationDepth:
        scoredSessions > 0 ? Math.round(qualificationDepthTotal / scoredSessions) : 0,
      averageReciprocityScore:
        scoredSessions > 0 ? Math.round(reciprocityScoreTotal / scoredSessions) : 0,
    },
    handoffConversion: {
      pending: pendingHandoffs,
      approved: approvedHandoffs,
      rejected: rejectedHandoffs,
      approvalRate: approvalBase > 0 ? Math.round((approvedHandoffs / approvalBase) * 100) : 0,
    },
    auditOverview: {
      totalEvents: auditScope.length,
      last24hEvents,
      riskEvents,
      topEventTypes: [...auditTypeCount.entries()]
        .map(([eventType, count]) => ({ eventType, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 5),
      recentRisks: auditScope
        .filter((item) => item.severity === "risk" || item.severity === "warning")
        .slice(0, 8)
        .map((item, index) => anonymizeAuditEntryForMetrics(item, index)),
    },
  };
}

export async function getRecommendationsForViewer(
  viewerId: string,
  scenario: ScenarioSpace,
  query: string,
): Promise<MatchRecommendation[]> {
  return queryMatches({ viewerId, scenario, query });
}

export async function getEffectiveSincereCredits(viewerId: string) {
  const profile = await getProfileByUserId(viewerId);
  if (!profile) return 0;
  return normalizeSincereCredits(profile).sincereCredits;
}

export async function importSeedSeniors(
  drafts: SeedSeniorDraft[],
): Promise<SeedSeniorImportResult> {
  if (drafts.length === 0) {
    return {
      ok: false,
      reason: "No seed seniors were provided.",
      created: 0,
      updated: 0,
      total: 0,
      importedUserIds: [],
    };
  }

  const store = await readStore();
  let created = 0;
  let updated = 0;
  const importedUserIds: string[] = [];
  const defaultPasswordHash = await hashPassword(IMPORTED_ACCOUNT_DEFAULT_PASSWORD);

  for (const draft of drafts) {
    const { user, profile } = seniorProfileFromDraft(draft);
    const existingUserIndex = store.users.findIndex((item) => item.id === user.id);
    const existingProfileIndex = store.profiles.findIndex((item) => item.userId === user.id);
    const seniorAlreadyExisted = existingUserIndex >= 0 || existingProfileIndex >= 0;

    if (existingUserIndex >= 0) {
      store.users[existingUserIndex] = user;
    } else {
      store.users.push(user);
    }

    if (existingProfileIndex >= 0) {
      store.profiles[existingProfileIndex] = {
        ...profile,
        badges: unique(["种子学长", ...store.profiles[existingProfileIndex].badges, ...profile.badges]),
        updatedAt: nowIso(),
      };
    } else {
      store.profiles.push(profile);
    }

    recordProfileVersion(store, profile, "seed");
    importedUserIds.push(user.id);
    if (seniorAlreadyExisted) {
      updated += 1;
    } else {
      created += 1;
    }
  }

  await writeStore(store);

  for (const userId of importedUserIds) {
    const user = store.users.find((item) => item.id === userId);
    if (!user) continue;

    await import("./mysql").then(({ upsertAuthUser }) =>
      upsertAuthUser({
        id: user.id,
        role: user.role,
        displayName: user.displayName,
        email: user.email,
        passwordHash: defaultPasswordHash,
        school: user.school || null,
        major: user.major || null,
        graduationYear: user.graduationYear || null,
      }),
    );
  }

  return {
    ok: true,
    reason: "Seed seniors have been imported into the REFUDAN store.",
    created,
    updated,
    total: drafts.length,
    importedUserIds,
  };
}

export async function recordViewerSwitch(input: {
  actorId?: string;
  nextViewerId: string;
  role?: Role;
}) {
  const store = await readStore();
  appendAuditLog(
    store,
    createAuditLog({
      eventType: "viewer.switched",
      actorType: "viewer",
      actorId: input.actorId ?? input.nextViewerId,
      subjectUserId: input.nextViewerId,
      summary: "用户切换了当前体验身份。",
      metadata: {
        role: input.role,
        nextViewerId: input.nextViewerId,
      },
    }),
  );
  await writeStore(store);
}

export async function respondToHandoffRequestV2(input: {
  requestId: string;
  viewerId: string;
  status: Extract<HandoffRequestStatus, "approved" | "rejected">;
  responseNote?: string;
}) {
  const store = await readStore();
  const request = store.handoffRequests.find((item) => item.id === input.requestId);
  if (!request) throw new Error("Request not found");
  if (request.seniorId !== input.viewerId) {
    throw new Error("Only the senior owner can respond to this request.");
  }
  if (request.status !== "pending") {
    throw new Error("This request has already been resolved.");
  }

  const session = store.sessions.find((item) => item.id === request.sessionId);
  const senior = store.profiles.find((item) => item.userId === request.seniorId);
  if (!session || !senior) throw new Error("Related records not found");

  const respondedAt = nowIso();
  const responseNote = input.responseNote?.trim() || undefined;
  const updatedRequest: HandoffRequest = {
    ...request,
    status: input.status,
    respondedAt,
    responseNote,
    settlementStatus: input.status === "approved" ? "pending_feedback" : "settled",
    settledAt: input.status === "rejected" ? respondedAt : undefined,
  };

  store.handoffRequests = store.handoffRequests.map((item) =>
    item.id === input.requestId ? updatedRequest : item,
  );

  store.sessions = store.sessions.map((item) => {
    if (item.id !== request.sessionId) return item;

    const protocolEvents = normalizeProtocolEvents(
      item.id,
      item.protocolEvents,
      item.protocolStage,
      item.updatedAt ?? item.createdAt ?? respondedAt,
    );

    return {
      ...item,
      status: "completed",
      protocolStage: "closed",
      protocolEvents: [
        ...protocolEvents,
        {
          id: `${item.id}-event-${protocolEvents.length + 1}`,
          actor: "senior_agent",
          stage: "handoff_review",
          type: "handoff",
          title:
            input.status === "approved"
              ? "Senior approved the human introduction"
              : "Senior declined the human introduction",
          detail:
            input.status === "approved"
              ? responseNote
                ? `The senior approved the handoff and added this note: ${responseNote}`
                : "The senior approved the handoff and unlocked the private contact channel for this session."
              : responseNote
                ? `The senior declined the handoff and explained the boundary: ${responseNote}`
                : "The senior declined the handoff and kept the conversation at the agent layer.",
          createdAt: respondedAt,
        },
        {
          id: `${item.id}-event-${protocolEvents.length + 2}`,
          actor: "system",
          stage: "closed",
          type: "session",
          title: "Session closed after handoff decision",
          detail:
            input.status === "approved"
              ? `Contact unlock is now active for this session.${senior.contactUnlock.email ? ` Primary revealed contact: ${senior.contactUnlock.email}.` : ""}`
              : "The session is now closed without contact unlock. The junior can still rate the interaction.",
          createdAt: respondedAt,
        },
      ],
      updatedAt: respondedAt,
    } satisfies A2ASession;
  });

  appendAuditLog(
    store,
    createAuditLog({
      eventType: "handoff.responded",
      actorType: "viewer",
      actorId: input.viewerId,
      subjectUserId: request.juniorId,
      severity: input.status === "approved" ? "warning" : "info",
      summary:
        input.status === "approved"
          ? "Senior approved a human handoff request."
          : "Senior declined a human handoff request.",
      metadata: {
        requestId: input.requestId,
        sessionId: request.sessionId,
        status: input.status,
      },
    }),
  );

  await writeStore(store);
  return updatedRequest;
}

export async function addRatingV2(input: {
  sessionId: string;
  viewerId: string;
  score: number;
  note: string;
}) {
  const store = await readStore();
  const session = store.sessions.find((item) => item.id === input.sessionId);
  if (!session) throw new Error("Session not found");
  if (session.juniorId !== input.viewerId) {
    throw new Error("Only the junior owner can rate this session.");
  }
  if (session.status === "running") {
    throw new Error("Finish at least one full A2A round before submitting a rating.");
  }

  const createdAt = nowIso();
  const existing = store.ratings.find(
    (item) => item.sessionId === input.sessionId && item.juniorId === input.viewerId,
  );

  const rating: RatingRecord = existing
    ? {
        ...existing,
        score: input.score,
        note: input.note,
        createdAt,
      }
    : {
        id: `rating-${Date.now()}`,
        sessionId: input.sessionId,
        juniorId: input.viewerId,
        seniorId: session.seniorId,
        score: input.score,
        note: input.note,
        createdAt,
      };

  store.ratings = existing
    ? store.ratings.map((item) => (item.id === existing.id ? rating : item))
    : [rating, ...store.ratings];

  const related = store.ratings.filter((item) => item.seniorId === session.seniorId);
  const average = related.reduce((sum, item) => sum + item.score, 0) / related.length;

  store.profiles = store.profiles.map((item) =>
    item.userId === session.seniorId
      ? {
          ...item,
          rating: {
            average: Number(average.toFixed(1)),
            count: related.length,
          },
          mentorCredits: item.mentorCredits + input.score * 2,
          badges:
            average >= 4.7 && !item.badges.includes("Top rated")
              ? [...item.badges, "Top rated"]
              : item.badges,
          updatedAt: createdAt,
        }
      : item,
  );

  store.handoffRequests = store.handoffRequests.map((item) =>
    item.sessionId === input.sessionId && item.juniorId === input.viewerId
      ? {
          ...item,
          settlementStatus: "settled",
          settledAt: createdAt,
        }
      : item,
  );

  store.sessions = store.sessions.map((item) => {
    if (item.id !== input.sessionId) return item;

    const protocolEvents = normalizeProtocolEvents(
      item.id,
      item.protocolEvents,
      item.protocolStage,
      item.updatedAt ?? item.createdAt ?? createdAt,
    );

    return {
      ...item,
      protocolEvents: [
        ...protocolEvents,
        {
          id: `${item.id}-event-${protocolEvents.length + 1}`,
          actor: "junior_agent",
          stage: item.protocolStage === "closed" ? "closed" : "handoff_review",
          type: "session",
          title: "Junior submitted final feedback",
          detail: `The junior submitted a ${input.score}/5 rating and added written feedback for settlement.`,
          createdAt,
        },
        {
          id: `${item.id}-event-${protocolEvents.length + 2}`,
          actor: "system",
          stage: "closed",
          type: "session",
          title: "Mentor-credit settlement written back",
          detail: `The senior received ${input.score * 2} mentor credits and the rating summary was refreshed.`,
          createdAt,
        },
      ],
      updatedAt: createdAt,
    } satisfies A2ASession;
  });

  appendAuditLog(
    store,
    createAuditLog({
      eventType: "rating.submitted",
      actorType: "viewer",
      actorId: input.viewerId,
      subjectUserId: session.seniorId,
      summary: "Junior submitted a session rating and settled the mentor feedback loop.",
      metadata: {
        sessionId: input.sessionId,
        score: input.score,
      },
    }),
  );

  await writeStore(store);
  return rating;
}
