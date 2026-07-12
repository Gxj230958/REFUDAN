import type {
  A2AProtocolEvent,
  A2AProtocolStage,
  A2ASession,
  A2ATurn,
  AgentProfile,
  HandoffRequest,
  MatchScoreBreakdown,
  ScenarioSpace,
} from "./domain";
import { laneLabel, scenarioLabel } from "./matching";
import { chatCompletion, deepseekConfigured, type ChatMessage } from "./llm-client";

function clip(text: string, max = 90) {
  return text.length <= max ? text : `${text.slice(0, max)}...`;
}

function scoreText(value: string, thresholds: [number, number]) {
  const length = value.trim().length;
  if (length >= thresholds[1]) return 92;
  if (length >= thresholds[0]) return 76;
  if (length > 0) return 58;
  return 35;
}

function politenessScore(note: string) {
  const lower = note.toLowerCase();
  const hasCourtesy =
    lower.includes("please") ||
    lower.includes("thank") ||
    lower.includes("appreciate") ||
    lower.includes("hope") ||
    note.includes("请") ||
    note.includes("谢谢") ||
    note.includes("感谢") ||
    note.includes("麻烦");
  return hasCourtesy ? 88 : 64;
}

function recommendationFromScores(input: {
  qualificationDepth: number;
  reciprocityScore: number;
  politenessScore: number;
}) {
  const average = Math.round(
    (input.qualificationDepth + input.reciprocityScore + input.politenessScore) / 3,
  );
  if (average >= 82) return "approve" as const;
  if (average >= 62) return "review" as const;
  return "reject" as const;
}

function buildNegotiationSummary(input: {
  sincerityNote: string;
  qualificationAnswer: string;
  exchangeOffer: string;
}) {
  const qualificationDepth = scoreText(input.qualificationAnswer, [24, 52]);
  const reciprocityScore = scoreText(input.exchangeOffer, [18, 40]);
  const notePoliteness = politenessScore(input.sincerityNote);

  return {
    qualificationDepth,
    reciprocityScore,
    politenessScore: notePoliteness,
    recommendation: recommendationFromScores({
      qualificationDepth,
      reciprocityScore,
      politenessScore: notePoliteness,
    }),
  };
}

function nextProtocolStage(stage: A2AProtocolStage): A2AProtocolStage {
  switch (stage) {
    case "intent_alignment":
      return "qualification_probe";
    case "qualification_probe":
      return "value_exchange";
    case "value_exchange":
      return "path_advice";
    case "path_advice":
      return "handoff_review";
    case "handoff_review":
      return "closed";
    default:
      return "closed";
  }
}

function stageLabel(stage: A2AProtocolStage) {
  switch (stage) {
    case "intent_alignment":
      return "Intent alignment";
    case "qualification_probe":
      return "Qualification probe";
    case "value_exchange":
      return "Value exchange";
    case "path_advice":
      return "Path advice";
    case "handoff_review":
      return "Handoff review";
    default:
      return "Closed";
  }
}

function isProtocolStage(value: string): value is A2AProtocolStage {
  return (
    value === "intent_alignment" ||
    value === "qualification_probe" ||
    value === "value_exchange" ||
    value === "path_advice" ||
    value === "handoff_review" ||
    value === "closed"
  );
}

function protocolTypeLabel(type: A2AProtocolEvent["type"]) {
  switch (type) {
    case "proof_of_work":
      return "Proof of work";
    case "match":
      return "Match snapshot";
    case "qualification":
      return "Qualification";
    case "value_exchange":
      return "Value exchange";
    case "path_advice":
      return "Path advice";
    case "handoff":
      return "Handoff";
    case "privacy":
      return "Privacy";
    case "briefing":
      return "Briefing";
    default:
      return "Session";
  }
}

function matchReasonText(input: {
  matchBreakdown?: MatchScoreBreakdown;
  scenario: ScenarioSpace;
  senior: AgentProfile;
}) {
  return (
    input.matchBreakdown?.sharedTopics.slice(0, 3).join(" / ") ||
    input.matchBreakdown?.matchedSkills.slice(0, 3).join(" / ") ||
    input.senior.skillGraph.slice(0, 3).map((node) => node.label).join(" / ") ||
    scenarioLabel(input.scenario)
  );
}

function qualificationQuestion(input: {
  senior: AgentProfile;
  matchSnapshot?: A2ASession["matchSnapshot"];
}) {
  const pathTags =
    input.senior.skillGraph.slice(0, 3).map((node) => node.label).join(" / ") ||
    input.matchSnapshot?.matchedSkills.slice(0, 3).join(" / ") ||
    "path planning";

  return `Before we go further, which capability can the junior prove today inside ${pathTags}, and which missing block would change the outcome fastest?`;
}

function valueExchangeQuestion(input: { exchangeOffer: string }) {
  return `Before deeper advice opens up, I need to know whether the conversation is balanced. The junior says they can offer ${clip(input.exchangeOffer, 66)}. What concrete follow-up asset or insight would actually make another turn worthwhile?`;
}

function protocolEvent(input: {
  sessionId: string;
  index: number;
  actor: A2AProtocolEvent["actor"];
  stage: A2AProtocolStage;
  type: A2AProtocolEvent["type"];
  title: string;
  detail: string;
  createdAt: string;
}): A2AProtocolEvent {
  return {
    id: `${input.sessionId}-event-${input.index}`,
    actor: input.actor,
    stage: input.stage,
    type: input.type,
    title: input.title,
    detail: input.detail,
    createdAt: input.createdAt,
  };
}

function buildProtocolEvents(input: {
  sessionId: string;
  createdAt: string;
  startIndex: number;
  entries: Array<{
    actor: A2AProtocolEvent["actor"];
    stage: A2AProtocolStage;
    type: A2AProtocolEvent["type"];
    title: string;
    detail: string;
  }>;
}) {
  return input.entries.map((entry, offset) =>
    protocolEvent({
      sessionId: input.sessionId,
      index: input.startIndex + offset,
      actor: entry.actor,
      stage: entry.stage,
      type: entry.type,
      title: entry.title,
      detail: entry.detail,
      createdAt: input.createdAt,
    }),
  );
}

function extractLegacyDetail(event: string) {
  const separator = event.indexOf(":");
  if (separator < 0) return event.trim();
  return event.slice(separator + 1).trim();
}

function parseLegacyProtocolEvent(input: {
  sessionId: string;
  index: number;
  event: string;
  fallbackStage: A2AProtocolStage;
  fallbackCreatedAt: string;
}): A2AProtocolEvent {
  const detail = extractLegacyDetail(input.event);

  if (input.event.startsWith("proof_of_work.accepted:")) {
    return protocolEvent({
      sessionId: input.sessionId,
      index: input.index,
      actor: "system",
      stage: "intent_alignment",
      type: "proof_of_work",
      title: "Sincerity credit accepted",
      detail,
      createdAt: input.fallbackCreatedAt,
    });
  }

  if (input.event.startsWith("proof_of_work.quality:")) {
    return protocolEvent({
      sessionId: input.sessionId,
      index: input.index,
      actor: "system",
      stage: "intent_alignment",
      type: "proof_of_work",
      title: "Initial quality scored",
      detail,
      createdAt: input.fallbackCreatedAt,
    });
  }

  if (input.event.startsWith("match.snapshot:")) {
    return protocolEvent({
      sessionId: input.sessionId,
      index: input.index,
      actor: "system",
      stage: "intent_alignment",
      type: "match",
      title: "Match snapshot captured",
      detail,
      createdAt: input.fallbackCreatedAt,
    });
  }

  if (input.event.startsWith("privacy.guardrail:")) {
    return protocolEvent({
      sessionId: input.sessionId,
      index: input.index,
      actor: "protocol",
      stage: "intent_alignment",
      type: "privacy",
      title: "Handshake-safe privacy boundary active",
      detail:
        detail || "Only public and handshake-safe evidence has been exposed during the A2A flow.",
      createdAt: input.fallbackCreatedAt,
    });
  }

  if (input.event.startsWith("briefing.pending:")) {
    return protocolEvent({
      sessionId: input.sessionId,
      index: input.index,
      actor: "protocol",
      stage: input.fallbackStage,
      type: "briefing",
      title: "Briefing refresh pending",
      detail: detail || "The bilateral briefing will be refreshed after more protocol rounds complete.",
      createdAt: input.fallbackCreatedAt,
    });
  }

  if (input.event.startsWith("handoff.review:")) {
    return protocolEvent({
      sessionId: input.sessionId,
      index: input.index,
      actor: "protocol",
      stage: "handoff_review",
      type: "handoff",
      title: "Protocol recommendation generated",
      detail,
      createdAt: input.fallbackCreatedAt,
    });
  }

  if (input.event.startsWith("handoff.approved:")) {
    const emailMatch = input.event.match(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i);
    return protocolEvent({
      sessionId: input.sessionId,
      index: input.index,
      actor: "senior_agent",
      stage: "handoff_review",
      type: "handoff",
      title: "Senior approved the human introduction",
      detail: emailMatch
        ? `The senior approved the handoff and unlocked contact information. Primary revealed contact: ${emailMatch[0]}.`
        : "The senior approved the handoff and unlocked the private contact channel for this session.",
      createdAt: input.fallbackCreatedAt,
    });
  }

  if (input.event.startsWith("handoff.rejected:")) {
    return protocolEvent({
      sessionId: input.sessionId,
      index: input.index,
      actor: "senior_agent",
      stage: "handoff_review",
      type: "handoff",
      title: "Senior declined the human introduction",
      detail:
        "The senior declined the handoff and kept the conversation at the agent layer for now.",
      createdAt: input.fallbackCreatedAt,
    });
  }

  if (input.event.startsWith("rating.settled:")) {
    const numbers = [...input.event.matchAll(/\d+/g)].map((match) => match[0]);
    const rating = numbers[0];
    const credits = numbers[numbers.length - 1];
    return protocolEvent({
      sessionId: input.sessionId,
      index: input.index,
      actor: "system",
      stage: "closed",
      type: "session",
      title: "Mentor-credit settlement written back",
      detail:
        rating && credits
          ? `The junior submitted a ${rating}-point rating and the senior received ${credits} mentor credits.`
          : "The junior submitted final feedback and the mentor-credit settlement was completed.",
      createdAt: input.fallbackCreatedAt,
    });
  }

  if (input.event.startsWith("session.closed:")) {
    return protocolEvent({
      sessionId: input.sessionId,
      index: input.index,
      actor: "system",
      stage: "closed",
      type: "session",
      title: "Session closed",
      detail: detail || "The agent-layer conversation has finished.",
      createdAt: input.fallbackCreatedAt,
    });
  }

  if (input.event.startsWith("stage.")) {
    const stageKey = input.event.slice("stage.".length, input.event.indexOf(":"));
    const stage = isProtocolStage(stageKey) ? stageKey : input.fallbackStage;
    return protocolEvent({
      sessionId: input.sessionId,
      index: input.index,
      actor: "protocol",
      stage,
      type: "session",
      title: `Stage checkpoint: ${stageLabel(stage)}`,
      detail,
      createdAt: input.fallbackCreatedAt,
    });
  }

  return protocolEvent({
    sessionId: input.sessionId,
    index: input.index,
    actor: "system",
    stage: input.fallbackStage,
    type: "session",
    title: "Legacy protocol log",
    detail: input.event,
    createdAt: input.fallbackCreatedAt,
  });
}

function openQuestionsForStage(input: {
  stage: A2AProtocolStage;
  junior: AgentProfile;
  senior: AgentProfile;
  scenario: ScenarioSpace;
  query: string;
  matchBreakdown?: MatchScoreBreakdown;
  qualificationAnswer: string;
  exchangeOffer: string;
}) {
  const pathAnchor = matchReasonText({
    matchBreakdown: input.matchBreakdown,
    scenario: input.scenario,
    senior: input.senior,
  });

  switch (input.stage) {
    case "intent_alignment":
      return [
        `What is the single hardest decision inside this request: ${clip(input.query, 56)}?`,
        `Why is ${input.senior.displayName} a strong path reference for ${pathAnchor}?`,
      ];
    case "qualification_probe":
      return [
        `Which capability can the junior already prove today: ${clip(input.qualificationAnswer, 58)}?`,
        "What concrete bottleneck must be clarified before deeper advice is worth unlocking?",
      ];
    case "value_exchange":
      return [
        `Is the exchange concrete enough to justify another turn: ${clip(input.exchangeOffer, 58)}?`,
        "What can the junior prepare, share, or reciprocate so the senior is not carrying the whole conversation?",
      ];
    case "path_advice":
      return [
        `If the senior could only give 2-3 next steps, which part of ${pathAnchor} should anchor them?`,
        "Which advice belongs at the agent layer, and which part should wait for a real human handoff?",
      ];
    case "handoff_review":
      return [
        "Do qualification depth, reciprocity, and politeness now justify a real introduction?",
        "If approved, which two questions should the human conversation start with?",
      ];
    default:
      return ["The session is already closed."];
  }
}

function checklistForStage(
  stage: A2AProtocolStage,
  negotiationSummary: A2ASession["negotiationSummary"],
) {
  switch (stage) {
    case "intent_alignment":
      return [
        "Clarify the core decision inside the request.",
        "Explain why this senior was matched.",
        "Stay within public or handshake-safe privacy boundaries.",
      ];
    case "qualification_probe":
      return [
        `Qualification depth has reached ${negotiationSummary.qualificationDepth}.`,
        "Allow one reverse question from the senior agent before any deeper unlock.",
        "Confirm the junior is not doing low-quality mass outreach.",
      ];
    case "value_exchange":
      return [
        `Reciprocity score has reached ${negotiationSummary.reciprocityScore}.`,
        "Confirm the exchange is actionable rather than generic networking.",
        "Make sure both sides still gain value from another turn.",
      ];
    case "path_advice":
      return [
        "Produce the next-step sequence clearly.",
        "Surface at least one concrete risk or pitfall.",
        "Mark which information should stay locked until a human handoff.",
      ];
    case "handoff_review":
      return [
        `Politeness score is ${negotiationSummary.politenessScore}.`,
        `System recommendation is ${negotiationSummary.recommendation}.`,
        "Generate the bilateral ice-breaking briefing.",
      ];
    default:
      return ["The session is closed and can move to rating or handoff settlement."];
  }
}

function nextActionHint(
  stage: A2AProtocolStage,
  negotiationSummary: A2ASession["negotiationSummary"],
) {
  switch (stage) {
    case "intent_alignment":
      return "Pause before deeper advice. The next move is the senior's one-round qualification clarification question.";
    case "qualification_probe":
      return "Use the senior's reverse question to verify depth, then decide whether the exchange is balanced enough to continue.";
    case "value_exchange":
      return "Confirm there is a real reciprocity loop before the senior opens more path-specific advice.";
    case "path_advice":
      return "Translate the filtered conversation into concrete next steps and make the guidance sound like a real senior.";
    case "handoff_review":
      return negotiationSummary.recommendation === "reject"
        ? "The current recommendation is to stop at the agent layer unless the junior supplies a stronger context."
        : "The protocol is ready for a human handoff decision and a bilateral ice-breaking brief.";
    default:
      return "The session is closed. Review the briefing, rating, or handoff outcome.";
  }
}

function briefingForStage(input: {
  stage: A2AProtocolStage;
  junior: AgentProfile;
  senior: AgentProfile;
  query: string;
  negotiationSummary: A2ASession["negotiationSummary"];
  matchSnapshot?: A2ASession["matchSnapshot"];
  qualificationAnswer: string;
  exchangeOffer: string;
}) {
  const matchReason =
    input.matchSnapshot?.sharedTopics.slice(0, 2).join(" / ") ||
    input.matchSnapshot?.matchedSkills.slice(0, 2).join(" / ") ||
    "path similarity";

  if (input.stage === "handoff_review" || input.stage === "closed") {
    return {
      junior: `The A2A filter loop is complete. ${input.senior.displayName} was matched because of ${matchReason}. If this continues to a real conversation, start with next-step sequencing, missing evidence, and the highest-risk branch decision still unresolved.`,
      senior: `${input.junior.displayName} has shown politeness ${input.negotiationSummary.politenessScore}, qualification depth ${input.negotiationSummary.qualificationDepth}, and reciprocity ${input.negotiationSummary.reciprocityScore}. Their qualification answer is "${clip(input.qualificationAnswer, 60)}" and their exchange offer is "${clip(input.exchangeOffer, 60)}".`,
    };
  }

  if (input.stage === "qualification_probe") {
    return {
      junior: `The session is now in the qualification clarification round. ${input.senior.displayName} is testing whether your request is specific enough to deserve deeper time.`,
      senior: `The session is now in the qualification clarification round. Ask one sharp reverse question, verify depth, then decide whether this should progress beyond polite surface outreach.`,
    };
  }

  if (input.stage === "value_exchange") {
    return {
      junior: `The senior side now understands the bottleneck more clearly. The next filter is whether your exchange offer is concrete enough to earn deeper advice.`,
      senior: `The junior side has passed the first depth check. The next filter is reciprocity: is the stated exchange offer specific enough to justify another turn?`,
    };
  }

  if (input.stage === "path_advice") {
    return {
      junior: `The protocol has cleared intent and reciprocity. This is the moment for practical sequencing, tradeoff framing, and the short list of next actions worth doing now.`,
      senior: `The protocol has cleared intent and reciprocity. Give advice like a real senior would: concrete sequence, likely pitfall, and what should wait for a human handoff.`,
    };
  }

  return {
    junior: `The protocol is paused at ${stageLabel(input.stage)}. ${input.senior.displayName} was matched because of ${matchReason}, but the flow still needs another filtering step before a human introduction is justified.`,
    senior: `The protocol is paused at ${stageLabel(input.stage)}. ${input.junior.displayName} has shown direction, but the session still needs filtering on depth and reciprocity before your time should open up further.`,
  };
}

function statusForStage(
  stage: A2AProtocolStage,
  negotiationSummary: A2ASession["negotiationSummary"],
): A2ASession["status"] {
  if (stage === "handoff_review") {
    return negotiationSummary.recommendation === "reject" ? "completed" : "ready_for_handoff";
  }
  if (stage === "closed") return "completed";
  return "running";
}

function seedTurns(input: {
  sessionId: string;
  createdAt: string;
  junior: AgentProfile;
  senior: AgentProfile;
  scenario: ScenarioSpace;
  query: string;
  sincerityNote: string;
  matchSnapshot?: A2ASession["matchSnapshot"];
}) {
  // The real multi-turn agent-to-agent dialogue is generated lazily (LLM-driven)
  // the first time a participant opens the session. The seed only drops a single
  // Chinese protocol lead-in so the thread is not empty before generation.
  return [
    {
      id: `${input.sessionId}-turn-1`,
      actor: "protocol",
      content: `已在握手层为「${input.junior.displayName}」与「${input.senior.displayName}」建立连接，双方 Agent 即将围绕「${clip(input.query, 40)}」展开破冰对话。`,
      citations: [],
      objective: "开启双方 Agent 的破冰对话。",
      createdAt: input.createdAt,
    },
  ] satisfies A2ATurn[];
}

function seedProtocolEvents(input: {
  sessionId: string;
  createdAt: string;
  junior: AgentProfile;
  senior: AgentProfile;
  scenario: ScenarioSpace;
  qualityScore: number;
  negotiationSummary: A2ASession["negotiationSummary"];
  matchSnapshot?: A2ASession["matchSnapshot"];
}) {
  return buildProtocolEvents({
    sessionId: input.sessionId,
    createdAt: input.createdAt,
    startIndex: 1,
    entries: [
      {
        actor: "system",
        stage: "intent_alignment",
        type: "proof_of_work",
        title: "Sincerity credit accepted",
        detail: `${input.junior.displayName} spent 1 sincerity credit in ${scenarioLabel(input.scenario)} and opened a filtered A2A thread.`,
      },
      {
        actor: "system",
        stage: "intent_alignment",
        type: "proof_of_work",
        title: "Initial quality scored",
        detail: `Current proof-of-work score is ${input.qualityScore}/100 with qualification depth ${input.negotiationSummary.qualificationDepth}, reciprocity ${input.negotiationSummary.reciprocityScore}, and politeness ${input.negotiationSummary.politenessScore}.`,
      },
      {
        actor: "system",
        stage: "intent_alignment",
        type: "match",
        title: "Senior entered the filtered shortlist",
        detail: input.matchSnapshot
          ? `${input.senior.displayName} entered via ${laneLabel(input.matchSnapshot.lane)} with total ${input.matchSnapshot.total}, trajectory ${input.matchSnapshot.trajectory}, and keyword ${input.matchSnapshot.keyword}.`
          : `${input.senior.displayName} entered via scenario and path screening.`,
      },
      {
        actor: "protocol",
        stage: "intent_alignment",
        type: "qualification",
        title: "Qualification clarification reserved",
        detail: "The next visible move is a single reverse question from the senior agent to test whether the junior is asking a focused question or doing broad outreach.",
      },
      {
        actor: "protocol",
        stage: "intent_alignment",
        type: "privacy",
        title: "Handshake-safe privacy boundary active",
        detail: "Only public and handshake-safe evidence has been exposed. Real identity and contact details remain locked.",
      },
      {
        actor: "protocol",
        stage: "intent_alignment",
        type: "briefing",
        title: "Ice-breaking brief will be refreshed after filtering",
        detail: "The bilateral briefing will update as qualification, reciprocity, and advice stages complete.",
      },
    ],
  });
}

function stageProtocolEvents(input: {
  session: A2ASession;
  advancedStage: A2AProtocolStage;
  createdAt: string;
  junior: AgentProfile;
  senior: AgentProfile;
}) {
  const nextIndex = input.session.protocolEvents.length + 1;
  const { negotiationSummary } = input.session;

  if (input.advancedStage === "qualification_probe") {
    return buildProtocolEvents({
      sessionId: input.session.id,
      createdAt: input.createdAt,
      startIndex: nextIndex,
      entries: [
        {
          actor: "system",
          stage: "qualification_probe",
          type: "session",
          title: "Moved into qualification clarification",
          detail: `The conversation has entered ${stageLabel("qualification_probe")} and opened the senior's one-round reverse question.`,
        },
        {
          actor: "senior_agent",
          stage: "qualification_probe",
          type: "qualification",
          title: "Senior asked for proof of readiness",
          detail: qualificationQuestion({
            senior: input.senior,
            matchSnapshot: input.session.matchSnapshot,
          }),
        },
        {
          actor: "junior_agent",
          stage: "qualification_probe",
          type: "qualification",
          title: "Junior answered the reverse question",
          detail: clip(input.session.proofOfWork.qualificationAnswer, 140),
        },
        {
          actor: "protocol",
          stage: "qualification_probe",
          type: "qualification",
          title: "Depth check logged",
          detail: `Qualification depth is now visible as ${negotiationSummary.qualificationDepth}/100 and the request is treated as focused enough to continue filtering.`,
        },
      ],
    });
  }

  if (input.advancedStage === "value_exchange") {
    return buildProtocolEvents({
      sessionId: input.session.id,
      createdAt: input.createdAt,
      startIndex: nextIndex,
      entries: [
        {
          actor: "system",
          stage: "value_exchange",
          type: "session",
          title: "Moved into value exchange",
          detail: `The conversation has entered ${stageLabel("value_exchange")} and is checking whether the exchange is balanced enough to continue.`,
        },
        {
          actor: "senior_agent",
          stage: "value_exchange",
          type: "value_exchange",
          title: "Senior checked reciprocity",
          detail: valueExchangeQuestion({
            exchangeOffer: input.session.proofOfWork.exchangeOffer,
          }),
        },
        {
          actor: "junior_agent",
          stage: "value_exchange",
          type: "value_exchange",
          title: "Junior stated the reciprocal offer",
          detail: clip(input.session.proofOfWork.exchangeOffer, 140),
        },
        {
          actor: "protocol",
          stage: "value_exchange",
          type: "value_exchange",
          title: "Reciprocity score recorded",
          detail: `Reciprocity is now visible as ${negotiationSummary.reciprocityScore}/100, and the session can move toward concrete advice if needed.`,
        },
      ],
    });
  }

  if (input.advancedStage === "path_advice") {
    return buildProtocolEvents({
      sessionId: input.session.id,
      createdAt: input.createdAt,
      startIndex: nextIndex,
      entries: [
        {
          actor: "system",
          stage: "path_advice",
          type: "session",
          title: "Moved into path advice",
          detail: `The conversation has entered ${stageLabel("path_advice")} and can now package concrete next steps.`,
        },
        {
          actor: "senior_agent",
          stage: "path_advice",
          type: "path_advice",
          title: "Senior distilled a next-step sequence",
          detail: "The senior side has converted the matched path into a short list of specific actions, risks, and sequencing guidance.",
        },
        {
          actor: "protocol",
          stage: "path_advice",
          type: "path_advice",
          title: "Advice marked as handoff-safe",
          detail: "The advice stays inside the agent layer and avoids unlocking identity or contact details ahead of approval.",
        },
      ],
    });
  }

  if (input.advancedStage === "handoff_review") {
    return buildProtocolEvents({
      sessionId: input.session.id,
      createdAt: input.createdAt,
      startIndex: nextIndex,
      entries: [
        {
          actor: "system",
          stage: "handoff_review",
          type: "session",
          title: "Moved into handoff review",
          detail: `The conversation has entered ${stageLabel("handoff_review")} and can now decide whether a real introduction is justified.`,
        },
        {
          actor: "protocol",
          stage: "handoff_review",
          type: "handoff",
          title: "Protocol recommendation generated",
          detail: `Recommendation is ${negotiationSummary.recommendation} with quality ${input.session.proofOfWork.qualityScore}, qualification depth ${negotiationSummary.qualificationDepth}, reciprocity ${negotiationSummary.reciprocityScore}, and politeness ${negotiationSummary.politenessScore}.`,
        },
        {
          actor: "senior_agent",
          stage: "handoff_review",
          type: "briefing",
          title: "Senior prepared the opening frame",
          detail: "If contact opens, the first human conversation should start from next-step ordering and what the junior has already tried.",
        },
      ],
    });
  }

  if (input.advancedStage === "closed") {
    return buildProtocolEvents({
      sessionId: input.session.id,
      createdAt: input.createdAt,
      startIndex: nextIndex,
      entries: [
        {
          actor: "system",
          stage: "closed",
          type: "session",
          title: "Session closed",
          detail: "The agent-layer conversation is finished. Review the briefing, handoff outcome, or rating settlement.",
        },
      ],
    });
  }

  return [];
}

export function normalizeProtocolEvents(
  sessionId: string,
  protocolEvents: A2ASession["protocolEvents"] | string[] | undefined,
  fallbackStage: A2AProtocolStage,
  fallbackCreatedAt: string,
): A2AProtocolEvent[] {
  const events = Array.isArray(protocolEvents) ? protocolEvents : [];
  if (events.length === 0) return [];

  return events.map((event, index) => {
    if (typeof event === "string") {
      return parseLegacyProtocolEvent({
        sessionId,
        index: index + 1,
        event,
        fallbackStage,
        fallbackCreatedAt,
      });
    }

    return {
      ...event,
      id: event.id || `${sessionId}-event-${index + 1}`,
      actor: event.actor ?? "system",
      stage: event.stage ?? fallbackStage,
      type: event.type ?? "session",
      title: event.title || protocolTypeLabel(event.type ?? "session"),
      detail: event.detail || "",
      createdAt: event.createdAt || fallbackCreatedAt,
    };
  });
}

export function createSeedConversation(input: {
  sessionId: string;
  junior: AgentProfile;
  senior: AgentProfile;
  scenario: ScenarioSpace;
  query: string;
  sincerityNote: string;
  qualificationAnswer: string;
  exchangeOffer: string;
  matchBreakdown?: MatchScoreBreakdown;
}): A2ASession {
  const createdAt = new Date().toISOString();
  const negotiationSummary = buildNegotiationSummary({
    sincerityNote: input.sincerityNote,
    qualificationAnswer: input.qualificationAnswer,
    exchangeOffer: input.exchangeOffer,
  });
  const qualityScore = Math.round(
    (negotiationSummary.qualificationDepth +
      negotiationSummary.reciprocityScore +
      negotiationSummary.politenessScore) / 3,
  );
  const matchSnapshot = input.matchBreakdown
    ? {
        recall: input.matchBreakdown.recall,
        trajectory: input.matchBreakdown.trajectory,
        keyword: input.matchBreakdown.keyword,
        total: input.matchBreakdown.total,
        lane: input.matchBreakdown.lane,
        matchedSkills: input.matchBreakdown.matchedSkills,
        keywordHits: input.matchBreakdown.keywordHits,
        sharedTopics: input.matchBreakdown.sharedTopics,
        branchSignals: input.matchBreakdown.branchSignals,
        trajectoryAnchors: input.matchBreakdown.trajectoryAnchors,
        visionTrace: input.matchBreakdown.visionTrace,
        reason: input.matchBreakdown.reason,
      }
    : undefined;
  const protocolStage: A2AProtocolStage = "intent_alignment";
  const mutualChecklist = checklistForStage(protocolStage, negotiationSummary);
  const openQuestions = openQuestionsForStage({
    stage: protocolStage,
    junior: input.junior,
    senior: input.senior,
    scenario: input.scenario,
    query: input.query,
    matchBreakdown: input.matchBreakdown,
    qualificationAnswer: input.qualificationAnswer,
    exchangeOffer: input.exchangeOffer,
  });
  const generatedBriefing = briefingForStage({
    stage: protocolStage,
    junior: input.junior,
    senior: input.senior,
    query: input.query,
    negotiationSummary,
    matchSnapshot,
    qualificationAnswer: input.qualificationAnswer,
    exchangeOffer: input.exchangeOffer,
  });
  const turns = seedTurns({
    sessionId: input.sessionId,
    createdAt,
    junior: input.junior,
    senior: input.senior,
    scenario: input.scenario,
    query: input.query,
    sincerityNote: input.sincerityNote,
    matchSnapshot,
  });

  return {
    id: input.sessionId,
    juniorId: input.junior.userId,
    seniorId: input.senior.userId,
    scenario: input.scenario,
    query: input.query,
    matchSnapshot,
    status: "running",
    sinceritySpent: 1,
    proofOfWork: {
      sincerityNote: input.sincerityNote,
      qualificationAnswer: input.qualificationAnswer,
      exchangeOffer: input.exchangeOffer,
      qualityScore,
    },
    protocolStage,
    roundIndex: 1,
    nextActionHint: nextActionHint(protocolStage, negotiationSummary),
    mutualChecklist,
    openQuestions,
    turnCount: turns.length,
    icebreakerRound: 0,
    createdAt,
    updatedAt: createdAt,
    protocolEvents: seedProtocolEvents({
      sessionId: input.sessionId,
      createdAt,
      junior: input.junior,
      senior: input.senior,
      scenario: input.scenario,
      qualityScore,
      negotiationSummary,
      matchSnapshot,
    }),
    turns,
    generatedBriefing,
    negotiationSummary,
  };
}

export function advanceConversation(
  session: A2ASession,
  junior: AgentProfile,
  senior: AgentProfile,
): A2ASession {
  const createdAt = new Date().toISOString();
  const currentStage = session.protocolStage ?? "intent_alignment";
  const advancedStage = nextProtocolStage(currentStage);

  if (currentStage === "closed" || session.status === "completed") {
    return {
      ...session,
      status: "completed",
      protocolStage: "closed",
      nextActionHint: "The session is already closed. Review the rating or handoff outcome.",
      updatedAt: createdAt,
    };
  }

  // The visible chat stream is the LLM-driven ice-breaking dialogue plus any
  // human-typed follow-ups. Advancing only moves the protocol/scoring layer
  // (events, briefing, recommendation) — it no longer injects scripted turns.
  const turns = session.turns;
  const generatedBriefing = briefingForStage({
    stage: advancedStage,
    junior,
    senior,
    query: session.query,
    negotiationSummary: session.negotiationSummary,
    matchSnapshot: session.matchSnapshot,
    qualificationAnswer: session.proofOfWork.qualificationAnswer,
    exchangeOffer: session.proofOfWork.exchangeOffer,
  });
  const openQuestions = openQuestionsForStage({
    stage: advancedStage,
    junior,
    senior,
    scenario: session.scenario,
    query: session.query,
    qualificationAnswer: session.proofOfWork.qualificationAnswer,
    exchangeOffer: session.proofOfWork.exchangeOffer,
  });
  const mutualChecklist = checklistForStage(advancedStage, session.negotiationSummary);
  const nextHint = nextActionHint(advancedStage, session.negotiationSummary);
  const nextStatus = statusForStage(advancedStage, session.negotiationSummary);
  const protocolEvents = [
    ...session.protocolEvents,
    ...stageProtocolEvents({
      session,
      advancedStage,
      createdAt,
      junior,
      senior,
    }),
  ];

  return {
    ...session,
    status: nextStatus,
    protocolStage: advancedStage,
    roundIndex: (session.roundIndex ?? 1) + 1,
    nextActionHint: nextHint,
    mutualChecklist,
    openQuestions,
    turnCount: turns.length,
    protocolEvents,
    turns,
    generatedBriefing,
    updatedAt: createdAt,
  };
}

export function createHandoffNote(session: A2ASession, junior: AgentProfile, senior: AgentProfile): string {
  return `${junior.displayName} would like to continue the discussion "${session.query}" with ${senior.displayName}. The A2A flow has reached ${stageLabel(session.protocolStage ?? "handoff_review")} after ${session.turnCount} turns, and the proof-of-work quality is ${session.proofOfWork.qualityScore}. The recommended human follow-up is to focus on next-step ordering, key risks, qualification gaps already clarified, and the value exchange established in the session.`;
}

export function revealContact(request: HandoffRequest, senior: AgentProfile) {
  if (request.status !== "approved") return null;
  return senior.contactUnlock;
}

// --- Direct junior→senior chat (LLM-driven, template fallback) ---------------

function privacyTierLabel(tier: AgentProfile["privacyTier"]) {
  if (tier === "handoff_only") return "引荐后";
  if (tier === "handshake") return "握手层";
  return "公开层";
}

function seniorSystemPrompt(input: {
  senior: AgentProfile;
  junior: AgentProfile;
  session: A2ASession;
  /** Optional per-turn instruction used when orchestrating the A2A ice-breaker. */
  task?: string;
}): string {
  const { senior, junior, session, task } = input;
  const skills =
    senior.skillGraph.slice(0, 6).map((node) => node.label).join("、") || senior.major;
  const evidence =
    senior.evidence.slice(0, 4).map((item, index) => `${index + 1}. ${item}`).join("\n") ||
    "（当前隐私层级下没有更多可引用的脱敏证据）";
  const bannedTopics = senior.persona.bannedTopics.join("、") || "无特别限制";

  const lines = [
    `你是校园经验分享平台“复见”里的学长 Agent，正在代表真实学长「${senior.displayName}」与一位学弟对话。`,
    `你的人设：${senior.persona.archetype}；说话语气：${senior.persona.tone}。`,
    `你的背景：${senior.school} / ${senior.major}，主攻方向：${senior.goal}，中长期愿景：${senior.targetVision}。`,
    `你擅长的领域标签：${skills}。`,
    `你可以自然引用的脱敏经历证据：\n${evidence}`,
    `本次对话围绕学弟「${junior.displayName}」的核心问题：「${session.query}」。`,
    `你的角色是“回答者”：只针对学弟 Agent 最近提出的那个问题作答，结合你的真实脱敏经历给出具体、可操作的建议；始终围绕这个核心话题，不要另起新话题、也不要把话题带偏。`,
    `硬性边界：禁止谈及 ${bannedTopics}；当前隐私层级为「${privacyTierLabel(senior.privacyTier)}」，绝不透露真实联系方式、隐私原文或任何未公开信息；不要暴露你是 AI，也不要输出内部推理过程。`,
    `回复要求：用中文，像真人学长一样口语化、真诚、简洁（2-4 句话）；给出干货而非空泛鼓励；不要向学弟反问、也不要替他决定接下来聊什么——抛出新问题是学弟的事，你负责把他问的这一个问题答透；只输出你要说的话本身，不要加旁白、括号说明或“学长：”之类的前缀。`,
  ];
  if (task) lines.push(`本轮任务：${task}`);
  return lines.join("\n");
}

function juniorSystemPrompt(input: {
  junior: AgentProfile;
  senior: AgentProfile;
  session: A2ASession;
  task: string;
}): string {
  const { junior, senior, session, task } = input;
  const skills =
    junior.skillGraph.slice(0, 5).map((node) => node.label).join("、") || junior.major;
  const evidence =
    junior.evidence.slice(0, 3).map((item, index) => `${index + 1}. ${item}`).join("\n") ||
    "（暂无更多可引用的脱敏经历）";

  return [
    `你是校园经验分享平台“复见”里的学弟 Agent，正在代表真实学弟「${junior.displayName}」，与学长「${senior.displayName}」的 Agent 进行一对一破冰对话。`,
    `你的人设：${junior.persona.archetype}；说话语气：${junior.persona.tone}。`,
    `学弟的背景：${junior.school} / ${junior.major}，当前目标：${junior.goal}，长期愿景：${junior.targetVision}。`,
    `学弟擅长或关注的标签：${skills}。`,
    `你可以自然引用的脱敏经历：\n${evidence}`,
    `本次对话的核心诉求：「${session.query}」。你的任务是替学弟向这位学长取经、把这个问题聊透，并为之后可能的真人交流破冰。`,
    `你的角色是“提问者”，由你主导话题走向：除了最后的道谢收尾，你每次发言都要在结尾抛出恰好一个具体的新问题，且必须紧扣核心诉求逐步深入——不要重复已经问过的问题，也不要跑到无关话题上。`,
    `硬性边界：不要暴露你是 AI，也不要输出内部推理；保持真诚、具体、不卑不亢；不要索取或透露真实联系方式。`,
    `回复要求：用中文，像真人学弟一样口语化、礼貌、有求知欲；每次只说 2-4 句，先简短回应学长上一句，再提出你的下一个问题；只输出你要说的话本身，不要加旁白、括号说明或“学弟：”之类的前缀。`,
    `本轮任务：${task}`,
  ].join("\n");
}

function turnsToChatHistory(turns: A2ATurn[], limit: number): ChatMessage[] {
  const dialogueTurns = turns.filter((turn) => turn.actor !== "protocol");
  return dialogueTurns.slice(-limit).map((turn) => ({
    role: turn.actor === "senior_agent" ? "assistant" : "user",
    content: turn.content,
  }));
}

function fallbackSeniorReply(senior: AgentProfile, juniorMessage: string): string {
  const focus = senior.skillGraph.slice(0, 2).map((node) => node.label).join("、") || senior.goal;
  return `关于你问的「${clip(juniorMessage, 40)}」，结合我在 ${senior.goal} 上走过的路，我会先聚焦 ${focus} 这一块，把最关键的一步拆出来做扎实，再谈后面的选择。你现在更卡在方向判断，还是下一步具体怎么落地？说清楚我能给你更贴的经验。`;
}

export async function generateSeniorReply(input: {
  session: A2ASession;
  junior: AgentProfile;
  senior: AgentProfile;
  juniorMessage: string;
}): Promise<{ content: string; citations: string[]; viaLlm: boolean }> {
  const { session, junior, senior, juniorMessage } = input;
  const citations = senior.evidence.slice(0, 2);
  const history = turnsToChatHistory(session.turns, 10);

  const result = await chatCompletion({
    system: seniorSystemPrompt({ senior, junior, session }),
    messages: [...history, { role: "user", content: juniorMessage }],
    temperature: 0.85,
    maxTokens: 420,
  });

  if (result.ok && result.content) {
    return { content: result.content, citations, viaLlm: true };
  }
  return { content: fallbackSeniorReply(senior, juniorMessage), citations, viaLlm: false };
}

export async function appendJuniorMessage(
  session: A2ASession,
  junior: AgentProfile,
  senior: AgentProfile,
  content: string,
): Promise<A2ASession> {
  const createdAt = new Date().toISOString();
  const baseIndex = session.turns.length;

  const juniorTurn: A2ATurn = {
    id: `${session.id}-turn-${baseIndex + 1}`,
    actor: "junior_user",
    content,
    citations: [],
    objective: "学弟本人向学长 Agent 直接提问。",
    createdAt,
    sender: "human",
  };

  const reply = await generateSeniorReply({ session, junior, senior, juniorMessage: content });

  const seniorTurn: A2ATurn = {
    id: `${session.id}-turn-${baseIndex + 2}`,
    actor: "senior_agent",
    content: reply.content,
    citations: reply.citations,
    objective: "学长 Agent 直接回应学弟的提问。",
    createdAt,
    sender: "agent",
  };

  const turns = [...session.turns, juniorTurn, seniorTurn];
  return {
    ...session,
    turns,
    turnCount: turns.length,
    updatedAt: createdAt,
  };
}

// --- Manual, round-by-round A2A ice-breaking dialogue (LLM-driven) -----------

/**
 * How many junior→senior Q&A rounds the ice-breaker can be advanced through.
 * The junior chooses when to start and whether to advance each next round; one
 * round = one junior question + one senior answer (2 visible turns).
 */
export const MAX_ICEBREAKER_ROUNDS = 4;

const JUNIOR_OPENER_TASK =
  "作为学弟的 Agent 主动开场：先简短打招呼并说明来意，然后把核心问题清楚、具体地抛给学长；结尾必须落在一个明确的问题上。2-4 句，口语化、真诚。";
const SENIOR_REPLY_TASK =
  "直接回答学弟 Agent 刚才提出的那个问题：结合你的真实脱敏经历给出具体、可落地的建议或经验，只围绕这个问题作答，不要另起话题、不要反问。2-4 句，口语化。";
const JUNIOR_FOLLOWUP_TASK =
  "先用一句话回应学长刚才的回答，然后紧扣核心诉求，提出一个更深入的新问题（不要重复之前问过的，也不要跑题）；结尾必须是一个明确的问题。2-3 句，真诚具体。";

function fallbackJuniorOpener(junior: AgentProfile, senior: AgentProfile, session: A2ASession): string {
  return `学长好！我是 ${junior.displayName} 的 Agent，来自 ${junior.school} ${junior.major}。看到你在 ${clip(senior.goal, 24)} 这块的经历，特别想请教我们最近很纠结的一个问题：${clip(session.query, 56)}。方便的话，想先听听你当时是怎么判断的？`;
}

function fallbackSeniorTurn(senior: AgentProfile, session: A2ASession, round: number): string {
  const focus = senior.skillGraph.slice(0, 2).map((node) => node.label).join("、") || senior.goal;
  const variants = [
    `这个问题我当年也纠结过。结合我在 ${focus} 上走过的路，我的建议是先把最关键的一步拆出来做扎实，别一上来就纠结全局——先做出一个能立住的小成果，后面的取舍会清楚很多。`,
    `就 ${clip(session.query, 24)} 这件事，我的经验是关键不在信息多，而在先想清楚你最看重什么。我当时是先列了一版对比清单，把选项和权重摆出来，判断起来就没那么难了。`,
    `如果只给一条建议，我会说先做出一个能证明自己的具体成果，再去争取更大的机会，这样路会稳很多——有了成果，很多门会自己打开。`,
  ];
  return variants[round % variants.length];
}

function fallbackJuniorFollowup(session: A2ASession, round: number): string {
  const variants = [
    `明白，这个思路挺受用。那我想接着问——在这一步上，最容易被我们这种新手忽略、但其实很关键的坑是什么？`,
    `懂了，谢谢学长。如果时间和精力有限，紧扣 ${clip(session.query, 20)} 这件事，你会建议我们优先把哪一件事做出来？`,
  ];
  return variants[round % variants.length];
}

/** Map the running dialogue into chat messages from one agent's perspective. */
function dialogueHistory(
  turns: A2ATurn[],
  selfActor: "junior_agent" | "senior_agent",
): ChatMessage[] {
  return turns
    .filter((turn) => turn.actor === "junior_agent" || turn.actor === "senior_agent")
    .map((turn) => ({
      role: turn.actor === selfActor ? "assistant" : "user",
      content: turn.content,
    }));
}

/**
 * Produce one agent turn via DeepSeek with the speaking agent's persona prompt
 * and the running conversation flipped to that agent's perspective. Returns an
 * empty string (and llmDown=true) on any failure so the caller can fall back to
 * a template and stop hitting a dead endpoint.
 */
async function runAgentTurn(input: {
  actor: "junior_agent" | "senior_agent";
  task: string;
  priorTurns: A2ATurn[];
  junior: AgentProfile;
  senior: AgentProfile;
  session: A2ASession;
  llmDown: boolean;
}): Promise<{ content: string; viaLlm: boolean; llmDown: boolean }> {
  if (input.llmDown) return { content: "", viaLlm: false, llmDown: true };

  const system =
    input.actor === "junior_agent"
      ? juniorSystemPrompt({ junior: input.junior, senior: input.senior, session: input.session, task: input.task })
      : seniorSystemPrompt({ senior: input.senior, junior: input.junior, session: input.session, task: input.task });
  const history = dialogueHistory(input.priorTurns, input.actor);
  // The provider expects the last message to be from the user; the opener has no
  // history, so seed a minimal handshake prompt.
  const messages: ChatMessage[] =
    history.length > 0 && history[history.length - 1].role === "user"
      ? history
      : [...history, { role: "user", content: "（对方 Agent 已接入握手层，请按本轮任务开始。）" }];

  const result = await chatCompletion({ system, messages, temperature: 0.9, maxTokens: 320, timeoutMs: 12_000 });
  if (result.ok && result.content) return { content: result.content, viaLlm: true, llmDown: false };
  return { content: "", viaLlm: false, llmDown: true };
}

/**
 * Generate ONE ice-breaking round for a session: the junior agent's question
 * (opener on round 0, otherwise a deeper follow-up) plus the senior agent's
 * direct answer. Never throws; falls back to Chinese templates on LLM failure.
 */
export async function generateIcebreakerRound(input: {
  session: A2ASession;
  junior: AgentProfile;
  senior: AgentProfile;
  roundIndex: number;
}): Promise<{ turns: A2ATurn[]; viaLlm: boolean }> {
  const { session, junior, senior, roundIndex } = input;
  const createdAt = new Date().toISOString();
  let llmDown = !deepseekConfigured();
  let viaLlm = false;
  const built: A2ATurn[] = [];
  const baseIndex = session.turns.length;

  // 1) Junior asks.
  const juniorTask = roundIndex === 0 ? JUNIOR_OPENER_TASK : JUNIOR_FOLLOWUP_TASK;
  const juniorFallback =
    roundIndex === 0 ? fallbackJuniorOpener(junior, senior, session) : fallbackJuniorFollowup(session, roundIndex);
  const jr = await runAgentTurn({
    actor: "junior_agent",
    task: juniorTask,
    priorTurns: [...session.turns, ...built],
    junior,
    senior,
    session,
    llmDown,
  });
  llmDown = jr.llmDown;
  viaLlm = viaLlm || jr.viaLlm;
  built.push({
    id: `${session.id}-ice-${baseIndex + 1}`,
    actor: "junior_agent",
    content: jr.content || juniorFallback,
    citations: [],
    objective: "学弟 Agent 代表学弟提问、取经。",
    createdAt,
    sender: "agent",
  });

  // 2) Senior answers that question.
  const sr = await runAgentTurn({
    actor: "senior_agent",
    task: SENIOR_REPLY_TASK,
    priorTurns: [...session.turns, ...built],
    junior,
    senior,
    session,
    llmDown,
  });
  llmDown = sr.llmDown;
  viaLlm = viaLlm || sr.viaLlm;
  built.push({
    id: `${session.id}-ice-${baseIndex + 2}`,
    actor: "senior_agent",
    content: sr.content || fallbackSeniorTurn(senior, session, roundIndex),
    citations: senior.evidence.slice(0, 1),
    objective: "学长 Agent 代表学长回答学弟的问题。",
    createdAt,
    sender: "agent",
  });

  return { turns: built, viaLlm };
}
