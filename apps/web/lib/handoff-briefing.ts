import type { A2AProtocolEvent, A2ASession, AgentProfile, HandoffRequest } from "./domain";

type BriefingMetric = {
  label: string;
  value: number;
  level: string;
  hint: string;
};

export type HandoffBriefingPack = {
  metrics: BriefingMetric[];
  confirmedSignals: string[];
  juniorTalkingPoints: string[];
  seniorTalkingPoints: string[];
  boundaryNotes: string[];
  readinessChecklist: string[];
  latestBriefingDetail: string;
};

function scoreLevel(value: number) {
  if (value >= 85) return "Strong";
  if (value >= 70) return "Healthy";
  if (value >= 55) return "Watch";
  return "Weak";
}

function laneLabel(lane: NonNullable<A2ASession["matchSnapshot"]>["lane"]) {
  if (lane === "most_similar") return "Most similar path";
  if (lane === "branch_reference") return "Branch reference";
  return "Goal reached";
}

function protocolStageLabel(stage: A2ASession["protocolStage"]) {
  if (stage === "intent_alignment") return "Intent alignment";
  if (stage === "qualification_probe") return "Qualification probe";
  if (stage === "value_exchange") return "Value exchange";
  if (stage === "path_advice") return "Path advice";
  if (stage === "handoff_review") return "Handoff review";
  return "Closed";
}

function recommendationLabel(value: A2ASession["negotiationSummary"]["recommendation"]) {
  if (value === "approve") return "Recommend handoff";
  if (value === "review") return "Needs review";
  return "Low confidence";
}

function privacyLabel(tier: AgentProfile["privacyTier"]) {
  if (tier === "public") return "Public";
  if (tier === "handshake") return "Handshake";
  return "Handoff only";
}

export function buildHandoffBriefingPack(input: {
  session: A2ASession;
  visibleProfile: AgentProfile;
  handoffRequest: HandoffRequest | null;
  approvedContactUnlocked: boolean;
}): HandoffBriefingPack {
  const { session, visibleProfile, handoffRequest, approvedContactUnlocked } = input;
  const protocolEvents = session.protocolEvents.filter(
    (event): event is A2AProtocolEvent => typeof event !== "string",
  );
  const latestQualificationEvent = [...protocolEvents]
    .reverse()
    .find((event) => event.type === "qualification");
  const latestValueExchangeEvent = [...protocolEvents]
    .reverse()
    .find((event) => event.type === "value_exchange");
  const latestAdviceEvent = [...protocolEvents]
    .reverse()
    .find((event) => event.type === "path_advice");
  const latestBriefingEvent = [...protocolEvents]
    .reverse()
    .find((event) => event.type === "briefing");

  return {
    metrics: [
      {
        label: "Qualification depth",
        value: session.negotiationSummary.qualificationDepth,
        level: scoreLevel(session.negotiationSummary.qualificationDepth),
        hint: "How focused and decision-ready the junior's question already is.",
      },
      {
        label: "Reciprocity",
        value: session.negotiationSummary.reciprocityScore,
        level: scoreLevel(session.negotiationSummary.reciprocityScore),
        hint: "How clearly the junior can offer something useful back into the exchange.",
      },
      {
        label: "Politeness",
        value: session.negotiationSummary.politenessScore,
        level: scoreLevel(session.negotiationSummary.politenessScore),
        hint: "Whether the conversation tone is respectful enough for a real introduction.",
      },
      {
        label: "Proof of work",
        value: session.proofOfWork.qualityScore,
        level: scoreLevel(session.proofOfWork.qualityScore),
        hint: "How concrete the sincerity note and preparation level feel.",
      },
    ],
    confirmedSignals: [
      `Match lane: ${session.matchSnapshot ? laneLabel(session.matchSnapshot.lane) : "Scenario-screened match"}`,
      `Qualification depth: ${session.negotiationSummary.qualificationDepth}`,
      `Reciprocity score: ${session.negotiationSummary.reciprocityScore}`,
      ...(session.matchSnapshot?.reason.slice(0, 3) ?? []),
    ],
    juniorTalkingPoints: [
      `Lead with the concrete decision: ${session.proofOfWork.qualificationAnswer}`,
      latestAdviceEvent?.detail
        ? `Use this as the clearest agent-layer advice already confirmed: ${latestAdviceEvent.detail}`
        : "Start from the clearest next-step tradeoff the agent conversation surfaced.",
      session.matchSnapshot?.visionTrace
        ? `Explain why this senior is relevant: ${session.matchSnapshot.visionTrace}`
        : "Explain why this senior was selected from the current scenario and path pool.",
    ],
    seniorTalkingPoints: [
      `The junior's exchange offer is: ${session.proofOfWork.exchangeOffer}`,
      latestQualificationEvent?.detail
        ? `The strongest qualification cue already logged is: ${latestQualificationEvent.detail}`
        : "The protocol has not yet captured a strong qualification cue.",
      latestValueExchangeEvent?.detail
        ? `The most recent reciprocity cue is: ${latestValueExchangeEvent.detail}`
        : "The reciprocity side still needs clarification.",
    ],
    boundaryNotes: [
      `Visible privacy tier in this session: ${privacyLabel(visibleProfile.privacyTier)}`,
      approvedContactUnlocked
        ? "Contact unlock has already happened, so the next step is an informed real follow-up."
        : "Real contact stays locked until the senior explicitly approves the handoff.",
      `Next protocol hint: ${session.nextActionHint}`,
    ],
    readinessChecklist: [
      `Recommendation: ${recommendationLabel(session.negotiationSummary.recommendation)}`,
      `Current protocol stage: ${protocolStageLabel(session.protocolStage)}`,
      approvedContactUnlocked
        ? "Human handoff has already been approved and contact details are unlocked."
        : handoffRequest?.status === "pending"
          ? "Human handoff request has been sent and is waiting for the senior decision."
          : session.status === "ready_for_handoff"
            ? "The thread is already eligible for a real handoff decision."
            : "The thread still needs more agent-layer progress before a real handoff.",
    ],
    latestBriefingDetail:
      latestBriefingEvent?.detail ??
      "The bilateral briefing will keep sharpening as more protocol rounds complete.",
  };
}
