import type {
  A2ASession,
  AgentProfile,
  AuditLogEntry,
  BuildJob,
  HandoffRequest,
  ProfileVersion,
  RatingRecord,
  RefudanStore,
  Role,
  ViewerUser,
} from "./domain";
import { ensureMysqlDatabase, getMysqlPool, mysqlConfigured } from "./db/mysql";
import { profileTrajectoryEmbedding } from "./matching";

export { mysqlConfigured } from "./db/mysql";

export interface MysqlSchemaResult {
  ok: boolean;
  reason: string;
}

export interface MysqlAuthUserRow {
  id: string;
  role: Role;
  displayName: string;
  email: string;
  passwordHash: string;
  school: string | null;
  major: string | null;
  graduationYear: number | null;
}

export interface MysqlSessionRow {
  id: string;
  userId: string;
  expiresAt: string;
  createdAt: string;
  lastSeenAt: string;
}

async function mysqlColumnExists(input: {
  tableName: string;
  columnName: string;
}) {
  const pool = getMysqlPool();
  const [rows] = await pool.query(
    `
      SELECT COUNT(*) AS count
      FROM information_schema.columns
      WHERE table_schema = DATABASE()
        AND table_name = ?
        AND column_name = ?
    `,
    [input.tableName, input.columnName],
  );

  const row = Array.isArray(rows) ? (rows[0] as Record<string, unknown> | undefined) : undefined;
  return Number(row?.count ?? 0) > 0;
}

async function ensureMysqlColumn(input: {
  tableName: string;
  columnName: string;
  definitionSql: string;
}) {
  const exists = await mysqlColumnExists({
    tableName: input.tableName,
    columnName: input.columnName,
  });

  if (exists) return;

  const pool = getMysqlPool();
  await pool.query(`ALTER TABLE \`${input.tableName}\` ADD COLUMN ${input.definitionSql}`);
}

function parseJsonField<T>(value: unknown, fallback: T): T {
  if (value == null) return fallback;
  if (typeof value === "string") {
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  }
  return value as T;
}

function iso(value: unknown) {
  if (!value) return "";
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

function toMysqlDatetime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(date.getUTCDate()).padStart(2, "0");
  const hh = String(date.getUTCHours()).padStart(2, "0");
  const mi = String(date.getUTCMinutes()).padStart(2, "0");
  const ss = String(date.getUTCSeconds()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd} ${hh}:${mi}:${ss}`;
}

export function mysqlDatabasePreview(databaseUrl: string | undefined) {
  if (!databaseUrl) return "";
  try {
    const parsed = new URL(databaseUrl);
    return `${parsed.protocol}//${parsed.username ? `${parsed.username}:***@` : ""}${parsed.host}${parsed.pathname}`;
  } catch {
    return "configured";
  }
}

export async function ensureMysqlSchema(): Promise<MysqlSchemaResult> {
  if (!mysqlConfigured()) {
    return {
      ok: false,
      reason: "DATABASE_URL is not configured.",
    };
  }

  await ensureMysqlDatabase();
  const pool = getMysqlPool();

  await pool.query(`
    CREATE TABLE IF NOT EXISTS refudan_users (
      id VARCHAR(191) PRIMARY KEY,
      role VARCHAR(32) NOT NULL,
      display_name VARCHAR(191) NOT NULL,
      email VARCHAR(191) NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      school VARCHAR(191) NULL,
      major VARCHAR(191) NULL,
      graduation_year INT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS refudan_auth_sessions (
      id VARCHAR(191) PRIMARY KEY,
      user_id VARCHAR(191) NOT NULL,
      expires_at TIMESTAMP NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      last_seen_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_refudan_auth_sessions_user_id (user_id),
      INDEX idx_refudan_auth_sessions_expires_at (expires_at)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS refudan_profiles (
      id VARCHAR(191) PRIMARY KEY,
      user_id VARCHAR(191) NOT NULL,
      display_name VARCHAR(191) NOT NULL,
      role VARCHAR(32) NOT NULL,
      email VARCHAR(191) NOT NULL,
      school VARCHAR(191) NOT NULL,
      major VARCHAR(191) NOT NULL,
      goal TEXT NOT NULL,
      target_vision TEXT NOT NULL,
      privacy_tier VARCHAR(32) NOT NULL,
      summary TEXT NOT NULL,
      scenarios JSON NOT NULL,
      source_accounts JSON NOT NULL,
      experience_timeline JSON NOT NULL,
      skill_graph JSON NOT NULL,
      persona JSON NOT NULL,
      evidence JSON NOT NULL,
      contact_unlock JSON NOT NULL,
      completion JSON NOT NULL,
      rating JSON NOT NULL,
      badges JSON NOT NULL,
      sincere_credits INT NOT NULL DEFAULT 0,
      sincere_credits_daily_limit INT NOT NULL DEFAULT 10,
      sincere_credits_last_reset_at VARCHAR(64) NULL,
      mentor_credits INT NOT NULL DEFAULT 0,
      verified_by_email BOOLEAN NOT NULL DEFAULT FALSE,
      published_at VARCHAR(64) NULL,
      unpublished_at VARCHAR(64) NULL,
      updated_at VARCHAR(64) NOT NULL,
      trajectory_embedding_json JSON NULL,
      INDEX idx_refudan_profiles_user_id (user_id),
      INDEX idx_refudan_profiles_role (role)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS refudan_build_jobs (
      id VARCHAR(191) PRIMARY KEY,
      viewer_id VARCHAR(191) NOT NULL,
      status VARCHAR(32) NOT NULL,
      source_accounts JSON NOT NULL,
      active_result BOOLEAN NOT NULL DEFAULT FALSE,
      result_snapshot JSON NULL,
      diagnostics JSON NULL,
      input_payload JSON NULL,
      profile_id VARCHAR(191) NULL,
      summary TEXT NULL,
      error TEXT NULL,
      created_at VARCHAR(64) NOT NULL,
      completed_at VARCHAR(64) NULL,
      INDEX idx_refudan_build_jobs_viewer_id (viewer_id)
    )
  `);
  await ensureMysqlColumn({
    tableName: "refudan_build_jobs",
    columnName: "active_result",
    definitionSql: "`active_result` BOOLEAN NOT NULL DEFAULT FALSE",
  });
  await ensureMysqlColumn({
    tableName: "refudan_build_jobs",
    columnName: "result_snapshot",
    definitionSql: "`result_snapshot` JSON NULL",
  });

  await pool.query(`
    CREATE TABLE IF NOT EXISTS refudan_sessions (
      id VARCHAR(191) PRIMARY KEY,
      junior_id VARCHAR(191) NOT NULL,
      senior_id VARCHAR(191) NOT NULL,
      scenario VARCHAR(32) NOT NULL,
      query TEXT NOT NULL,
      status VARCHAR(32) NOT NULL,
      sincerity_spent INT NOT NULL DEFAULT 0,
      match_snapshot JSON NULL,
      proof_of_work JSON NOT NULL,
      protocol_stage VARCHAR(64) NOT NULL,
      round_index INT NOT NULL DEFAULT 1,
      next_action_hint TEXT NOT NULL,
      mutual_checklist JSON NOT NULL,
      open_questions JSON NOT NULL,
      turn_count INT NOT NULL DEFAULT 0,
      protocol_events JSON NOT NULL,
      turns JSON NOT NULL,
      generated_briefing JSON NOT NULL,
      negotiation_summary JSON NOT NULL,
      icebreaker_round INT NOT NULL DEFAULT 0,
      created_at VARCHAR(64) NOT NULL,
      updated_at VARCHAR(64) NOT NULL,
      INDEX idx_refudan_sessions_junior_id (junior_id),
      INDEX idx_refudan_sessions_senior_id (senior_id)
    )
  `);
  await ensureMysqlColumn({
    tableName: "refudan_sessions",
    columnName: "icebreaker_round",
    definitionSql: "`icebreaker_round` INT NOT NULL DEFAULT 0",
  });

  await pool.query(`
    CREATE TABLE IF NOT EXISTS refudan_handoff_requests (
      id VARCHAR(191) PRIMARY KEY,
      session_id VARCHAR(191) NOT NULL,
      junior_id VARCHAR(191) NOT NULL,
      senior_id VARCHAR(191) NOT NULL,
      status VARCHAR(32) NOT NULL,
      note TEXT NOT NULL,
      response_note TEXT NULL,
      settlement_status VARCHAR(64) NULL,
      requested_at VARCHAR(64) NOT NULL,
      responded_at VARCHAR(64) NULL,
      settled_at VARCHAR(64) NULL,
      INDEX idx_refudan_handoff_requests_senior_id (senior_id),
      INDEX idx_refudan_handoff_requests_junior_id (junior_id)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS refudan_ratings (
      id VARCHAR(191) PRIMARY KEY,
      session_id VARCHAR(191) NOT NULL,
      senior_id VARCHAR(191) NOT NULL,
      junior_id VARCHAR(191) NOT NULL,
      score INT NOT NULL,
      note TEXT NOT NULL,
      created_at VARCHAR(64) NOT NULL,
      INDEX idx_refudan_ratings_senior_id (senior_id),
      INDEX idx_refudan_ratings_junior_id (junior_id)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS refudan_profile_versions (
      id VARCHAR(191) PRIMARY KEY,
      profile_id VARCHAR(191) NOT NULL,
      user_id VARCHAR(191) NOT NULL,
      summary TEXT NOT NULL,
      target_vision TEXT NOT NULL,
      privacy_tier VARCHAR(32) NOT NULL,
      banned_topics JSON NOT NULL,
      personality_axes JSON NOT NULL,
      source_count INT NOT NULL DEFAULT 0,
      evidence_count INT NOT NULL DEFAULT 0,
      completion_total INT NOT NULL DEFAULT 0,
      persona_archetype VARCHAR(191) NOT NULL,
      persona_tone VARCHAR(191) NOT NULL,
      suggested_openers JSON NOT NULL,
      top_skills JSON NOT NULL,
      path_tags JSON NOT NULL,
      evidence_preview JSON NOT NULL,
      timeline_titles JSON NOT NULL,
      reason VARCHAR(64) NOT NULL,
      created_at VARCHAR(64) NOT NULL,
      INDEX idx_refudan_profile_versions_user_id (user_id)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS refudan_audit_logs (
      id VARCHAR(191) PRIMARY KEY,
      created_at VARCHAR(64) NOT NULL,
      event_type VARCHAR(64) NOT NULL,
      actor_type VARCHAR(64) NOT NULL,
      actor_id VARCHAR(191) NULL,
      subject_user_id VARCHAR(191) NULL,
      severity VARCHAR(32) NOT NULL,
      summary TEXT NOT NULL,
      metadata JSON NULL,
      INDEX idx_refudan_audit_logs_subject_user_id (subject_user_id),
      INDEX idx_refudan_audit_logs_actor_id (actor_id)
    )
  `);

  return {
    ok: true,
    reason: "MySQL schema is ready.",
  };
}

export async function clearMysqlBusinessData() {
  if (!mysqlConfigured()) {
    return {
      ok: false,
      reason: "DATABASE_URL is not configured.",
    };
  }

  const pool = getMysqlPool();
  await ensureMysqlSchema();

  await pool.query("DELETE FROM refudan_audit_logs");
  await pool.query("DELETE FROM refudan_ratings");
  await pool.query("DELETE FROM refudan_handoff_requests");
  await pool.query("DELETE FROM refudan_sessions");
  await pool.query("DELETE FROM refudan_build_jobs");
  await pool.query("DELETE FROM refudan_profile_versions");
  await pool.query("DELETE FROM refudan_profiles");

  return {
    ok: true,
    reason: "MySQL business data has been cleared.",
  };
}

export async function readAuthUserByEmail(email: string): Promise<MysqlAuthUserRow | null> {
  await ensureMysqlSchema();
  const pool = getMysqlPool();
  const [rows] = await pool.query(
    `SELECT id, role, display_name, email, password_hash, school, major, graduation_year
     FROM refudan_users WHERE email = ? LIMIT 1`,
    [email],
  );
  const row = Array.isArray(rows) ? (rows[0] as Record<string, unknown> | undefined) : undefined;
  if (!row) return null;

  return {
    id: String(row.id),
    role: String(row.role) as Role,
    displayName: String(row.display_name),
    email: String(row.email),
    passwordHash: String(row.password_hash),
    school: row.school ? String(row.school) : null,
    major: row.major ? String(row.major) : null,
    graduationYear: row.graduation_year == null ? null : Number(row.graduation_year),
  };
}

export async function readAuthUserById(userId: string): Promise<MysqlAuthUserRow | null> {
  await ensureMysqlSchema();
  const pool = getMysqlPool();
  const [rows] = await pool.query(
    `SELECT id, role, display_name, email, password_hash, school, major, graduation_year
     FROM refudan_users WHERE id = ? LIMIT 1`,
    [userId],
  );
  const row = Array.isArray(rows) ? (rows[0] as Record<string, unknown> | undefined) : undefined;
  if (!row) return null;

  return {
    id: String(row.id),
    role: String(row.role) as Role,
    displayName: String(row.display_name),
    email: String(row.email),
    passwordHash: String(row.password_hash),
    school: row.school ? String(row.school) : null,
    major: row.major ? String(row.major) : null,
    graduationYear: row.graduation_year == null ? null : Number(row.graduation_year),
  };
}

export async function upsertAuthUser(input: {
  id: string;
  role: Role;
  displayName: string;
  email: string;
  passwordHash: string;
  school?: string | null;
  major?: string | null;
  graduationYear?: number | null;
}) {
  await ensureMysqlSchema();
  const pool = getMysqlPool();
  await pool.query(
    `
      INSERT INTO refudan_users (
        id, role, display_name, email, password_hash, school, major, graduation_year
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON DUPLICATE KEY UPDATE
        role = VALUES(role),
        display_name = VALUES(display_name),
        email = VALUES(email),
        password_hash = VALUES(password_hash),
        school = VALUES(school),
        major = VALUES(major),
        graduation_year = VALUES(graduation_year)
    `,
    [
      input.id,
      input.role,
      input.displayName,
      input.email,
      input.passwordHash,
      input.school ?? null,
      input.major ?? null,
      input.graduationYear ?? null,
    ],
  );
}

export async function updateAuthUserProfileFields(input: {
  id: string;
  displayName?: string;
  email?: string;
  school?: string | null;
  major?: string | null;
  graduationYear?: number | null;
}) {
  await ensureMysqlSchema();
  const assignments: string[] = [];
  const values: Array<string | number | null> = [];

  if (input.displayName !== undefined) {
    assignments.push("display_name = ?");
    values.push(input.displayName);
  }
  if (input.email !== undefined) {
    assignments.push("email = ?");
    values.push(input.email);
  }
  if (input.school !== undefined) {
    assignments.push("school = ?");
    values.push(input.school ?? null);
  }
  if (input.major !== undefined) {
    assignments.push("major = ?");
    values.push(input.major ?? null);
  }
  if (input.graduationYear !== undefined) {
    assignments.push("graduation_year = ?");
    values.push(input.graduationYear ?? null);
  }

  if (assignments.length === 0) return;

  const pool = getMysqlPool();
  await pool.query(
    `
      UPDATE refudan_users
      SET ${assignments.join(", ")}
      WHERE id = ?
    `,
    [...values, input.id],
  );
}

export async function createAuthSession(input: { id: string; userId: string; expiresAt: string }) {
  await ensureMysqlSchema();
  const pool = getMysqlPool();
  await pool.query(
    `
      INSERT INTO refudan_auth_sessions (id, user_id, expires_at, created_at, last_seen_at)
      VALUES (?, ?, ?, NOW(), NOW())
    `,
    [input.id, input.userId, toMysqlDatetime(input.expiresAt)],
  );
}

export async function readAuthSession(sessionId: string): Promise<MysqlSessionRow | null> {
  await ensureMysqlSchema();
  const pool = getMysqlPool();
  const [rows] = await pool.query(
    `
      SELECT id, user_id, expires_at, created_at, last_seen_at
      FROM refudan_auth_sessions
      WHERE id = ?
      LIMIT 1
    `,
    [sessionId],
  );
  const row = Array.isArray(rows) ? (rows[0] as Record<string, unknown> | undefined) : undefined;
  if (!row) return null;
  return {
    id: String(row.id),
    userId: String(row.user_id),
    expiresAt: iso(row.expires_at),
    createdAt: iso(row.created_at),
    lastSeenAt: iso(row.last_seen_at),
  };
}

export async function touchAuthSession(sessionId: string) {
  await ensureMysqlSchema();
  const pool = getMysqlPool();
  await pool.query(
    `
      UPDATE refudan_auth_sessions
      SET last_seen_at = NOW()
      WHERE id = ?
    `,
    [sessionId],
  );
}

export async function deleteAuthSession(sessionId: string) {
  await ensureMysqlSchema();
  const pool = getMysqlPool();
  await pool.query("DELETE FROM refudan_auth_sessions WHERE id = ?", [sessionId]);
}

export async function deleteExpiredAuthSessions() {
  await ensureMysqlSchema();
  const pool = getMysqlPool();
  await pool.query("DELETE FROM refudan_auth_sessions WHERE expires_at < NOW()");
}

function readUserRows(rows: unknown[]): ViewerUser[] {
  return rows.map((row) => {
    const item = row as Record<string, unknown>;
    return {
      id: String(item.id),
      role: String(item.role) as Role,
      displayName: String(item.display_name),
      email: String(item.email),
      school: item.school ? String(item.school) : "",
      major: item.major ? String(item.major) : "",
      graduationYear: item.graduation_year == null ? 0 : Number(item.graduation_year),
    };
  });
}

function readProfileRows(rows: unknown[]): AgentProfile[] {
  return rows.map((row) => {
    const item = row as Record<string, unknown>;
    return {
      id: String(item.id),
      userId: String(item.user_id),
      displayName: String(item.display_name),
      role: String(item.role) as Role,
      email: String(item.email),
      school: String(item.school),
      major: String(item.major),
      goal: String(item.goal),
      targetVision: String(item.target_vision),
      privacyTier: String(item.privacy_tier) as AgentProfile["privacyTier"],
      summary: String(item.summary),
      scenarios: parseJsonField<AgentProfile["scenarios"]>(item.scenarios, []),
      sourceAccounts: parseJsonField<AgentProfile["sourceAccounts"]>(item.source_accounts, []),
      experienceTimeline: parseJsonField<AgentProfile["experienceTimeline"]>(item.experience_timeline, []),
      skillGraph: parseJsonField<AgentProfile["skillGraph"]>(item.skill_graph, []),
      persona: parseJsonField<AgentProfile["persona"]>(item.persona, {
        archetype: "",
        tone: "",
        personalityAxes: {
          ambition: 70,
          academicPractical: 55,
          warmth: 65,
          directness: 55,
        },
        bannedTopics: [],
        suggestedOpeners: [],
        citationStyle: "",
      }),
      evidence: parseJsonField<AgentProfile["evidence"]>(item.evidence, []),
      contactUnlock: parseJsonField<AgentProfile["contactUnlock"]>(item.contact_unlock, {}),
      completion: parseJsonField<AgentProfile["completion"]>(item.completion, {
        structured: 0,
        sourceCoverage: 0,
        shadowTraining: 0,
        evidenceDensity: 0,
        total: 0,
      }),
      rating: parseJsonField<AgentProfile["rating"]>(item.rating, {
        average: 0,
        count: 0,
      }),
      badges: parseJsonField<AgentProfile["badges"]>(item.badges, []),
      sincereCredits: Number(item.sincere_credits ?? 0),
      sincereCreditsDailyLimit: Number(item.sincere_credits_daily_limit ?? 10),
      sincereCreditsLastResetAt: item.sincere_credits_last_reset_at
        ? String(item.sincere_credits_last_reset_at)
        : undefined,
      mentorCredits: Number(item.mentor_credits ?? 0),
      verifiedByEmail: Boolean(item.verified_by_email),
      publishedAt: item.published_at ? String(item.published_at) : undefined,
      unpublishedAt: item.unpublished_at ? String(item.unpublished_at) : undefined,
      updatedAt: String(item.updated_at),
    };
  });
}

function readBuildJobRows(rows: unknown[]): BuildJob[] {
  return rows.map((row) => {
    const item = row as Record<string, unknown>;
    return {
      id: String(item.id),
      viewerId: String(item.viewer_id),
      status: String(item.status) as BuildJob["status"],
      sourceAccounts: parseJsonField<BuildJob["sourceAccounts"]>(item.source_accounts, []),
      activeResult: Boolean(item.active_result),
      resultSnapshot: parseJsonField<BuildJob["resultSnapshot"]>(
        item.result_snapshot,
        undefined as BuildJob["resultSnapshot"] | undefined,
      ),
      diagnostics: parseJsonField<BuildJob["diagnostics"]>(
        item.diagnostics,
        undefined as BuildJob["diagnostics"] | undefined,
      ),
      input: parseJsonField<BuildJob["input"]>(
        item.input_payload,
        undefined as BuildJob["input"] | undefined,
      ),
      profileId: item.profile_id ? String(item.profile_id) : undefined,
      summary: item.summary ? String(item.summary) : undefined,
      error: item.error ? String(item.error) : undefined,
      createdAt: String(item.created_at),
      completedAt: item.completed_at ? String(item.completed_at) : undefined,
    };
  });
}

function readSessionRows(rows: unknown[]): A2ASession[] {
  return rows.map((row) => {
    const item = row as Record<string, unknown>;
    return {
      id: String(item.id),
      juniorId: String(item.junior_id),
      seniorId: String(item.senior_id),
      scenario: String(item.scenario) as A2ASession["scenario"],
      query: String(item.query),
      matchSnapshot: parseJsonField<A2ASession["matchSnapshot"]>(
        item.match_snapshot,
        undefined as A2ASession["matchSnapshot"] | undefined,
      ),
      status: String(item.status) as A2ASession["status"],
      sinceritySpent: Number(item.sincerity_spent ?? 0),
      proofOfWork: parseJsonField<A2ASession["proofOfWork"]>(item.proof_of_work, {
        sincerityNote: "",
        qualificationAnswer: "",
        exchangeOffer: "",
        qualityScore: 0,
      }),
      protocolStage: String(item.protocol_stage ?? "intent_alignment") as A2ASession["protocolStage"],
      roundIndex: Number(item.round_index ?? 1),
      nextActionHint: String(item.next_action_hint ?? ""),
      mutualChecklist: parseJsonField<A2ASession["mutualChecklist"]>(item.mutual_checklist, []),
      openQuestions: parseJsonField<A2ASession["openQuestions"]>(item.open_questions, []),
      turnCount: Number(item.turn_count ?? 0),
      icebreakerRound: Number(item.icebreaker_round ?? 0),
      protocolEvents: parseJsonField<A2ASession["protocolEvents"]>(item.protocol_events, []),
      turns: parseJsonField<A2ASession["turns"]>(item.turns, []),
      generatedBriefing: parseJsonField<A2ASession["generatedBriefing"]>(item.generated_briefing, {
        junior: "",
        senior: "",
      }),
      negotiationSummary: parseJsonField<A2ASession["negotiationSummary"]>(item.negotiation_summary, {
        qualificationDepth: 0,
        reciprocityScore: 0,
        politenessScore: 0,
        recommendation: "review",
      }),
      createdAt: String(item.created_at),
      updatedAt: String(item.updated_at),
    };
  });
}

function readHandoffRows(rows: unknown[]): HandoffRequest[] {
  return rows.map((row) => {
    const item = row as Record<string, unknown>;
    return {
      id: String(item.id),
      sessionId: String(item.session_id),
      juniorId: String(item.junior_id),
      seniorId: String(item.senior_id),
      status: String(item.status) as HandoffRequest["status"],
      note: String(item.note),
      responseNote: item.response_note ? String(item.response_note) : undefined,
      settlementStatus: item.settlement_status
        ? (String(item.settlement_status) as HandoffRequest["settlementStatus"])
        : undefined,
      requestedAt: String(item.requested_at),
      respondedAt: item.responded_at ? String(item.responded_at) : undefined,
      settledAt: item.settled_at ? String(item.settled_at) : undefined,
    };
  });
}

function readRatingRows(rows: unknown[]): RatingRecord[] {
  return rows.map((row) => {
    const item = row as Record<string, unknown>;
    return {
      id: String(item.id),
      sessionId: String(item.session_id),
      seniorId: String(item.senior_id),
      juniorId: String(item.junior_id),
      score: Number(item.score),
      note: String(item.note),
      createdAt: String(item.created_at),
    };
  });
}

function readVersionRows(rows: unknown[]): ProfileVersion[] {
  return rows.map((row) => {
    const item = row as Record<string, unknown>;
    return {
      id: String(item.id),
      profileId: String(item.profile_id),
      userId: String(item.user_id),
      summary: String(item.summary),
      targetVision: String(item.target_vision),
      privacyTier: String(item.privacy_tier) as ProfileVersion["privacyTier"],
      bannedTopics: parseJsonField<ProfileVersion["bannedTopics"]>(item.banned_topics, []),
      personalityAxes: parseJsonField<ProfileVersion["personalityAxes"]>(item.personality_axes, {
        ambition: 70,
        academicPractical: 55,
        warmth: 65,
        directness: 55,
      }),
      sourceCount: Number(item.source_count ?? 0),
      evidenceCount: Number(item.evidence_count ?? 0),
      completionTotal: Number(item.completion_total ?? 0),
      personaArchetype: String(item.persona_archetype ?? ""),
      personaTone: String(item.persona_tone ?? ""),
      suggestedOpeners: parseJsonField<ProfileVersion["suggestedOpeners"]>(item.suggested_openers, []),
      topSkills: parseJsonField<ProfileVersion["topSkills"]>(item.top_skills, []),
      pathTags: parseJsonField<ProfileVersion["pathTags"]>(item.path_tags, []),
      evidencePreview: parseJsonField<ProfileVersion["evidencePreview"]>(item.evidence_preview, []),
      timelineTitles: parseJsonField<ProfileVersion["timelineTitles"]>(item.timeline_titles, []),
      reason: String(item.reason) as ProfileVersion["reason"],
      createdAt: String(item.created_at),
    };
  });
}

function readAuditRows(rows: unknown[]): AuditLogEntry[] {
  return rows.map((row) => {
    const item = row as Record<string, unknown>;
    return {
      id: String(item.id),
      createdAt: String(item.created_at),
      eventType: String(item.event_type) as AuditLogEntry["eventType"],
      actorType: String(item.actor_type) as AuditLogEntry["actorType"],
      actorId: item.actor_id ? String(item.actor_id) : undefined,
      subjectUserId: item.subject_user_id ? String(item.subject_user_id) : undefined,
      severity: String(item.severity) as AuditLogEntry["severity"],
      summary: String(item.summary),
      metadata: parseJsonField<Record<string, unknown> | undefined>(
        item.metadata,
        undefined as Record<string, unknown> | undefined,
      ),
    };
  });
}

export async function readStoreFromMysql(): Promise<RefudanStore | null> {
  if (!mysqlConfigured()) return null;
  await ensureMysqlSchema();

  const pool = getMysqlPool();
  const [usersRows] = await pool.query(
    "SELECT id, role, display_name, email, school, major, graduation_year FROM refudan_users ORDER BY created_at ASC",
  );
  const [profilesRows] = await pool.query("SELECT * FROM refudan_profiles ORDER BY updated_at DESC");
  const [buildJobsRows] = await pool.query("SELECT * FROM refudan_build_jobs ORDER BY created_at DESC");
  const [sessionsRows] = await pool.query("SELECT * FROM refudan_sessions ORDER BY created_at DESC");
  const [handoffRows] = await pool.query("SELECT * FROM refudan_handoff_requests ORDER BY requested_at DESC");
  const [ratingRows] = await pool.query("SELECT * FROM refudan_ratings ORDER BY created_at DESC");
  const [versionRows] = await pool.query("SELECT * FROM refudan_profile_versions ORDER BY created_at DESC");
  const [auditRows] = await pool.query("SELECT * FROM refudan_audit_logs ORDER BY created_at DESC");

  const users = readUserRows(Array.isArray(usersRows) ? usersRows : []);
  const profiles = readProfileRows(Array.isArray(profilesRows) ? profilesRows : []);
  const buildJobs = readBuildJobRows(Array.isArray(buildJobsRows) ? buildJobsRows : []);
  const sessions = readSessionRows(Array.isArray(sessionsRows) ? sessionsRows : []);
  const handoffRequests = readHandoffRows(Array.isArray(handoffRows) ? handoffRows : []);
  const ratings = readRatingRows(Array.isArray(ratingRows) ? ratingRows : []);
  const profileVersions = readVersionRows(Array.isArray(versionRows) ? versionRows : []);
  const auditLogs = readAuditRows(Array.isArray(auditRows) ? auditRows : []);

  if (users.length === 0 && profiles.length === 0) return null;

  return {
    users,
    profiles: profiles.map((profile) => {
      const user = users.find((candidate) => candidate.id === profile.userId);
      return {
        ...profile,
        displayName: profile.displayName || user?.displayName || "",
        email: profile.email || user?.email || "",
      };
    }),
    buildJobs,
    sessions,
    handoffRequests,
    ratings,
    profileVersions,
    auditLogs,
  };
}

export async function writeStoreToMysql(store: RefudanStore) {
  await ensureMysqlSchema();
  const pool = getMysqlPool();

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    await connection.query("DELETE FROM refudan_audit_logs");
    await connection.query("DELETE FROM refudan_ratings");
    await connection.query("DELETE FROM refudan_handoff_requests");
    await connection.query("DELETE FROM refudan_sessions");
    await connection.query("DELETE FROM refudan_build_jobs");
    await connection.query("DELETE FROM refudan_profile_versions");
    await connection.query("DELETE FROM refudan_profiles");

    for (const user of store.users) {
      const [existingRows] = await connection.query(
        "SELECT password_hash FROM refudan_users WHERE id = ? LIMIT 1",
        [user.id],
      );
      const existing = Array.isArray(existingRows)
        ? (existingRows[0] as Record<string, unknown> | undefined)
        : undefined;

      await connection.query(
        `
          INSERT INTO refudan_users (
            id, role, display_name, email, password_hash, school, major, graduation_year
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          ON DUPLICATE KEY UPDATE
            role = VALUES(role),
            display_name = VALUES(display_name),
            email = VALUES(email),
            school = VALUES(school),
            major = VALUES(major),
            graduation_year = VALUES(graduation_year)
        `,
        [
          user.id,
          user.role,
          user.displayName,
          user.email,
          existing?.password_hash ? String(existing.password_hash) : "__PLACEHOLDER_PASSWORD_HASH__",
          user.school || null,
          user.major || null,
          user.graduationYear || null,
        ],
      );
    }

    for (const profile of store.profiles) {
      await connection.query(
        `
          INSERT INTO refudan_profiles (
            id, user_id, display_name, role, email, school, major, goal, target_vision,
            privacy_tier, summary, scenarios, source_accounts, experience_timeline, skill_graph,
            persona, evidence, contact_unlock, completion, rating, badges, sincere_credits,
            sincere_credits_daily_limit, sincere_credits_last_reset_at, mentor_credits,
            verified_by_email, published_at, unpublished_at, updated_at, trajectory_embedding_json
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
        [
          profile.id,
          profile.userId,
          profile.displayName,
          profile.role,
          profile.email,
          profile.school,
          profile.major,
          profile.goal,
          profile.targetVision,
          profile.privacyTier,
          profile.summary,
          JSON.stringify(profile.scenarios),
          JSON.stringify(profile.sourceAccounts),
          JSON.stringify(profile.experienceTimeline),
          JSON.stringify(profile.skillGraph),
          JSON.stringify(profile.persona),
          JSON.stringify(profile.evidence),
          JSON.stringify(profile.contactUnlock),
          JSON.stringify(profile.completion),
          JSON.stringify(profile.rating),
          JSON.stringify(profile.badges),
          profile.sincereCredits,
          profile.sincereCreditsDailyLimit ?? 10,
          profile.sincereCreditsLastResetAt ?? null,
          profile.mentorCredits,
          profile.verifiedByEmail,
          profile.publishedAt ?? null,
          profile.unpublishedAt ?? null,
          profile.updatedAt,
          JSON.stringify(profileTrajectoryEmbedding(profile)),
        ],
      );

      await connection.query(
        `
          UPDATE refudan_users
          SET display_name = ?, email = ?, school = ?, major = ?
          WHERE id = ?
        `,
        [profile.displayName, profile.email, profile.school, profile.major, profile.userId],
      );
    }

    for (const job of store.buildJobs) {
      await connection.query(
        `
          INSERT INTO refudan_build_jobs (
            id, viewer_id, status, source_accounts, active_result, result_snapshot, diagnostics, input_payload, profile_id, summary, error, created_at, completed_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
        [
          job.id,
          job.viewerId,
          job.status,
          JSON.stringify(job.sourceAccounts),
          job.activeResult ?? false,
          JSON.stringify(job.resultSnapshot ?? null),
          JSON.stringify(job.diagnostics ?? null),
          JSON.stringify(job.input ?? null),
          job.profileId ?? null,
          job.summary ?? null,
          job.error ?? null,
          job.createdAt,
          job.completedAt ?? null,
        ],
      );
    }

    for (const session of store.sessions) {
      await connection.query(
        `
          INSERT INTO refudan_sessions (
            id, junior_id, senior_id, scenario, query, status, sincerity_spent, match_snapshot, proof_of_work,
            protocol_stage, round_index, next_action_hint, mutual_checklist, open_questions, turn_count,
            protocol_events, turns, generated_briefing, negotiation_summary, icebreaker_round, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
        [
          session.id,
          session.juniorId,
          session.seniorId,
          session.scenario,
          session.query,
          session.status,
          session.sinceritySpent,
          JSON.stringify(session.matchSnapshot ?? null),
          JSON.stringify(session.proofOfWork),
          session.protocolStage ?? "intent_alignment",
          session.roundIndex ?? 1,
          session.nextActionHint ?? "",
          JSON.stringify(session.mutualChecklist ?? []),
          JSON.stringify(session.openQuestions ?? []),
          session.turnCount ?? 0,
          JSON.stringify(session.protocolEvents ?? []),
          JSON.stringify(session.turns ?? []),
          JSON.stringify(session.generatedBriefing),
          JSON.stringify(session.negotiationSummary),
          session.icebreakerRound ?? 0,
          session.createdAt,
          session.updatedAt,
        ],
      );
    }

    for (const handoff of store.handoffRequests) {
      await connection.query(
        `
          INSERT INTO refudan_handoff_requests (
            id, session_id, junior_id, senior_id, status, note, response_note, settlement_status, requested_at, responded_at, settled_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
        [
          handoff.id,
          handoff.sessionId,
          handoff.juniorId,
          handoff.seniorId,
          handoff.status,
          handoff.note,
          handoff.responseNote ?? null,
          handoff.settlementStatus ?? null,
          handoff.requestedAt,
          handoff.respondedAt ?? null,
          handoff.settledAt ?? null,
        ],
      );
    }

    for (const rating of store.ratings) {
      await connection.query(
        `
          INSERT INTO refudan_ratings (
            id, session_id, senior_id, junior_id, score, note, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?)
        `,
        [
          rating.id,
          rating.sessionId,
          rating.seniorId,
          rating.juniorId,
          rating.score,
          rating.note,
          rating.createdAt,
        ],
      );
    }

    for (const version of store.profileVersions) {
      await connection.query(
        `
          INSERT INTO refudan_profile_versions (
            id, profile_id, user_id, summary, target_vision, privacy_tier, banned_topics, personality_axes,
            source_count, evidence_count, completion_total, persona_archetype, persona_tone,
            suggested_openers, top_skills, path_tags, evidence_preview, timeline_titles, reason, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
        [
          version.id,
          version.profileId,
          version.userId,
          version.summary,
          version.targetVision,
          version.privacyTier,
          JSON.stringify(version.bannedTopics),
          JSON.stringify(version.personalityAxes),
          version.sourceCount,
          version.evidenceCount,
          version.completionTotal,
          version.personaArchetype,
          version.personaTone,
          JSON.stringify(version.suggestedOpeners),
          JSON.stringify(version.topSkills),
          JSON.stringify(version.pathTags),
          JSON.stringify(version.evidencePreview),
          JSON.stringify(version.timelineTitles),
          version.reason,
          version.createdAt,
        ],
      );
    }

    for (const audit of store.auditLogs) {
      await connection.query(
        `
          INSERT INTO refudan_audit_logs (
            id, created_at, event_type, actor_type, actor_id, subject_user_id, severity, summary, metadata
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
        [
          audit.id,
          audit.createdAt,
          audit.eventType,
          audit.actorType,
          audit.actorId ?? null,
          audit.subjectUserId ?? null,
          audit.severity,
          audit.summary,
          JSON.stringify(audit.metadata ?? null),
        ],
      );
    }

    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
