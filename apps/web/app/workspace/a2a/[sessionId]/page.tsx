import Link from "next/link";
import { notFound } from "next/navigation";
import { A2AChat, type ChatBubble, type ChatContact, type ChatTopic } from "@/components/a2a-chat";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireCurrentUser } from "@/lib/auth";
import { MAX_ICEBREAKER_ROUNDS } from "@/lib/a2a";
import type { A2AProtocolStage, A2ATurn } from "@/lib/domain";
import { getHandoffBriefingSnapshot, getSessionsForViewer, listProfiles } from "@/lib/store";

function scenarioLabel(value: "career" | "research" | "collaboration") {
  if (value === "career") return "升学 / 求职";
  if (value === "research") return "科研 / 竞赛";
  return "项目 / 社团协作";
}

function sessionStatusLabel(status: "running" | "ready_for_handoff" | "completed") {
  if (status === "running") return "进行中";
  if (status === "ready_for_handoff") return "待引荐";
  return "已完成";
}

function stageLabel(stage: A2AProtocolStage) {
  const labels: Record<A2AProtocolStage, string> = {
    intent_alignment: "意图对齐",
    qualification_probe: "资格澄清",
    value_exchange: "价值交换",
    path_advice: "路径建议",
    handoff_review: "引荐评估",
    closed: "已关闭",
  };
  return labels[stage];
}

function cleanSnippet(value: string | undefined, limit = 160) {
  const text = (value ?? "").replace(/\s+/g, " ").trim();
  if (!text) return "";
  return text.length > limit ? `${text.slice(0, limit - 1)}…` : text;
}

function latestTurnContent(turns: A2ATurn[], actors: A2ATurn["actor"][]) {
  for (let index = turns.length - 1; index >= 0; index -= 1) {
    const turn = turns[index];
    if (actors.includes(turn.actor)) {
      const content = cleanSnippet(turn.content, 220);
      if (content) return content;
    }
  }
  return "";
}

export default async function WorkspaceA2ASessionPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = await params;
  const viewer = await requireCurrentUser();
  const briefingSnapshot = await getHandoffBriefingSnapshot({
    sessionId,
    viewerId: viewer.id,
  });

  if (!briefingSnapshot) notFound();

  const {
    session,
    junior,
    senior,
    viewerIsJuniorOwner,
    viewerIsSeniorOwner,
  } = briefingSnapshot;

  // Contact list (left pane): every session this viewer participates in.
  const allSessions = [...(await getSessionsForViewer(viewer.id))].sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt),
  );
  const profiles = await listProfiles();
  const nameById = new Map(profiles.map((item) => [item.userId, item.displayName]));

  const contacts: ChatContact[] = allSessions.map((item) => {
    const counterpartId = viewer.role === "senior" ? item.juniorId : item.seniorId;
    return {
      id: item.id,
      seniorName: nameById.get(counterpartId) ?? counterpartId,
      query: item.query,
      statusLabel: sessionStatusLabel(item.status),
      updatedAt: item.updatedAt,
      active: item.id === session.id,
    };
  });

  const bubbles: ChatBubble[] = session.turns.map((turn) => ({
    id: turn.id,
    actor: turn.actor,
    content: turn.content,
    citations: turn.citations,
    createdAt: turn.createdAt,
    sender: turn.sender,
  }));

  const headerName = viewer.role === "senior" ? junior.displayName : senior.displayName;
  const canSend = viewerIsJuniorOwner && session.status !== "completed";
  const icebreakerRound = session.icebreakerRound ?? 0;

  // Junior: three-column layout — group sessions by query (topic), middle column
  // lists the senior contacts under the active topic.
  const isJunior = viewer.role === "junior";
  const topicMap = new Map<string, typeof allSessions>();
  for (const item of allSessions) {
    const group = topicMap.get(item.query) ?? [];
    group.push(item);
    topicMap.set(item.query, group);
  }
  const topics: ChatTopic[] | undefined = isJunior
    ? [...topicMap.entries()].map(([query, group]) => ({
        query,
        firstSessionId: group[0].id,
        count: group.length,
        active: query === session.query,
      }))
    : undefined;
  const topicContacts: ChatContact[] = isJunior
    ? allSessions
        .filter((item) => item.query === session.query)
        .map((item) => ({
          id: item.id,
          seniorName: nameById.get(item.seniorId) ?? item.seniorId,
          query: item.query,
          statusLabel: sessionStatusLabel(item.status),
          updatedAt: item.updatedAt,
          active: item.id === session.id,
        }))
    : contacts;

  const latestJuniorFocus =
    latestTurnContent(session.turns, ["junior_user", "junior_agent"]) ||
    cleanSnippet(session.proofOfWork.qualificationAnswer, 220) ||
    cleanSnippet(session.query, 220);
  const latestSeniorResponse =
    latestTurnContent(session.turns, ["senior_agent"]) ||
    cleanSnippet(session.generatedBriefing.senior, 220) ||
    cleanSnippet(senior.summary, 220);
  const latestExchangeOffer =
    cleanSnippet(session.proofOfWork.exchangeOffer, 220) ||
    "这轮对话里还没有形成更完整的交换条件，需要继续聊清彼此能提供什么。";
  const viewerSummary =
    viewer.role === "junior"
      ? `你的数字分身判断，这轮 A2A 已经进入${stageLabel(session.protocolStage)}阶段，核心问题正在收敛到「${cleanSnippet(latestJuniorFocus, 60)}」。`
      : `你的数字分身判断，这轮 A2A 已经进入${stageLabel(session.protocolStage)}阶段，对方当前最在意的是「${cleanSnippet(latestJuniorFocus, 60)}」。`;

  return (
    <section className="page-section">
      <div className="page-stack">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap gap-2">
              <Badge variant="outline">{sessionStatusLabel(session.status)}</Badge>
              <Badge variant="outline">{scenarioLabel(session.scenario)}</Badge>
              <Badge variant="outline">{stageLabel(session.protocolStage)}</Badge>
              <Badge variant="outline">第 {session.roundIndex} 轮</Badge>
            </div>
            <h1 className="text-xl font-semibold">{session.query}</h1>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link href="/workspace/a2a">返回列表</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={viewerIsSeniorOwner ? "/workspace/a2a" : "/workspace/plaza"}>
                {viewerIsSeniorOwner ? "A2A 中心" : "Agent 广场"}
              </Link>
            </Button>
          </div>
        </div>

        <A2AChat
          activeId={session.id}
          bubbles={bubbles}
          canDeleteContacts={isJunior}
          canSend={canSend}
          contacts={topicContacts}
          icebreaker={{
            round: icebreakerRound,
            max: MAX_ICEBREAKER_ROUNDS,
            canControl: viewerIsJuniorOwner && session.status !== "completed",
          }}
          detailsSummaryLabel="会话总结"
          topics={topics}
          seniorName={headerName}
        >
          <Card>
            <CardHeader>
              <CardTitle>会话总结</CardTitle>
              <CardDescription>由你的数字分身根据前面的 A2A 会话内容自动整理当前进展。</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-[var(--radius)] border border-border p-4">
                <div className="text-sm font-medium">我的分身总结</div>
                <p className="mt-3 text-sm leading-6 text-muted-foreground">{viewerSummary}</p>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-[var(--radius)] border border-border p-4">
                  <div className="text-sm font-medium">
                    {viewer.role === "junior" ? "我当前最想问清的问题" : "对方当前最想问清的问题"}
                  </div>
                  <p className="mt-3 text-sm leading-6 text-muted-foreground">{latestJuniorFocus}</p>
                </div>
                <div className="rounded-[var(--radius)] border border-border p-4">
                  <div className="text-sm font-medium">
                    {viewer.role === "junior" ? "对方已经给出的重点回应" : "我已经给出的重点回应"}
                  </div>
                  <p className="mt-3 text-sm leading-6 text-muted-foreground">{latestSeniorResponse}</p>
                </div>
              </div>
              <div className="rounded-[var(--radius)] border border-border p-4">
                <div className="text-sm font-medium">这轮对话里已经交换出的信息</div>
                <p className="mt-3 text-sm leading-6 text-muted-foreground">{latestExchangeOffer}</p>
              </div>
              {session.openQuestions.length > 0 ? (
                <div className="rounded-[var(--radius)] border border-border p-4">
                  <div className="text-sm font-medium">还没聊透的点</div>
                  <div className="mt-3 space-y-2 text-sm text-muted-foreground">
                    {session.openQuestions.slice(0, 2).map((item) => (
                      <p key={item}>{item}</p>
                    ))}
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>
        </A2AChat>
      </div>
    </section>
  );
}
