import type {
  PublishReadiness,
  PublishReadinessIssueCode,
  SourceCollectionDiagnostic,
  SourcePlatform,
} from "./domain";

const MOJIBAKE_TOKENS = [
  "褰",
  "鍙",
  "鏆",
  "娌",
  "鐪",
  "璇",
  "锛",
  "銆",
  "妗",
  "绯",
  "缁",
  "闅",
  "寮",
  "鑳",
  "澶",
  "灏",
  "閲",
  "鍐",
  "鎶",
  "鎺",
  "璺",
  "鍖",
  "鍜",
  "鍒",
];

const RECOVERY_TITLE_FALLBACKS: Record<string, string> = {
  xhs_login_required: "Xiaohongshu login needs to be restored",
  legacy_pipeline_missing: "The legacy Xiaohongshu pipeline could not be found",
  github_profile_unavailable: "The GitHub profile could not be parsed right now",
  python_collector_unavailable: "The local GitHub collector is unavailable",
  synthetic_fallback: "The current result relies on a synthetic fallback",
  source_temporarily_unavailable: "The source is temporarily unavailable",
  unknown: "Recovery guidance is available",
};

const READINESS_COPY: Record<
  PublishReadinessIssueCode,
  { title: string; detail: string; recommendation: string }
> = {
  missing_authorized_source: {
    title: "No authorized source connected yet",
    detail:
      "This agent does not have an authorized GitHub or Xiaohongshu URL yet, so REFUDAN cannot build a reliable path narrative or evidence base.",
    recommendation: "Save at least one real source in Source Vault, then run a build job again.",
  },
  source_not_collected: {
    title: "Sources are configured but not collected yet",
    detail:
      "The authorized sources are still pending or failed, so the agent lacks enough grounded material for matching and A2A.",
    recommendation: "Retry the build and make sure at least one source is successfully collected.",
  },
  source_partial_failure: {
    title: "One or more sources failed during collection",
    detail:
      "Some authorized sources failed during collection. The agent can still work, but ranking explanations and evidence density may be weaker.",
    recommendation:
      "Repair the failed source and rebuild, especially if GitHub or Xiaohongshu is the missing side of the profile.",
  },
  synthetic_fallback: {
    title: "Latest build relied on a synthetic fallback",
    detail:
      "The most recent build did not recover enough structured signals, so the current persona is closer to a fallback draft than a source-grounded distillation.",
    recommendation:
      "Repair the collector pipeline and rebuild before broad Plaza exposure or heavy A2A outreach.",
  },
  thin_timeline: {
    title: "Experience timeline is still too thin",
    detail:
      "The timeline has too few meaningful events, so the platform cannot reliably compare stage changes, branch choices, or path timing.",
    recommendation:
      "Rebuild after adding stronger source signals so the agent can extract a current stage plus at least one turning point.",
  },
  thin_skill_graph: {
    title: "Skill graph and path tags are still incomplete",
    detail:
      "The current skill and path nodes are too sparse to fully support keyword search, similar-path recall, and explainable ranking.",
    recommendation:
      "Add more public project, README, note, or Xiaohongshu content so skill and topic extraction has more to work with.",
  },
  thin_evidence: {
    title: "Evidence citations are too sparse",
    detail:
      "With too few evidence snippets, A2A cannot cite the user's path in a grounded, human-like way.",
    recommendation: "Build until the agent has at least 3 reusable, desensitized evidence snippets.",
  },
  shadow_training_weak: {
    title: "Shadow Training is still under-tuned",
    detail:
      "The persona axes, banned topics, or opening style are still thin, so the agent is more likely to sound generic or blur boundaries.",
    recommendation: "Add at least 2 banned topics and 2 suggested openers, then refine the persona axes again.",
  },
  privacy_not_ready: {
    title: "Privacy tier is still set to public",
    detail:
      "The profile is still in a display-only posture and is not ready for deeper handshake and human handoff flows.",
    recommendation: "Switch the release tier to handshake in Shadow Training before broad outreach.",
  },
  stale_or_missing_build: {
    title: "No completed build is available yet",
    detail:
      "The current agent still looks like an initialized seed and is missing a recent collector-backed build result.",
    recommendation: "Complete at least one full build before entering Plaza or starting A2A.",
  },
};

function unique(items: string[]) {
  return [...new Set(items.filter(Boolean))];
}

export function hasLikelyMojibake(value: string | undefined) {
  const text = value?.trim() ?? "";
  if (!text) return false;
  if (text.includes("�")) return true;

  let hits = 0;
  for (const token of MOJIBAKE_TOKENS) {
    if (text.includes(token)) hits += 1;
    if (hits >= 3) return true;
  }

  return false;
}

export function sanitizeUserFacingMessage(message: string | undefined, fallback: string) {
  const trimmed = message?.trim() ?? "";
  if (!trimmed || hasLikelyMojibake(trimmed)) return fallback;
  return trimmed;
}

export function sanitizeRecoveryTitle(
  failureCode: string | undefined,
  message: string | undefined,
  fallback = "Recovery guidance is available",
) {
  return sanitizeUserFacingMessage(
    message,
    (failureCode && RECOVERY_TITLE_FALLBACKS[failureCode]) || fallback,
  );
}

export function sanitizeRecoverySteps(
  failureCode: string | undefined,
  steps: string[] | undefined,
) {
  const cleaned = (steps ?? [])
    .map((item) => sanitizeUserFacingMessage(item, ""))
    .filter(Boolean);

  if (cleaned.length > 0) return cleaned;

  if (failureCode === "xhs_login_required") {
    return [
      "Re-open the legacy Chrome + CDP session and complete the Xiaohongshu login again.",
      "Return to Agent Studio and retry only the failed source.",
    ];
  }

  if (failureCode === "legacy_pipeline_missing") {
    return [
      "Check whether the old REFUDAN profile-extraction pipeline directory still exists.",
      "Confirm that REFUDAN_LEGACY_XHS_PIPELINE_DIR points to the correct location.",
    ];
  }

  if (failureCode === "python_collector_unavailable") {
    return [
      "Check whether the Python collector script exists and can run in the current environment.",
      "Confirm that the local profile-collector service is available.",
    ];
  }

  if (failureCode === "github_profile_unavailable") {
    return [
      "Check whether the GitHub URL points to a public profile page.",
      "Retry later, or save the source first and then retry only the failed source.",
    ];
  }

  if (failureCode === "synthetic_fallback") {
    return [
      "Add more public source material or repair the failed source before rebuilding.",
      "Make sure at least one real source is successfully collected before publishing to Plaza.",
    ];
  }

  return [];
}

function platformLabel(platform: SourcePlatform) {
  return platform === "github" ? "GitHub" : "Xiaohongshu";
}

function fallbackDiagnosticMessage(input: SourceCollectionDiagnostic) {
  if (input.status === "collected") {
    return `${platformLabel(input.platform)} source was collected successfully.`;
  }

  if (input.failureCode === "xhs_login_required") {
    return "Xiaohongshu needs the legacy logged-in CDP session before this source can be collected.";
  }

  if (input.failureCode === "legacy_pipeline_missing") {
    return "The legacy Xiaohongshu collector pipeline could not be found in the current environment.";
  }

  if (input.failureCode === "github_profile_unavailable") {
    return "The submitted GitHub public profile could not be parsed right now.";
  }

  if (input.failureCode === "python_collector_unavailable") {
    return "The local GitHub collector is unavailable in the current environment.";
  }

  if (input.failureCode === "synthetic_fallback") {
    return "This build relied on a synthetic fallback because the collector did not return enough structured source signals.";
  }

  if (input.failureCode === "source_temporarily_unavailable") {
    return `${platformLabel(input.platform)} is temporarily unavailable. Retry later or rebuild from Source Vault.`;
  }

  return `${platformLabel(input.platform)} could not be collected right now.`;
}

export function sanitizeSourceDiagnostic(
  diagnostic: SourceCollectionDiagnostic,
): SourceCollectionDiagnostic {
  if (diagnostic.status === "collected") {
    return {
      ...diagnostic,
      message: sanitizeUserFacingMessage(diagnostic.message, fallbackDiagnosticMessage(diagnostic)),
      recoveryTitle: undefined,
      recoverySteps: [],
    };
  }

  return {
    ...diagnostic,
    message: sanitizeUserFacingMessage(diagnostic.message, fallbackDiagnosticMessage(diagnostic)),
    recoveryTitle: sanitizeRecoveryTitle(diagnostic.failureCode, diagnostic.recoveryTitle),
    recoverySteps: sanitizeRecoverySteps(diagnostic.failureCode, diagnostic.recoverySteps),
  };
}

function readinessSummary(level: PublishReadiness["level"]) {
  if (level === "ready") {
    return "当前agent状态良好，可以进行A2A环节";
  }
  if (level === "caution") {
    return "This agent can enter Plaza, but it still needs stronger evidence or tuning before large-scale outreach.";
  }
  return "This agent is not ready for Plaza or batch A2A yet. Finish a stronger build and Shadow Training pass first.";
}

export function sanitizePublishReadiness(readiness: PublishReadiness): PublishReadiness {
  const issues = readiness.issues.map((issue) => ({
    ...issue,
    ...READINESS_COPY[issue.code],
  }));

  const strengths = unique([
    ...readiness.strengths
      .map((item) => sanitizeUserFacingMessage(item, ""))
      .filter(Boolean),
    ...(readiness.checklist.collectedSources ? ["At least one authorized source has already been collected."] : []),
    ...(readiness.checklist.timeline ? ["The experience timeline is already usable for path matching."] : []),
    ...(readiness.checklist.evidence ? ["The agent already has reusable evidence snippets."] : []),
    ...(readiness.checklist.shadowTraining ? ["Shadow Training already includes enough opener and boundary signals."] : []),
    ...(readiness.checklist.privacy ? ["Privacy is already above the public tier."] : []),
  ]).slice(0, 6);

  const recommendations = unique(issues.map((issue) => issue.recommendation));

  return {
    ...readiness,
    summary: readinessSummary(readiness.level),
    strengths,
    recommendations,
    issues,
  };
}
