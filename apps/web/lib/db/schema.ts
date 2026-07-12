import { boolean, int, json, mysqlTable, text, timestamp, varchar } from "drizzle-orm/mysql-core";

export const refudanUsers = mysqlTable("refudan_users", {
  id: varchar("id", { length: 191 }).primaryKey(),
  role: varchar("role", { length: 32 }).notNull(),
  displayName: varchar("display_name", { length: 191 }).notNull(),
  email: varchar("email", { length: 191 }).notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  school: varchar("school", { length: 191 }),
  major: varchar("major", { length: 191 }),
  graduationYear: int("graduation_year"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const refudanAuthSessions = mysqlTable("refudan_auth_sessions", {
  id: varchar("id", { length: 191 }).primaryKey(),
  userId: varchar("user_id", { length: 191 }).notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  lastSeenAt: timestamp("last_seen_at").defaultNow().notNull(),
});

export const refudanProfiles = mysqlTable("refudan_profiles", {
  id: varchar("id", { length: 191 }).primaryKey(),
  userId: varchar("user_id", { length: 191 }).notNull(),
  displayName: varchar("display_name", { length: 191 }).notNull(),
  role: varchar("role", { length: 32 }).notNull(),
  email: varchar("email", { length: 191 }).notNull(),
  school: varchar("school", { length: 191 }).notNull(),
  major: varchar("major", { length: 191 }).notNull(),
  goal: text("goal").notNull(),
  targetVision: text("target_vision").notNull(),
  privacyTier: varchar("privacy_tier", { length: 32 }).notNull(),
  summary: text("summary").notNull(),
  scenarios: json("scenarios").notNull(),
  sourceAccounts: json("source_accounts").notNull(),
  experienceTimeline: json("experience_timeline").notNull(),
  skillGraph: json("skill_graph").notNull(),
  persona: json("persona").notNull(),
  evidence: json("evidence").notNull(),
  contactUnlock: json("contact_unlock").notNull(),
  completion: json("completion").notNull(),
  rating: json("rating").notNull(),
  badges: json("badges").notNull(),
  sincereCredits: int("sincere_credits").notNull().default(0),
  sincereCreditsDailyLimit: int("sincere_credits_daily_limit").notNull().default(10),
  sincereCreditsLastResetAt: varchar("sincere_credits_last_reset_at", { length: 64 }),
  mentorCredits: int("mentor_credits").notNull().default(0),
  verifiedByEmail: boolean("verified_by_email").notNull().default(false),
  publishedAt: varchar("published_at", { length: 64 }),
  unpublishedAt: varchar("unpublished_at", { length: 64 }),
  updatedAt: varchar("updated_at", { length: 64 }).notNull(),
  trajectoryEmbeddingJson: json("trajectory_embedding_json"),
});

export const refudanBuildJobs = mysqlTable("refudan_build_jobs", {
  id: varchar("id", { length: 191 }).primaryKey(),
  viewerId: varchar("viewer_id", { length: 191 }).notNull(),
  status: varchar("status", { length: 32 }).notNull(),
  sourceAccounts: json("source_accounts").notNull(),
  activeResult: boolean("active_result").notNull().default(false),
  resultSnapshot: json("result_snapshot"),
  diagnostics: json("diagnostics"),
  inputPayload: json("input_payload"),
  profileId: varchar("profile_id", { length: 191 }),
  summary: text("summary"),
  error: text("error"),
  createdAt: varchar("created_at", { length: 64 }).notNull(),
  completedAt: varchar("completed_at", { length: 64 }),
});

export const refudanSessions = mysqlTable("refudan_sessions", {
  id: varchar("id", { length: 191 }).primaryKey(),
  juniorId: varchar("junior_id", { length: 191 }).notNull(),
  seniorId: varchar("senior_id", { length: 191 }).notNull(),
  scenario: varchar("scenario", { length: 32 }).notNull(),
  query: text("query").notNull(),
  status: varchar("status", { length: 32 }).notNull(),
  sinceritySpent: int("sincerity_spent").notNull().default(0),
  matchSnapshot: json("match_snapshot"),
  proofOfWork: json("proof_of_work").notNull(),
  protocolStage: varchar("protocol_stage", { length: 64 }).notNull().default("intent_alignment"),
  roundIndex: int("round_index").notNull().default(1),
  nextActionHint: text("next_action_hint").notNull(),
  mutualChecklist: json("mutual_checklist").notNull(),
  openQuestions: json("open_questions").notNull(),
  turnCount: int("turn_count").notNull().default(0),
  protocolEvents: json("protocol_events").notNull(),
  turns: json("turns").notNull(),
  generatedBriefing: json("generated_briefing").notNull(),
  negotiationSummary: json("negotiation_summary").notNull(),
  createdAt: varchar("created_at", { length: 64 }).notNull(),
  updatedAt: varchar("updated_at", { length: 64 }).notNull(),
});

export const refudanHandoffRequests = mysqlTable("refudan_handoff_requests", {
  id: varchar("id", { length: 191 }).primaryKey(),
  sessionId: varchar("session_id", { length: 191 }).notNull(),
  juniorId: varchar("junior_id", { length: 191 }).notNull(),
  seniorId: varchar("senior_id", { length: 191 }).notNull(),
  status: varchar("status", { length: 32 }).notNull(),
  note: text("note").notNull(),
  responseNote: text("response_note"),
  settlementStatus: varchar("settlement_status", { length: 64 }),
  requestedAt: varchar("requested_at", { length: 64 }).notNull(),
  respondedAt: varchar("responded_at", { length: 64 }),
  settledAt: varchar("settled_at", { length: 64 }),
});

export const refudanRatings = mysqlTable("refudan_ratings", {
  id: varchar("id", { length: 191 }).primaryKey(),
  sessionId: varchar("session_id", { length: 191 }).notNull(),
  seniorId: varchar("senior_id", { length: 191 }).notNull(),
  juniorId: varchar("junior_id", { length: 191 }).notNull(),
  score: int("score").notNull(),
  note: text("note").notNull(),
  createdAt: varchar("created_at", { length: 64 }).notNull(),
});

export const refudanProfileVersions = mysqlTable("refudan_profile_versions", {
  id: varchar("id", { length: 191 }).primaryKey(),
  profileId: varchar("profile_id", { length: 191 }).notNull(),
  userId: varchar("user_id", { length: 191 }).notNull(),
  summary: text("summary").notNull(),
  targetVision: text("target_vision").notNull(),
  privacyTier: varchar("privacy_tier", { length: 32 }).notNull(),
  bannedTopics: json("banned_topics").notNull(),
  personalityAxes: json("personality_axes").notNull(),
  sourceCount: int("source_count").notNull().default(0),
  evidenceCount: int("evidence_count").notNull().default(0),
  completionTotal: int("completion_total").notNull().default(0),
  personaArchetype: varchar("persona_archetype", { length: 191 }).notNull(),
  personaTone: varchar("persona_tone", { length: 191 }).notNull(),
  suggestedOpeners: json("suggested_openers").notNull(),
  topSkills: json("top_skills").notNull(),
  pathTags: json("path_tags").notNull(),
  evidencePreview: json("evidence_preview").notNull(),
  timelineTitles: json("timeline_titles").notNull(),
  reason: varchar("reason", { length: 64 }).notNull(),
  createdAt: varchar("created_at", { length: 64 }).notNull(),
});

export const refudanAuditLogs = mysqlTable("refudan_audit_logs", {
  id: varchar("id", { length: 191 }).primaryKey(),
  createdAt: varchar("created_at", { length: 64 }).notNull(),
  eventType: varchar("event_type", { length: 64 }).notNull(),
  actorType: varchar("actor_type", { length: 64 }).notNull(),
  actorId: varchar("actor_id", { length: 191 }),
  subjectUserId: varchar("subject_user_id", { length: 191 }),
  severity: varchar("severity", { length: 32 }).notNull(),
  summary: text("summary").notNull(),
  metadata: json("metadata"),
});

export const allBusinessTables = [
  refudanProfiles,
  refudanBuildJobs,
  refudanSessions,
  refudanHandoffRequests,
  refudanRatings,
  refudanProfileVersions,
  refudanAuditLogs,
] as const;

export const allAuthTables = [refudanUsers, refudanAuthSessions] as const;
