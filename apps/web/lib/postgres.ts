const POSTGRES_SCHEMA_SQL = `
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS refudan_users (
  id TEXT PRIMARY KEY,
  role TEXT NOT NULL,
  display_name TEXT NOT NULL,
  email TEXT NOT NULL,
  school TEXT NOT NULL,
  major TEXT NOT NULL,
  graduation_year INTEGER NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS refudan_profiles (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES refudan_users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL,
  email TEXT NOT NULL,
  school TEXT NOT NULL,
  major TEXT NOT NULL,
  goal TEXT NOT NULL,
  target_vision TEXT NOT NULL,
  privacy_tier TEXT NOT NULL,
  summary TEXT NOT NULL,
  scenarios JSONB NOT NULL,
  source_accounts JSONB NOT NULL,
  experience_timeline JSONB NOT NULL,
  skill_graph JSONB NOT NULL,
  persona JSONB NOT NULL,
  evidence JSONB NOT NULL,
  contact_unlock JSONB NOT NULL,
  completion JSONB NOT NULL,
  rating JSONB NOT NULL,
  badges JSONB NOT NULL,
  sincere_credits INTEGER NOT NULL DEFAULT 0,
  sincere_credits_daily_limit INTEGER NOT NULL DEFAULT 10,
  sincere_credits_last_reset_at TIMESTAMPTZ,
  mentor_credits INTEGER NOT NULL DEFAULT 0,
  verified_by_email BOOLEAN NOT NULL DEFAULT FALSE,
  published_at TIMESTAMPTZ,
  unpublished_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  trajectory_embedding vector(8)
);

CREATE INDEX IF NOT EXISTS idx_refudan_profiles_user_id ON refudan_profiles(user_id);
CREATE INDEX IF NOT EXISTS idx_refudan_profiles_role ON refudan_profiles(role);

CREATE TABLE IF NOT EXISTS refudan_build_jobs (
  id TEXT PRIMARY KEY,
  viewer_id TEXT NOT NULL REFERENCES refudan_users(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  source_accounts JSONB NOT NULL,
  diagnostics JSONB,
  input_payload JSONB,
  profile_id TEXT,
  summary TEXT,
  error TEXT,
  created_at TIMESTAMPTZ NOT NULL,
  completed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS refudan_sessions (
  id TEXT PRIMARY KEY,
  junior_id TEXT NOT NULL REFERENCES refudan_users(id) ON DELETE CASCADE,
  senior_id TEXT NOT NULL REFERENCES refudan_users(id) ON DELETE CASCADE,
  scenario TEXT NOT NULL,
  query TEXT NOT NULL,
  status TEXT NOT NULL,
  sincerity_spent INTEGER NOT NULL DEFAULT 0,
  match_snapshot JSONB,
  proof_of_work JSONB NOT NULL DEFAULT '{}'::jsonb,
  protocol_stage TEXT NOT NULL DEFAULT 'intent_alignment',
  round_index INTEGER NOT NULL DEFAULT 1,
  next_action_hint TEXT NOT NULL DEFAULT '',
  mutual_checklist JSONB NOT NULL DEFAULT '[]'::jsonb,
  open_questions JSONB NOT NULL DEFAULT '[]'::jsonb,
  turn_count INTEGER NOT NULL DEFAULT 0,
  protocol_events JSONB NOT NULL,
  turns JSONB NOT NULL,
  generated_briefing JSONB NOT NULL,
  negotiation_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS refudan_handoff_requests (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES refudan_sessions(id) ON DELETE CASCADE,
  junior_id TEXT NOT NULL REFERENCES refudan_users(id) ON DELETE CASCADE,
  senior_id TEXT NOT NULL REFERENCES refudan_users(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  note TEXT NOT NULL,
  response_note TEXT,
  settlement_status TEXT,
  requested_at TIMESTAMPTZ NOT NULL,
  responded_at TIMESTAMPTZ,
  settled_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS refudan_ratings (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES refudan_sessions(id) ON DELETE CASCADE,
  senior_id TEXT NOT NULL REFERENCES refudan_users(id) ON DELETE CASCADE,
  junior_id TEXT NOT NULL REFERENCES refudan_users(id) ON DELETE CASCADE,
  score INTEGER NOT NULL,
  note TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS refudan_profile_versions (
  id TEXT PRIMARY KEY,
  profile_id TEXT NOT NULL REFERENCES refudan_profiles(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES refudan_users(id) ON DELETE CASCADE,
  summary TEXT NOT NULL,
  target_vision TEXT NOT NULL,
  privacy_tier TEXT NOT NULL,
  banned_topics JSONB NOT NULL,
  personality_axes JSONB NOT NULL DEFAULT '{}'::jsonb,
  source_count INTEGER NOT NULL DEFAULT 0,
  evidence_count INTEGER NOT NULL DEFAULT 0,
  completion_total INTEGER NOT NULL DEFAULT 0,
  persona_archetype TEXT NOT NULL DEFAULT '',
  persona_tone TEXT NOT NULL DEFAULT '',
  suggested_openers JSONB NOT NULL DEFAULT '[]'::jsonb,
  top_skills JSONB NOT NULL DEFAULT '[]'::jsonb,
  path_tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  evidence_preview JSONB NOT NULL DEFAULT '[]'::jsonb,
  timeline_titles JSONB NOT NULL DEFAULT '[]'::jsonb,
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS refudan_audit_logs (
  id TEXT PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL,
  event_type TEXT NOT NULL,
  actor_type TEXT NOT NULL,
  actor_id TEXT,
  subject_user_id TEXT,
  severity TEXT NOT NULL,
  summary TEXT NOT NULL,
  metadata JSONB
);
`;

type QueryablePool = {
  query: (sql: string, values?: unknown[]) => Promise<unknown>;
};

let poolPromise: Promise<QueryablePool | null> | null = null;

export function postgresConfigured() {
  return Boolean(process.env.DATABASE_URL);
}

async function loadPgPool(): Promise<QueryablePool | null> {
  if (!process.env.DATABASE_URL) return null;
  const loader = new Function("return import('pg')");
  const pgModule = (await loader()) as {
    Pool: new (input: { connectionString: string; max: number }) => QueryablePool;
  };
  return new pgModule.Pool({
    connectionString: process.env.DATABASE_URL,
    max: 5,
  });
}

export async function getPostgresPool() {
  if (!process.env.DATABASE_URL) return null;
  if (!poolPromise) {
    poolPromise = loadPgPool();
  }
  return poolPromise;
}

export async function ensurePostgresSchema() {
  const currentPool = await getPostgresPool();
  if (!currentPool) {
    return {
      ok: false,
      reason: "DATABASE_URL is not configured.",
    };
  }

  await currentPool.query(POSTGRES_SCHEMA_SQL);
  await currentPool.query(
    "ALTER TABLE refudan_sessions ADD COLUMN IF NOT EXISTS match_snapshot JSONB",
  );
  await currentPool.query(
    "ALTER TABLE refudan_sessions ADD COLUMN IF NOT EXISTS protocol_stage TEXT NOT NULL DEFAULT 'intent_alignment'",
  );
  await currentPool.query(
    "ALTER TABLE refudan_sessions ADD COLUMN IF NOT EXISTS round_index INTEGER NOT NULL DEFAULT 1",
  );
  await currentPool.query(
    "ALTER TABLE refudan_sessions ADD COLUMN IF NOT EXISTS next_action_hint TEXT NOT NULL DEFAULT ''",
  );
  await currentPool.query(
    "ALTER TABLE refudan_sessions ADD COLUMN IF NOT EXISTS mutual_checklist JSONB NOT NULL DEFAULT '[]'::jsonb",
  );
  await currentPool.query(
    "ALTER TABLE refudan_sessions ADD COLUMN IF NOT EXISTS open_questions JSONB NOT NULL DEFAULT '[]'::jsonb",
  );
  await currentPool.query(
    "ALTER TABLE refudan_profiles ADD COLUMN IF NOT EXISTS sincere_credits_daily_limit INTEGER NOT NULL DEFAULT 10",
  );
  await currentPool.query(
    "ALTER TABLE refudan_profiles ADD COLUMN IF NOT EXISTS sincere_credits_last_reset_at TIMESTAMPTZ",
  );
  await currentPool.query(
    "ALTER TABLE refudan_profiles ADD COLUMN IF NOT EXISTS mentor_credits INTEGER NOT NULL DEFAULT 0",
  );
  await currentPool.query(
    "ALTER TABLE refudan_handoff_requests ADD COLUMN IF NOT EXISTS response_note TEXT",
  );
  await currentPool.query(
    "ALTER TABLE refudan_handoff_requests ADD COLUMN IF NOT EXISTS settlement_status TEXT",
  );
  await currentPool.query(
    "ALTER TABLE refudan_handoff_requests ADD COLUMN IF NOT EXISTS settled_at TIMESTAMPTZ",
  );
  await currentPool.query(
    "ALTER TABLE refudan_profile_versions ADD COLUMN IF NOT EXISTS personality_axes JSONB NOT NULL DEFAULT '{}'::jsonb",
  );
  await currentPool.query(
    "ALTER TABLE refudan_profile_versions ADD COLUMN IF NOT EXISTS persona_archetype TEXT NOT NULL DEFAULT ''",
  );
  await currentPool.query(
    "ALTER TABLE refudan_profile_versions ADD COLUMN IF NOT EXISTS persona_tone TEXT NOT NULL DEFAULT ''",
  );
  await currentPool.query(
    "ALTER TABLE refudan_profile_versions ADD COLUMN IF NOT EXISTS suggested_openers JSONB NOT NULL DEFAULT '[]'::jsonb",
  );
  await currentPool.query(
    "ALTER TABLE refudan_profile_versions ADD COLUMN IF NOT EXISTS top_skills JSONB NOT NULL DEFAULT '[]'::jsonb",
  );
  await currentPool.query(
    "ALTER TABLE refudan_profile_versions ADD COLUMN IF NOT EXISTS path_tags JSONB NOT NULL DEFAULT '[]'::jsonb",
  );
  await currentPool.query(
    "ALTER TABLE refudan_profile_versions ADD COLUMN IF NOT EXISTS evidence_preview JSONB NOT NULL DEFAULT '[]'::jsonb",
  );
  await currentPool.query(
    "ALTER TABLE refudan_profile_versions ADD COLUMN IF NOT EXISTS timeline_titles JSONB NOT NULL DEFAULT '[]'::jsonb",
  );
  await currentPool.query(
    "ALTER TABLE refudan_profiles ADD COLUMN IF NOT EXISTS trajectory_embedding vector(8)",
  );
  await currentPool.query(
    "ALTER TABLE refudan_profiles ADD COLUMN IF NOT EXISTS published_at TIMESTAMPTZ",
  );
  await currentPool.query(
    "ALTER TABLE refudan_profiles ADD COLUMN IF NOT EXISTS unpublished_at TIMESTAMPTZ",
  );
  await currentPool.query(
    "CREATE TABLE IF NOT EXISTS refudan_audit_logs (id TEXT PRIMARY KEY, created_at TIMESTAMPTZ NOT NULL, event_type TEXT NOT NULL, actor_type TEXT NOT NULL, actor_id TEXT, subject_user_id TEXT, severity TEXT NOT NULL, summary TEXT NOT NULL, metadata JSONB)",
  );
  return {
    ok: true,
    reason: "Postgres schema and pgvector extension have been ensured.",
  };
}

export function getPostgresSchemaSql() {
  return POSTGRES_SCHEMA_SQL;
}

export async function clearPostgresData() {
  const currentPool = await getPostgresPool();
  if (!currentPool) {
    return {
      ok: false,
      reason: "DATABASE_URL is not configured.",
    };
  }

  const schemaResult = await ensurePostgresSchema();
  if (!schemaResult.ok) {
    return schemaResult;
  }

  await currentPool.query(
    "TRUNCATE refudan_audit_logs, refudan_ratings, refudan_handoff_requests, refudan_sessions, refudan_build_jobs, refudan_profile_versions, refudan_profiles, refudan_users RESTART IDENTITY CASCADE",
  );
  return {
    ok: true,
    reason: "Postgres business tables have been cleared.",
  };
}
