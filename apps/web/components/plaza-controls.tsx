"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { StatusBanner } from "@/components/ui/feedback";
import { cn } from "@/lib/utils";
import type { MatchRecommendation, ScenarioSpace } from "@/lib/domain";

function laneLabel(value: MatchRecommendation["breakdown"]["lane"]) {
  if (value === "most_similar") return "最相似路径";
  if (value === "branch_reference") return "分叉参考";
  return "目标已达成";
}

function scenarioLabel(value: ScenarioSpace) {
  if (value === "career") return "升学 / 求职";
  if (value === "research") return "科研 / 竞赛";
  return "项目 / 社团协作";
}

export function PlazaQueryForm({
  initialScenario,
  initialQuery,
  initialSearchTerm,
  initialLane,
  initialCompletion,
  initialRating,
  initialActivity,
}: {
  initialScenario: ScenarioSpace;
  initialQuery: string;
  initialSearchTerm: string;
  initialLane: "all" | "most_similar" | "branch_reference" | "goal_reached";
  initialCompletion: "any" | "high" | "mid";
  initialRating: "any" | "4.5" | "4.0";
  initialActivity: "any" | "high" | "warm";
}) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);

    setSubmitting(true);
    const scenario = String(formData.get("scenario") || "career");
    const query = String(formData.get("query") || initialQuery);
    const search = String(formData.get("search") || "").trim();
    const lane = String(formData.get("lane") || "all");
    const completion = String(formData.get("completion") || "any");
    const rating = String(formData.get("rating") || "any");
    const activity = String(formData.get("activity") || "any");
    const params = new URLSearchParams({ scenario, query });
    if (search) {
      params.set("search", search);
    }
    if (lane !== "all") params.set("lane", lane);
    if (completion !== "any") params.set("completion", completion);
    if (rating !== "any") params.set("rating", rating);
    if (activity !== "any") params.set("activity", activity);
    router.push(`/workspace/plaza?${params.toString()}`);
    router.refresh();
    setSubmitting(false);
  }

  return (
    <form onSubmit={(event) => void handleSubmit(event)}>
      <div className="field-grid">
        <label className="field--full">
          当前问题
          <textarea defaultValue={initialQuery} name="query" />
        </label>
        <label className="field">
          场景
          <select defaultValue={initialScenario} name="scenario">
            <option value="career">升学 / 求职</option>
            <option value="research">科研 / 竞赛</option>
            <option value="collaboration">项目 / 社团协作</option>
          </select>
        </label>
        <label className="field">
          搜索学长
          <input
            defaultValue={initialSearchTerm}
            name="search"
            placeholder="按姓名、标签、技能或目标搜索"
          />
        </label>
        <label className="field">
          推荐通道
          <select defaultValue={initialLane} name="lane">
            <option value="all">全部通道</option>
            <option value="most_similar">最相似</option>
            <option value="branch_reference">分叉参考</option>
            <option value="goal_reached">目标已达成</option>
          </select>
        </label>
        <label className="field">
          完成度
          <select defaultValue={initialCompletion} name="completion">
            <option value="any">不限</option>
            <option value="high">高完成度</option>
            <option value="mid">中等及以上</option>
          </select>
        </label>
        <label className="field">
          评分
          <select defaultValue={initialRating} name="rating">
            <option value="any">不限</option>
            <option value="4.5">4.5 分以上</option>
            <option value="4.0">4.0 分以上</option>
          </select>
        </label>
        <label className="field">
          活跃度
          <select defaultValue={initialActivity} name="activity">
            <option value="any">不限</option>
            <option value="high">高活跃</option>
            <option value="warm">较活跃</option>
          </select>
        </label>
      </div>
      <div className="button-row" style={{ marginTop: 18 }}>
        <button className="primary-button" disabled={submitting} type="submit">
          {submitting ? "刷新中..." : "刷新推荐"}
        </button>
      </div>
    </form>
  );
}

export function PlazaLaunchPanel({
  recommendations,
  selectedIds,
  scenario,
  query,
  sincereCredits,
  canStartA2A,
  readinessSummary,
  readinessRecommendations,
  riskWarnings,
}: {
  recommendations: MatchRecommendation[];
  selectedIds: string[];
  scenario: ScenarioSpace;
  query: string;
  sincereCredits: number;
  canStartA2A: boolean;
  readinessSummary: string;
  readinessRecommendations: string[];
  riskWarnings: string[];
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>(() => selectedIds);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<"success" | "warning">("success");
  const [synced, setSynced] = useState(false);

  const atCap = selected.length >= 5;

  function toggleSenior(seniorId: string) {
    setSynced(false);
    setSelected((current) => {
      if (current.includes(seniorId)) {
        return current.filter((item) => item !== seniorId);
      }
      if (current.length >= 5) {
        return current;
      }
      return [...current, seniorId];
    });
  }

  function syncSelection() {
    const params = new URLSearchParams(window.location.search);
    if (selected.length > 0) {
      params.set("selected", selected.join(","));
    } else {
      params.delete("selected");
    }
    setSynced(true);
    router.push(`/workspace/plaza?${params.toString()}`);
    router.refresh();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);

    setSubmitting(true);
    setMessage("");
    try {
      const response = await fetch("/api/a2a/sessions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          seniorIds: selected,
          query: String(formData.get("query") || query),
          scenario: String(formData.get("scenario") || scenario),
          sincerityNote: String(formData.get("sincerityNote") || ""),
          qualificationAnswer: String(formData.get("qualificationAnswer") || ""),
          exchangeOffer: String(formData.get("exchangeOffer") || ""),
        }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        created?: number;
        reused?: number;
        remainingSincereCredits?: number;
        error?: string;
        sessions?: Array<{ id: string }>;
      };

      if (response.ok) {
        setMessageTone("success");
        setMessage(
          `已发起 ${data.created ?? 0} 个新的 A2A 会话` +
            `${(data.reused ?? 0) > 0 ? `，并复用了 ${data.reused} 个已有会话` : ""}。` +
            `${typeof data.remainingSincereCredits === "number" ? ` 今日剩余诚意积分：${data.remainingSincereCredits}。` : ""}` +
            `${data.sessions?.[0]?.id ? " 正在进入第一个会话…" : ""}`,
        );
        if (data.sessions?.[0]?.id) {
          window.setTimeout(() => router.push(`/workspace/a2a/${data.sessions![0].id}`), 600);
        } else {
          router.refresh();
        }
      } else {
        setMessageTone("warning");
        setMessage(data.error || "创建 A2A 会话失败。");
      }
    } finally {
      setSubmitting(false);
    }
  }

  const selectedProfiles = recommendations
    .filter((item) => selected.includes(item.senior.userId))
    .map((item) => item.senior);

  return (
    <article className="panel">
      <h3>组建你的外联批次</h3>
      <p className="muted">
        选择 1 到 5 位学长 Agent，把候选名单同步到 URL，然后用一份共享说明一次性发起一批 A2A 会话。
      </p>
      {!canStartA2A ? (
        <div className="mt-4">
          <StatusBanner tone="warning" title="你的 Agent 在发起 A2A 前还需要进一步完善">
            <p>{readinessSummary}</p>
            <div className="mt-2 space-y-1">
              {readinessRecommendations.slice(0, 3).map((item) => (
                <p key={item}>· {item}</p>
              ))}
              {riskWarnings.map((item) => (
                <p key={item}>· 风险：{item}</p>
              ))}
            </div>
          </StatusBanner>
        </div>
      ) : null}
      <div className="list" style={{ marginTop: 16 }}>
        {recommendations.map(({ senior, breakdown }) => {
          const checked = selected.includes(senior.userId);
          const blocked = !checked && atCap;
          return (
            <label
              className={cn("checkbox-card", blocked && "opacity-55")}
              key={`picker-${senior.userId}`}
              title={blocked ? "最多选择 5 位，请先取消一位再选择" : undefined}
            >
              <input
                checked={checked}
                disabled={blocked}
                onChange={() => toggleSenior(senior.userId)}
                type="checkbox"
              />
              <div style={{ flex: 1 }}>
                <div className="score-row" style={{ marginTop: 0 }}>
                  <strong>{senior.displayName}</strong>
                  <span className="tag">{breakdown.total}</span>
                  <span className="tag">完成度 {senior.completion.total}%</span>
                  <span className="tag">评分 {senior.rating.average.toFixed(1)}</span>
                  {checked ? <span className="tag" style={{ borderColor: "hsl(var(--ring))" }}>已选</span> : null}
                </div>
                <p className="muted" style={{ marginTop: 8 }}>
                  {senior.goal}
                </p>
                <div className="score-row">
                  <span className="tag">{laneLabel(breakdown.lane)}</span>
                  {(breakdown.matchedSkills.length ? breakdown.matchedSkills : senior.badges.slice(0, 2)).map(
                    (item) => (
                      <span className="tag" key={`${senior.userId}-pick-skill-${item}`}>
                        {item}
                      </span>
                    ),
                  )}
                  {breakdown.sharedTopics.slice(0, 2).map((item) => (
                    <span className="tag" key={`${senior.userId}-pick-topic-${item}`}>
                      {item}
                    </span>
                  ))}
                </div>
              </div>
            </label>
          );
        })}
      </div>
      {atCap ? (
        <p className="muted" style={{ marginTop: 10 }}>
          已达到 5 位上限，若要换人请先取消已选中的学长。
        </p>
      ) : null}
      <div className="button-row" style={{ marginTop: 18 }}>
        <button className="secondary-button" onClick={syncSelection} type="button">
          {synced ? "已同步候选名单 ✓" : "同步候选名单到广场"}
        </button>
      </div>

      <form onSubmit={(event) => void handleSubmit(event)} style={{ marginTop: 18 }}>
        <div className="field-grid">
          <label className="field--full">
            已选学长
            <div className="selection-summary">
              {selectedProfiles.length > 0 ? (
                selectedProfiles.map((profile) => (
                  <span className="tag animate-pop" key={`selected-${profile.userId}`}>
                    {profile.displayName}
                  </span>
                ))
              ) : (
                <span className="muted">从上方候选名单中选择 1 到 5 位学长 Agent。</span>
              )}
            </div>
          </label>
          <label className="field--full">
            给 Agent 的第一个任务
            <textarea
              defaultValue={
                query ||
                "帮我比较这几位学长 Agent，判断谁最契合我当前的问题，并指出各自最擅长覆盖的方面。"
              }
              name="query"
            />
          </label>
          <label className="field">
            场景
            <select defaultValue={scenario} name="scenario">
              <option value="career">升学 / 求职</option>
              <option value="research">科研 / 竞赛</option>
              <option value="collaboration">项目 / 社团协作</option>
            </select>
          </label>
          <label className="field--full">
            诚意说明
            <textarea
              defaultValue="我已经看过这几位学长的公开路径，希望在提出真人引荐前，先让 Agent 帮我确认问题边界。"
              name="sincerityNote"
            />
          </label>
          <label className="field--full">
            资格澄清回答
            <textarea
              defaultValue="我现在最大的缺口是优先级判断：应该先补强项目证据、完善申请材料，还是先争取下一段实习或科研机会？"
              name="qualificationAnswer"
            />
          </label>
          <label className="field--full">
            我能提供的价值
            <textarea
              defaultValue="如果学长愿意，我也可以分享我最新的申请时间线、材料清单，以及一份关于我已经踩过的坑的简短复盘。"
              name="exchangeOffer"
            />
          </label>
        </div>
        <div className="score-row" style={{ marginTop: 14 }}>
          <span className="tag" style={atCap ? { borderColor: "hsl(var(--ring))", color: "hsl(var(--foreground))" } : undefined}>
            已选 {selected.length}/5
          </span>
          <span className="tag">剩余诚意积分 {sincereCredits}</span>
          <span className="tag">{canStartA2A ? "可以发起" : "暂不可发起"}</span>
          <span className="tag">{scenarioLabel(scenario)}</span>
        </div>
        <div className="button-row" style={{ marginTop: 18 }}>
          <button
            className="primary-button"
            disabled={submitting || selected.length === 0 || !canStartA2A}
            type="submit"
          >
            {submitting ? "发起中..." : `批量发起 A2A（${selected.length}）`}
          </button>
        </div>
        {message ? (
          <div style={{ marginTop: 12 }}>
            <StatusBanner tone={messageTone === "warning" ? "warning" : "success"}>{message}</StatusBanner>
          </div>
        ) : null}
      </form>
    </article>
  );
}
