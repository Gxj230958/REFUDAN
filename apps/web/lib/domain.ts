export type Role = "admin" | "junior" | "senior";

export type ScenarioSpace = "career" | "research" | "collaboration";

export type PrivacyTier = "public" | "handshake" | "handoff_only";

export type SourcePlatform = "github" | "xiaohongshu";

export type BuildJobStatus = "queued" | "running" | "completed" | "failed";

export type HandoffRequestStatus = "pending" | "approved" | "rejected";

export interface CollectorDebugPayload {
  [key: string]: unknown;
}

export type SourceRecoveryCode =
  | "xhs_login_required"
  | "legacy_pipeline_missing"
  | "github_profile_unavailable"
  | "python_collector_unavailable"
  | "source_temporarily_unavailable"
  | "synthetic_fallback"
  | "unknown";

export interface SourceCollectionDiagnostic {
  platform: SourcePlatform;
  url: string;
  status: "collected" | "failed";
  message: string;
  recoverable: boolean;
  strategy: "legacy" | "python" | "synthetic";
  failureCode?: SourceRecoveryCode;
  recoveryTitle?: string;
  recoverySteps?: string[];
  retryAction?: "retry_failed_sources" | "rebuild_from_vault" | "save_sources";
  requiresRelogin?: boolean;
  debug?: CollectorDebugPayload;
}

export interface PersonalityAxes {
  ambition: number;
  academicPractical: number;
  warmth: number;
  directness: number;
}

export interface SourceAccount {
  id: string;
  platform: SourcePlatform;
  url: string;
  consentGranted: boolean;
  consentVersion?: string;
  consentedAt?: string;
  lastConsentScope?: string;
  status: "pending" | "collected" | "failed";
  evidenceCount: number;
  lastCollectedAt?: string;
}

export interface ExperienceEvent {
  id: string;
  title: string;
  organization: string;
  stage: string;
  startedAt: string;
  endedAt?: string;
  summary: string;
  schoolTier: number;
  majorCluster: number;
  domain: number;
  organizationType: number;
  roleType: number;
  phase: number;
  skills: string[];
  outcomes: string[];
}

export interface KnowledgeGraphNode {
  id: string;
  label: string;
  kind: "skill" | "topic" | "organization" | "path" | "evidence";
  weight: number;
  relations: string[];
}

export interface PersonaPack {
  archetype: string;
  tone: string;
  personalityAxes: PersonalityAxes;
  bannedTopics: string[];
  suggestedOpeners: string[];
  citationStyle: string;
}

export type PersonaProviderMode = "local" | "remote";

export interface PersonaProviderDiagnostics {
  requested: PersonaProviderMode;
  used: PersonaProviderMode;
  model?: string;
  endpoint?: string;
  warnings: string[];
}

export interface CompletionBreakdown {
  structured: number;
  sourceCoverage: number;
  shadowTraining: number;
  evidenceDensity: number;
  total: number;
}

export type PublishReadinessLevel = "ready" | "caution" | "blocked";

export type PublishReadinessIssueSeverity = "warning" | "blocking";

export type PublishReadinessIssueCode =
  | "missing_authorized_source"
  | "source_not_collected"
  | "source_partial_failure"
  | "synthetic_fallback"
  | "thin_timeline"
  | "thin_skill_graph"
  | "thin_evidence"
  | "shadow_training_weak"
  | "privacy_not_ready"
  | "stale_or_missing_build";

export interface PublishReadinessIssue {
  code: PublishReadinessIssueCode;
  severity: PublishReadinessIssueSeverity;
  title: string;
  detail: string;
  recommendation: string;
}

export interface PublishReadiness {
  level: PublishReadinessLevel;
  score: number;
  summary: string;
  canEnterPlaza: boolean;
  canStartA2A: boolean;
  lastCompletedBuildAt?: string;
  strengths: string[];
  recommendations: string[];
  checklist: {
    authorizedSources: boolean;
    collectedSources: boolean;
    timeline: boolean;
    skillGraph: boolean;
    evidence: boolean;
    shadowTraining: boolean;
    privacy: boolean;
    recentBuild: boolean;
  };
  issues: PublishReadinessIssue[];
}

export type AuditActorType = "viewer" | "system" | "collector" | "admin";

export type AuditEventType =
  | "viewer.switched"
  | "source.saved"
  | "build.created"
  | "build.rebuilt"
  | "build.completed"
  | "build.failed"
  | "profile.updated"
  | "match.queried"
  | "a2a.created"
  | "a2a.advanced"
  | "a2a.deleted"
  | "handoff.requested"
  | "handoff.responded"
  | "rating.submitted"
  | "seed.imported"
  | "store.reset";

export interface AuditLogEntry {
  id: string;
  createdAt: string;
  eventType: AuditEventType;
  actorType: AuditActorType;
  actorId?: string;
  subjectUserId?: string;
  severity: "info" | "warning" | "risk";
  summary: string;
  metadata?: Record<string, unknown>;
}

export interface RatingSummary {
  average: number;
  count: number;
}

export interface AgentProfile {
  id: string;
  userId: string;
  displayName: string;
  role: Role;
  email: string;
  school: string;
  major: string;
  goal: string;
  targetVision: string;
  summary: string;
  /** Optional 0-200 char self-description the user writes to guide agent generation. */
  selfDescription?: string;
  scenarios: ScenarioSpace[];
  privacyTier: PrivacyTier;
  sourceAccounts: SourceAccount[];
  experienceTimeline: ExperienceEvent[];
  skillGraph: KnowledgeGraphNode[];
  persona: PersonaPack;
  evidence: string[];
  contactUnlock: {
    wechat?: string;
    email?: string;
    xiaohongshu?: string;
  };
  completion: CompletionBreakdown;
  rating: RatingSummary;
  badges: string[];
  sincereCredits: number;
  sincereCreditsDailyLimit?: number;
  sincereCreditsLastResetAt?: string;
  mentorCredits: number;
  verifiedByEmail: boolean;
  publishedAt?: string;
  unpublishedAt?: string;
  updatedAt: string;
}

export interface ViewerUser {
  id: string;
  role: Role;
  displayName: string;
  email: string;
  school: string;
  major: string;
  graduationYear: number;
}

export interface BuildJob {
  id: string;
  viewerId: string;
  status: BuildJobStatus;
  createdAt: string;
  completedAt?: string;
  error?: string;
  sourceAccounts: SourceAccount[];
  profileId?: string;
  summary?: string;
  activeResult?: boolean;
  resultSnapshot?: {
    summary: string;
    targetVision: string;
    privacyTier: PrivacyTier;
    sourceAccounts: SourceAccount[];
    experienceTimeline: ExperienceEvent[];
    skillGraph: KnowledgeGraphNode[];
    evidence: string[];
    scenarios: ScenarioSpace[];
    completion: CompletionBreakdown;
    persona: PersonaPack;
    badges: string[];
    profileUpdatedAt: string;
  };
  diagnostics?: {
    strategy: "legacy" | "python" | "synthetic" | "hybrid";
    warnings: string[];
    personaProvider?: PersonaProviderDiagnostics;
    collectorDebug?: CollectorDebugPayload;
    sourceResults: SourceCollectionDiagnostic[];
  };
  input?: {
    school: string;
    major: string;
    goal: string;
    targetVision: string;
    bannedTopics: string[];
    personalityAxes: PersonalityAxes;
    consentVersion?: string;
    consentRecordedAt?: string;
  };
}

export type MatchLane = "most_similar" | "branch_reference" | "goal_reached";

export type MatchLaneScoreMap = Record<MatchLane, number>;
export type MatchLaneNarrativeMap = Record<MatchLane, string>;

export interface MatchScoreBreakdown {
  recall: number;
  recallSource?: "pgvector" | "memory";
  trajectory: number;
  trajectoryFrechet: number;
  vision: number;
  keyword: number;
  completion: number;
  rating: number;
  activity: number;
  total: number;
  reason: string[];
  matchedSkills: string[];
  keywordHits: string[];
  sharedTopics: string[];
  branchSignals: string[];
  trajectoryAnchors: string[];
  visionTrace: string;
  lane: MatchLane;
  laneScores: MatchLaneScoreMap;
  laneNarratives: MatchLaneNarrativeMap;
  recallRank: number;
  rerankRank: number;
  candidatePoolSize: number;
}

export interface MatchRecommendation {
  senior: AgentProfile;
  breakdown: MatchScoreBreakdown;
}

export interface A2ATurn {
  id: string;
  actor: "junior_agent" | "senior_agent" | "protocol" | "junior_user";
  content: string;
  citations: string[];
  objective: string;
  createdAt: string;
  /**
   * Who physically produced this turn. "human" marks messages a real user typed
   * (e.g. a junior asking a senior agent directly); "agent" marks generated
   * agent/protocol turns. Optional for backward compatibility with older stores.
   */
  sender?: "agent" | "human";
}

export type A2AProtocolStage =
  | "intent_alignment"
  | "qualification_probe"
  | "value_exchange"
  | "path_advice"
  | "handoff_review"
  | "closed";

export interface A2AProtocolEvent {
  id: string;
  actor: "junior_agent" | "senior_agent" | "protocol" | "system";
  stage: A2AProtocolStage;
  type:
    | "proof_of_work"
    | "match"
    | "qualification"
    | "value_exchange"
    | "path_advice"
    | "handoff"
    | "privacy"
    | "briefing"
    | "session";
  title: string;
  detail: string;
  createdAt: string;
}

export interface A2ASession {
  id: string;
  juniorId: string;
  seniorId: string;
  scenario: ScenarioSpace;
  query: string;
  matchSnapshot?: {
    recall: number;
    trajectory: number;
    keyword: number;
    total: number;
    lane: MatchLane;
    matchedSkills: string[];
    keywordHits: string[];
    sharedTopics: string[];
    branchSignals: string[];
    trajectoryAnchors: string[];
    visionTrace: string;
    reason: string[];
  };
  status: "running" | "ready_for_handoff" | "completed";
  sinceritySpent: number;
  proofOfWork: {
    sincerityNote: string;
    qualificationAnswer: string;
    exchangeOffer: string;
    qualityScore: number;
  };
  protocolStage: A2AProtocolStage;
  roundIndex: number;
  nextActionHint: string;
  mutualChecklist: string[];
  openQuestions: string[];
  turnCount: number;
  /**
   * How many junior→senior ice-breaking Q&A rounds have been generated for this
   * session. 0 = not started; the junior chooses when to start and whether to
   * advance each next round, up to a fixed maximum. Optional for backward
   * compatibility with sessions created before this field existed.
   */
  icebreakerRound?: number;
  protocolEvents: Array<A2AProtocolEvent | string>;
  turns: A2ATurn[];
  generatedBriefing: {
    junior: string;
    senior: string;
  };
  negotiationSummary: {
    qualificationDepth: number;
    reciprocityScore: number;
    politenessScore: number;
    recommendation: "approve" | "review" | "reject";
  };
  createdAt: string;
  updatedAt: string;
}

export interface HandoffRequest {
  id: string;
  sessionId: string;
  juniorId: string;
  seniorId: string;
  status: HandoffRequestStatus;
  requestedAt: string;
  respondedAt?: string;
  note: string;
  responseNote?: string;
  settledAt?: string;
  settlementStatus?: "pending_feedback" | "settled";
}

export interface RatingRecord {
  id: string;
  sessionId: string;
  seniorId: string;
  juniorId: string;
  score: number;
  note: string;
  createdAt: string;
}

export interface ProfileVersion {
  id: string;
  profileId: string;
  userId: string;
  summary: string;
  targetVision: string;
  privacyTier: PrivacyTier;
  bannedTopics: string[];
  personalityAxes: PersonalityAxes;
  sourceCount: number;
  evidenceCount: number;
  completionTotal: number;
  personaArchetype: string;
  personaTone: string;
  suggestedOpeners: string[];
  topSkills: string[];
  pathTags: string[];
  evidencePreview: string[];
  timelineTitles: string[];
  reason: "seed" | "build_job" | "shadow_training" | "privacy_update";
  createdAt: string;
}

export interface SchoolMetricsSnapshot {
  scenarioFocus: ScenarioSpace | "all";
  school: string;
  totalAgents: number;
  seniors: number;
  juniors: number;
  topScenarios: Array<{ scenario: ScenarioSpace; count: number }>;
  destinationHeat: Array<{ label: string; count: number }>;
  activeSessions: number;
  approvedHandoffs: number;
  pathArchetypes: Array<{
    label: string;
    count: number;
    share: number;
  }>;
  branchPatterns: Array<{
    label: string;
    count: number;
    sampleSignals: string[];
  }>;
  targetVisionHeat: Array<{
    label: string;
    count: number;
  }>;
  completionBands: Array<{
    label: string;
    count: number;
  }>;
  negotiationQuality: {
    averageProofScore: number;
    averageQualificationDepth: number;
    averageReciprocityScore: number;
  };
  handoffConversion: {
    pending: number;
    approved: number;
    rejected: number;
    approvalRate: number;
  };
  auditOverview: {
    totalEvents: number;
    last24hEvents: number;
    riskEvents: number;
    topEventTypes: Array<{
      eventType: AuditEventType;
      count: number;
    }>;
    recentRisks: AuditLogEntry[];
  };
}

export interface AuditCenterFilters {
  severity: AuditLogEntry["severity"] | "all";
  eventType: AuditEventType | "all";
  keyword?: string;
  actorId?: string;
  subjectUserId?: string;
  relatedId?: string;
  limit: number;
}

export interface AuditCenterFocusEntity {
  kind: "viewer" | "session" | "build_job" | "handoff_request" | "unknown";
  id: string;
  title: string;
  subtitle: string;
  relatedEventCount: number;
  riskEventCount: number;
  warningEventCount: number;
  lastEventAt?: string;
  topEventTypes: Array<{
    eventType: AuditEventType;
    count: number;
  }>;
  metadata: Array<{
    label: string;
    value: string;
  }>;
}

export interface AuditCenterSnapshot {
  filters: AuditCenterFilters;
  totalEvents: number;
  matchedEvents: number;
  riskEvents: number;
  warningEvents: number;
  infoEvents: number;
  last24hEvents: number;
  focusEntity: AuditCenterFocusEntity | null;
  flaggedPatterns: Array<{
    id: string;
    severity: "warning" | "risk";
    title: string;
    detail: string;
    relatedActorId?: string;
    eventIds: string[];
  }>;
  events: AuditLogEntry[];
}

export interface ViewerRiskSummary {
  viewerId: string;
  activeWarnings: Array<{
    id: string;
    severity: "warning" | "risk";
    title: string;
    detail: string;
  }>;
  canRetryBuilds: boolean;
  canLaunchA2A: boolean;
  suggestedActions: string[];
}

export interface SourceVaultPlatformSnapshot {
  platform: SourcePlatform;
  configured: boolean;
  currentUrl?: string;
  consentGranted: boolean;
  consentVersion?: string;
  consentedAt?: string;
  consentScope?: string;
  sourceStatus: SourceAccount["status"] | "missing";
  evidenceCount: number;
  lastCollectedAt?: string;
  latestJobId?: string;
  latestJobStatus?: BuildJobStatus;
  latestJobSummary?: string;
  latestJobCreatedAt?: string;
  latestSuccessAt?: string;
  latestFailedJobId?: string;
  latestFailureAt?: string;
  latestFailureCode?: SourceRecoveryCode;
  latestFailureMessage?: string;
  latestRecoveryTitle?: string;
  latestRecoverySteps: string[];
  latestRetryAction?: SourceCollectionDiagnostic["retryAction"];
  requiresRelogin: boolean;
  buildUsageCount: number;
  successfulBuildCount: number;
  failedBuildCount: number;
  usedInLatestCompletedBuild: boolean;
}

export interface SourceVaultSnapshot {
  viewerId: string;
  totalConfiguredSources: number;
  authorizedSources: number;
  collectedSources: number;
  latestJobId?: string;
  latestJobStatus?: BuildJobStatus;
  latestCompletedBuildAt?: string;
  platforms: SourceVaultPlatformSnapshot[];
}

export interface SeniorDashboardSnapshot {
  viewerId: string;
  published: boolean;
  publishedAt?: string;
  unpublishedAt?: string;
  mentorCredits: number;
  ratingAverage: number;
  ratingCount: number;
  completionTotal: number;
  totalSessions: number;
  activeSessions: number;
  pendingRequests: number;
  approvedRequests: number;
  rejectedRequests: number;
  approvalRate: number;
  settledRequests: number;
  averageProofScore: number;
  averagePolitenessScore: number;
  averageReciprocityScore: number;
  topIncomingTopics: Array<{
    label: string;
    count: number;
  }>;
  topMatchedScenarios: Array<{
    scenario: ScenarioSpace;
    count: number;
  }>;
  recentSessionIds: string[];
  recentRequestIds: string[];
  averageResponseHours: number;
  latestRequestAt?: string;
  latestApprovedAt?: string;
  latestSettledAt?: string;
}

export interface SeedSeniorDraft {
  userId?: string;
  displayName: string;
  email: string;
  school: string;
  major: string;
  graduationYear: number;
  goal: string;
  targetVision: string;
  summary: string;
  scenarios: ScenarioSpace[];
  badges: string[];
  evidence: string[];
  skillLabels: string[];
  githubUrl: string;
  xhsUrl: string;
  contact: {
    wechat?: string;
    email?: string;
    xiaohongshu?: string;
  };
  ratingAverage?: number;
  ratingCount?: number;
}

export interface SeedSeniorImportResult {
  ok: boolean;
  reason: string;
  created: number;
  updated: number;
  total: number;
  importedUserIds: string[];
}

export interface RefudanStore {
  users: ViewerUser[];
  profiles: AgentProfile[];
  buildJobs: BuildJob[];
  sessions: A2ASession[];
  handoffRequests: HandoffRequest[];
  ratings: RatingRecord[];
  profileVersions: ProfileVersion[];
  auditLogs: AuditLogEntry[];
}
