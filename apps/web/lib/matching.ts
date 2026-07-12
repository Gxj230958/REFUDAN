import type {
  AgentProfile,
  CompletionBreakdown,
  ExperienceEvent,
  MatchLane,
  MatchLaneNarrativeMap,
  MatchLaneScoreMap,
  MatchRecommendation,
  MatchScoreBreakdown,
  RatingRecord,
  ScenarioSpace,
} from "./domain";

function vectorizeEvent(event: ExperienceEvent): number[] {
  return [
    event.schoolTier,
    event.majorCluster,
    event.domain,
    event.organizationType,
    event.roleType,
    event.phase,
    Math.min(event.skills.length, 8),
    Math.min(event.outcomes.length, 8),
  ];
}

function averageVector(vectors: number[][]): number[] {
  if (vectors.length === 0) return Array.from({ length: 8 }, () => 0);
  const sums = Array.from({ length: vectors[0]?.length ?? 8 }, () => 0);

  for (const vector of vectors) {
    for (const [index, value] of vector.entries()) {
      sums[index] += value;
    }
  }

  return sums.map((value) => Number((value / vectors.length).toFixed(3)));
}

export function profileTrajectoryEmbedding(profile: AgentProfile): number[] {
  return averageVector(profile.experienceTimeline.map(vectorizeEvent));
}

function euclidean(a: number[], b: number[]): number {
  return Math.sqrt(
    a.reduce((sum, item, index) => {
      const diff = item - b[index];
      return sum + diff * diff;
    }, 0),
  );
}

function cosineSimilarity(a: number[], b: number[]): number {
  const dot = a.reduce((sum, item, index) => sum + item * b[index], 0);
  const left = Math.sqrt(a.reduce((sum, item) => sum + item * item, 0));
  const right = Math.sqrt(b.reduce((sum, item) => sum + item * item, 0));
  if (left === 0 || right === 0) return 0;
  return dot / (left * right);
}

function discreteFrechet(curveA: number[][], curveB: number[][]): number {
  if (curveA.length === 0 || curveB.length === 0) return 10;
  const cache = Array.from({ length: curveA.length }, () =>
    Array.from({ length: curveB.length }, () => -1),
  );

  function recurse(i: number, j: number): number {
    if (cache[i][j] > -1) return cache[i][j];
    const distance = euclidean(curveA[i], curveB[j]);

    if (i === 0 && j === 0) {
      cache[i][j] = distance;
    } else if (i > 0 && j === 0) {
      cache[i][j] = Math.max(recurse(i - 1, 0), distance);
    } else if (i === 0 && j > 0) {
      cache[i][j] = Math.max(recurse(0, j - 1), distance);
    } else {
      cache[i][j] = Math.max(
        Math.min(recurse(i - 1, j), recurse(i - 1, j - 1), recurse(i, j - 1)),
        distance,
      );
    }

    return cache[i][j];
  }

  return recurse(curveA.length - 1, curveB.length - 1);
}

function normalizeDistance(raw: number, maxValue = 10): number {
  const normalized = 1 - Math.min(raw, maxValue) / maxValue;
  return Math.round(normalized * 100);
}

function normalizeSimilarity(raw: number): number {
  return Math.round(Math.max(0, Math.min(1, raw)) * 100);
}

function splitTokens(text: string): string[] {
  return text
    .split(/[\s/,:;|()[\]{}，。！？、；：“”"'`~!@#$%^&*+=<>?-]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function expandChineseChunks(token: string): string[] {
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
}

function queryTokens(text: string): string[] {
  return [...new Set(splitTokens(text.toLowerCase()).flatMap((token) => expandChineseChunks(token)))];
}

function sharedTokenList(left: string, right: string): string[] {
  const leftTokens = queryTokens(left);
  const rightText = right.toLowerCase();
  return leftTokens.filter((token) => token && rightText.includes(token));
}

function hasBranchCue(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    text.includes("转向") ||
    text.includes("分叉") ||
    text.includes("跨界") ||
    text.includes("路径") ||
    lower.includes("cross") ||
    lower.includes("switch") ||
    lower.includes("pivot") ||
    lower.includes("transition")
  );
}

function computeVisionSimilarity(junior: AgentProfile, senior: AgentProfile): number {
  const goalText = `${junior.goal} ${junior.targetVision}`.toLowerCase();
  const seniorText = `${senior.goal} ${senior.summary} ${senior.targetVision} ${senior.experienceTimeline
    .flatMap((item) => item.outcomes)
    .join(" ")}`.toLowerCase();
  const tokens = queryTokens(goalText);
  if (tokens.length === 0) return 60;
  const hitCount = tokens.filter((token) => seniorText.includes(token)).length;
  return Math.round((hitCount / tokens.length) * 100);
}

function sharedSkillScore(junior: AgentProfile, senior: AgentProfile): number {
  const juniorSkills = new Set(junior.skillGraph.map((item) => item.label.toLowerCase()));
  const seniorSkills = senior.skillGraph.map((item) => item.label.toLowerCase());
  if (seniorSkills.length === 0) return 0;
  const hits = seniorSkills.filter((item) => juniorSkills.has(item)).length;
  return Math.round((hits / seniorSkills.length) * 100);
}

function branchNoveltyScore(junior: AgentProfile, senior: AgentProfile): number {
  const crossSignals = senior.experienceTimeline.filter((item) => hasBranchCue(item.summary)).length;
  const majorShift = junior.major.toLowerCase() === senior.major.toLowerCase() ? 0 : 1;
  return Math.min(100, crossSignals * 30 + majorShift * 35);
}

function goalReachedScore(junior: AgentProfile, senior: AgentProfile): number {
  const vision = computeVisionSimilarity(junior, senior);
  const outcomeHits = senior.experienceTimeline
    .flatMap((item) => item.outcomes)
    .filter((outcome) =>
      `${junior.goal} ${junior.targetVision}`.toLowerCase().includes(outcome.toLowerCase()),
    ).length;
  return Math.min(100, vision + outcomeHits * 12);
}

function computeLaneScores(junior: AgentProfile, senior: AgentProfile): MatchLaneScoreMap {
  const trajectoryDetails = computeTrajectoryDetails(junior, senior);
  const similar = Math.round(
    trajectoryDetails.trajectory * 0.62 +
      sharedSkillScore(junior, senior) * 0.23 +
      computeVisionSimilarity(junior, senior) * 0.15,
  );
  const branch = Math.round(
    branchNoveltyScore(junior, senior) * 0.52 +
      computeVisionSimilarity(junior, senior) * 0.2 +
      trajectoryDetails.frechet * 0.16 +
      sharedSkillScore(junior, senior) * 0.12,
  );
  const goal = Math.round(
    goalReachedScore(junior, senior) * 0.58 +
      trajectoryDetails.vision * 0.24 +
      completionToScore(senior.completion) * 0.1 +
      Math.round(senior.rating.average * 20) * 0.08,
  );

  return {
    most_similar: Math.min(100, similar),
    branch_reference: Math.min(100, branch),
    goal_reached: Math.min(100, goal),
  };
}

function computeLaneNarratives(
  junior: AgentProfile,
  senior: AgentProfile,
  laneScores: MatchLaneScoreMap,
): MatchLaneNarrativeMap {
  const branchCue = branchSignals(junior, senior)[0] ?? "This senior has adjacent branch decisions worth comparing.";
  const anchorCue =
    trajectoryAnchors(junior, senior)[0] ?? "The timelines line up closely enough to reuse sequencing advice.";
  const goalCue = senior.targetVision || senior.goal;

  return {
    most_similar: `Most similar path score ${laneScores.most_similar}. ${anchorCue}`,
    branch_reference: `Branch reference score ${laneScores.branch_reference}. ${branchCue}`,
    goal_reached: `Goal reached score ${laneScores.goal_reached}. This senior already points toward ${goalCue}.`,
  };
}

function computeKeywordSignals(query: string, senior: AgentProfile): {
  score: number;
  hits: string[];
} {
  const haystack = `${senior.displayName} ${senior.summary} ${senior.goal} ${senior.targetVision} ${senior.skillGraph
    .map((node) => node.label)
    .join(" ")} ${senior.evidence.join(" ")}`.toLowerCase();
  const tokens = queryTokens(query.toLowerCase());

  if (tokens.length === 0) {
    return {
      score: 70,
      hits: senior.skillGraph.slice(0, 3).map((item) => item.label),
    };
  }

  const hits = tokens.filter((token) => haystack.includes(token));
  return {
    score: Math.round((hits.length / tokens.length) * 100),
    hits: [...new Set(hits)].slice(0, 6),
  };
}

function matchedSkills(query: string, senior: AgentProfile): string[] {
  const tokenSet = new Set(queryTokens(query));
  const matches = senior.skillGraph
    .map((node) => node.label)
    .filter((label) => {
      const lower = label.toLowerCase();
      if (tokenSet.has(lower)) return true;
      return queryTokens(lower).some((part) => tokenSet.has(part));
    });
  return matches.slice(0, 4);
}

function sharedTopics(junior: AgentProfile, senior: AgentProfile): string[] {
  const juniorText = [
    junior.goal,
    junior.targetVision,
    junior.summary,
    junior.skillGraph.map((item) => item.label).join(" "),
  ].join(" ");
  const seniorText = [
    senior.goal,
    senior.targetVision,
    senior.summary,
    senior.skillGraph.map((item) => item.label).join(" "),
  ].join(" ");
  return [...new Set(sharedTokenList(juniorText, seniorText))].slice(0, 5);
}

function branchSignals(junior: AgentProfile, senior: AgentProfile): string[] {
  const signals = senior.experienceTimeline
    .filter((item) => hasBranchCue(item.summary))
    .map((item) => item.title);

  if (signals.length > 0) return signals.slice(0, 3);
  if (junior.major !== senior.major) return [`${junior.major} -> ${senior.major} branch difference`];
  return senior.experienceTimeline.map((item) => item.title).slice(0, 2);
}

function trajectoryAnchors(junior: AgentProfile, senior: AgentProfile): string[] {
  const juniorTokens = new Set(
    queryTokens(
      [
        junior.goal,
        junior.targetVision,
        junior.experienceTimeline.map((item) => `${item.title} ${item.summary}`).join(" "),
      ].join(" "),
    ),
  );

  const anchors = senior.experienceTimeline.flatMap((event) => {
    const tokens = queryTokens(`${event.title} ${event.summary} ${event.outcomes.join(" ")}`);
    const hit = tokens.find((token) => juniorTokens.has(token));
    return hit ? [`${event.title}: ${hit}`] : [];
  });

  return [...new Set(anchors)].slice(0, 3);
}

function visionTrace(junior: AgentProfile, senior: AgentProfile): string {
  const shared = sharedTopics(junior, senior);
  if (shared.length > 0) {
    return `Vision overlap hits ${shared.join(" / ")}, which suggests this senior's completed path contains reusable segments for the junior's next step.`;
  }
  return `The system is mainly aligning the junior's target with ${senior.targetVision || senior.goal} as a reverse path reference.`;
}

function completionToScore(completion: CompletionBreakdown): number {
  return completion.total;
}

function activityScore(senior: AgentProfile): number {
  const ageHours = Math.max(
    1,
    (Date.now() - new Date(senior.updatedAt).getTime()) / (1000 * 60 * 60),
  );
  return Math.max(45, Math.min(100, Math.round(100 - ageHours * 1.5 + senior.badges.length * 4)));
}

function profileEmbeddingSimilarity(junior: AgentProfile, senior: AgentProfile): number {
  const juniorVector = profileTrajectoryEmbedding(junior);
  const seniorVector = profileTrajectoryEmbedding(senior);
  return normalizeSimilarity((cosineSimilarity(juniorVector, seniorVector) + 1) / 2);
}

function computeTrajectoryDetails(junior: AgentProfile, senior: AgentProfile): {
  frechet: number;
  vision: number;
  trajectory: number;
} {
  const juniorCurve = junior.experienceTimeline.map(vectorizeEvent);
  const seniorCurve = senior.experienceTimeline.map(vectorizeEvent);
  const frechet = normalizeDistance(discreteFrechet(juniorCurve, seniorCurve));
  const vision = computeVisionSimilarity(junior, senior);

  return {
    frechet,
    vision,
    trajectory: Math.round(frechet * 0.7 + vision * 0.3),
  };
}

function computeRecallScore(junior: AgentProfile, senior: AgentProfile, query: string): number {
  const embedding = profileEmbeddingSimilarity(junior, senior);
  const sharedSkills = sharedSkillScore(junior, senior);
  const keyword = computeKeywordSignals(query, senior).score;
  return Math.round(embedding * 0.5 + sharedSkills * 0.2 + keyword * 0.3);
}

export function laneForProfiles(junior: AgentProfile, senior: AgentProfile): MatchLane {
  const laneScores = computeLaneScores(junior, senior);
  const mostSimilarSignal = laneScores.most_similar;
  const branchSignal = laneScores.branch_reference;
  const goalSignal = laneScores.goal_reached;

  if (mostSimilarSignal >= branchSignal && mostSimilarSignal >= goalSignal) {
    return "most_similar";
  }
  if (branchSignal >= goalSignal) {
    return "branch_reference";
  }
  return "goal_reached";
}

export function buildMatchBreakdown(
  junior: AgentProfile,
  senior: AgentProfile,
  query: string,
  context?: {
    recall?: number;
    recallSource?: "pgvector" | "memory";
    recallRank?: number;
    rerankRank?: number;
    candidatePoolSize?: number;
  },
): MatchScoreBreakdown {
  const trajectoryDetails = computeTrajectoryDetails(junior, senior);
  const keywordSignals = computeKeywordSignals(query, senior);
  const completion = completionToScore(senior.completion);
  const rating = Math.round(senior.rating.average * 20);
  const activity = activityScore(senior);
  const total = Math.round(
    trajectoryDetails.trajectory * 0.5 +
      keywordSignals.score * 0.2 +
      completion * 0.15 +
      rating * 0.1 +
      activity * 0.05,
  );
  const laneScores = computeLaneScores(junior, senior);
  const lane = laneForProfiles(junior, senior);
  const recall = context?.recall ?? computeRecallScore(junior, senior, query);
  const laneNarratives = computeLaneNarratives(junior, senior, laneScores);

  return {
    recall,
    recallSource: context?.recallSource ?? "memory",
    trajectory: trajectoryDetails.trajectory,
    trajectoryFrechet: trajectoryDetails.frechet,
    vision: trajectoryDetails.vision,
    keyword: keywordSignals.score,
    completion,
    rating,
    activity,
    total,
    lane,
    laneScores,
    laneNarratives,
    matchedSkills: matchedSkills(query, senior),
    keywordHits: keywordSignals.hits,
    sharedTopics: sharedTopics(junior, senior),
    branchSignals: branchSignals(junior, senior),
    trajectoryAnchors: trajectoryAnchors(junior, senior),
    visionTrace: visionTrace(junior, senior),
    recallRank: context?.recallRank ?? 1,
    rerankRank: context?.rerankRank ?? 1,
    candidatePoolSize: context?.candidatePoolSize ?? 1,
    reason: [
      `${senior.displayName} was recalled at rank #${context?.recallRank ?? 1}, which means both profile embedding and keyword signals were strong.`,
      `Trajectory rerank score is ${trajectoryDetails.trajectory}, combining Fréchet similarity ${trajectoryDetails.frechet} and vision similarity ${trajectoryDetails.vision}.`,
      `Keyword fit is ${keywordSignals.score}, with hits such as ${keywordSignals.hits.slice(0, 3).join(" / ") || "general path questions"}.`,
      `Agent completion is ${completion}, current rating is ${senior.rating.average.toFixed(1)} / 5, and activity score is ${activity}.`,
    ],
  };
}

export function rankSeniorMatches(input: {
  junior: AgentProfile;
  seniors: AgentProfile[];
  query: string;
}): MatchRecommendation[] {
  const recallRanked = input.seniors
    .map((senior) => ({
      senior,
      recall: computeRecallScore(input.junior, senior, input.query),
    }))
    .sort((a, b) => b.recall - a.recall);

  const candidatePoolSize = Math.max(
    1,
    Math.min(recallRanked.length, recallRanked.length <= 8 ? recallRanked.length : 8),
  );
  const recallIndex = new Map(recallRanked.map((item, index) => [item.senior.userId, index + 1]));

  const reranked = recallRanked
    .slice(0, candidatePoolSize)
    .map(({ senior, recall }) => ({
      senior,
      breakdown: buildMatchBreakdown(input.junior, senior, input.query, {
        recall,
        recallRank: recallIndex.get(senior.userId) ?? 1,
        candidatePoolSize,
      }),
    }))
    .sort((a, b) => b.breakdown.total - a.breakdown.total)
    .map((item, index) => ({
      senior: item.senior,
      breakdown: {
        ...item.breakdown,
        rerankRank: index + 1,
      },
    }));

  return reranked;
}

export function applyRatingSummary(profile: AgentProfile, ratings: RatingRecord[]): AgentProfile {
  const related = ratings.filter((item) => item.seniorId === profile.userId);
  if (related.length === 0) return profile;
  const average = related.reduce((sum, item) => sum + item.score, 0) / related.length;

  return {
    ...profile,
    rating: {
      average: Number(average.toFixed(1)),
      count: related.length,
    },
  };
}

export function scenarioLabel(scenario: ScenarioSpace): string {
  if (scenario === "career") return "Career";
  if (scenario === "research") return "Research";
  return "Collaboration";
}

export function laneLabel(lane: MatchLane) {
  if (lane === "most_similar") return "Most similar path";
  if (lane === "branch_reference") return "Branch reference";
  return "Goal reached";
}
