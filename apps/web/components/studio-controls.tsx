"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type {
  AgentProfile,
  BuildJob,
  SourceCollectionDiagnostic,
  SourceVaultSnapshot,
} from "@/lib/domain";
import type { XhsSessionActionResult } from "@/lib/collector-bridge";
import {
  COLLECTION_CONSENT_SCOPE,
  COLLECTION_CONSENT_SUMMARY,
  CURRENT_COLLECTION_CONSENT_VERSION,
} from "@/lib/consent";
import { sanitizeSourceDiagnostic } from "@/lib/user-facing";

function parseTopics(raw: string) {
  return raw
    .split(/,|，|、/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function formatDiagnosticValue(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) {
    return value
      .map((item) => formatDiagnosticValue(item))
      .filter(Boolean)
      .join(" / ");
  }
  if (value && typeof value === "object") {
    return Object.entries(value as Record<string, unknown>)
      .map(([key, item]) => `${key}: ${formatDiagnosticValue(item)}`)
      .join(" | ");
  }
  return "";
}

function xhsLoginStatusLabel(state: "idle" | "opening" | "verifying" | "ready" | "needs_login" | "error") {
  switch (state) {
    case "opening":
      return "正在打开浏览器";
    case "verifying":
      return "正在校验";
    case "ready":
      return "已通过校验";
    case "needs_login":
      return "等待登录";
    case "error":
      return "校验失败";
    default:
      return "未开始";
  }
}

export function RecoveryActionButtons({
  latestFailedJobId,
  retryAction,
  profile,
}: {
  latestFailedJobId?: string;
  retryAction?: SourceCollectionDiagnostic["retryAction"];
  profile: Pick<AgentProfile, "school" | "major" | "goal" | "targetVision">;
}) {
  const router = useRouter();
  const [actionKey, setActionKey] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  async function handleVaultRebuild() {
    setActionKey("rebuild");
    setMessage("");

    try {
      const response = await fetch("/api/agent-build-jobs", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          rebuildFromVault: true,
          school: profile.school,
          major: profile.major,
          goal: profile.goal,
          targetVision: profile.targetVision,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };

      if (response.ok) {
        setMessage("已基于当前来源保险箱发起重新建档任务。");
        router.refresh();
      } else {
        setMessage(data.error || "从来源保险箱重新建档失败。");
      }
    } finally {
      setActionKey(null);
    }
  }

  async function handleRetryFailedSource(jobId: string) {
    setActionKey(`retry-${jobId}`);
    setMessage("");

    try {
      const response = await fetch(`/api/agent-build-jobs/${jobId}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action: "retry_failed_sources" }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };

      if (response.ok) {
        setMessage("已针对失败来源发起重试任务。");
        router.refresh();
      } else {
        setMessage(data.error || "重试失败来源失败。");
      }
    } finally {
      setActionKey(null);
    }
  }

  if (!retryAction) return null;

  return (
    <div style={{ marginTop: 10 }}>
      <div className="button-row">
        {retryAction === "retry_failed_sources" && latestFailedJobId ? (
          <button
            className="secondary-button"
            disabled={actionKey === `retry-${latestFailedJobId}`}
            onClick={() => void handleRetryFailedSource(latestFailedJobId)}
            type="button"
          >
            {actionKey === `retry-${latestFailedJobId}` ? "重试中..." : "重试失败来源"}
          </button>
        ) : null}
        {retryAction === "rebuild_from_vault" ? (
          <button
            className="ghost-button"
            disabled={actionKey === "rebuild"}
            onClick={() => void handleVaultRebuild()}
            type="button"
          >
            {actionKey === "rebuild" ? "重建中..." : "从保险箱重建"}
          </button>
        ) : null}
        {retryAction === "save_sources" ? (
          <Link className="ghost-button" href="#source-vault">
            打开来源保险箱
          </Link>
        ) : null}
      </div>
      {message ? (
        <p className="muted" style={{ marginTop: 8 }}>
          {message}
        </p>
      ) : null}
    </div>
  );
}

export function AgentBuildForm({
  sourceAccounts,
  profile,
}: {
  sourceAccounts: AgentProfile["sourceAccounts"];
  profile: AgentProfile;
}) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [xhsActionBusy, setXhsActionBusy] = useState<"opening" | "verifying" | null>(null);
  const [xhsSessionState, setXhsSessionState] = useState<
    "idle" | "opening" | "verifying" | "ready" | "needs_login" | "error"
  >("idle");
  const [xhsSessionMessage, setXhsSessionMessage] = useState("");
  const [xhsSessionSummary, setXhsSessionSummary] = useState("");
  void xhsActionBusy;
  void xhsSessionState;
  void xhsSessionMessage;
  void xhsSessionSummary;
  const githubSource = sourceAccounts.find((item) => item.platform === "github");
  const xhsSource = sourceAccounts.find((item) => item.platform === "xiaohongshu");

  async function submitPayload(payload: Record<string, unknown>) {
    setSubmitting(true);
    setMessage("");

    try {
      const response = await fetch("/api/agent-build-jobs", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });
      const data = (await response.json().catch(() => ({}))) as { summary?: string; error?: string };

      if (response.ok) {
        setMessage(
          data.summary ||
            "建档任务已入队。REFUDAN 会在后台采集已授权来源并生成 Agent。",
        );
        router.refresh();
      } else {
        setMessage(data.error || "创建建档任务失败。");
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const consentRecordedAt = new Date().toISOString();

    await submitPayload({
      school: String(formData.get("school") || ""),
      major: String(formData.get("major") || ""),
      goal: String(formData.get("goal") || ""),
      targetVision: String(formData.get("targetVision") || ""),
      githubUrl: String(formData.get("githubUrl") || ""),
      xhsUrl: String(formData.get("xhsUrl") || ""),
      githubConsent: formData.get("githubConsent") === "on",
      xhsConsent: formData.get("xhsConsent") === "on",
      collectionConsent: formData.get("collectionConsent") === "on",
      consentVersion: CURRENT_COLLECTION_CONSENT_VERSION,
      consentRecordedAt,
      bannedTopics: parseTopics(String(formData.get("bannedTopics") || "")),
      personalityAxes: {
        ambition: Number(formData.get("ambition") || profile.persona.personalityAxes.ambition),
        academicPractical: Number(
          formData.get("academicPractical") || profile.persona.personalityAxes.academicPractical,
        ),
        warmth: Number(formData.get("warmth") || profile.persona.personalityAxes.warmth),
        directness: Number(formData.get("directness") || profile.persona.personalityAxes.directness),
      },
    });
  }

  async function rebuildFromVault() {
    await submitPayload({
      rebuildFromVault: true,
      school: profile.school,
      major: profile.major,
      goal: profile.goal,
      targetVision: profile.targetVision,
    });
  }

  async function runXhsSessionAction(action: "open" | "verify") {
    const nextBusy = action === "open" ? "opening" : "verifying";
    setXhsActionBusy(nextBusy);
    setXhsSessionState(nextBusy);
    setXhsSessionMessage("");
    setXhsSessionSummary("");

    try {
      const response = await fetch(
        action === "open" ? "/api/xhs/session/open" : "/api/xhs/session/verify",
        { method: "POST" },
      );
      const data = (await response.json().catch(() => ({}))) as XhsSessionActionResult & { error?: string };
      const ready = Boolean(data.ready);

      setXhsSessionState(ready ? "ready" : response.ok ? "needs_login" : "error");
      setXhsSessionMessage(
        ready
          ? "小红书登录校验通过，现在可以开始提取。"
          : action === "open"
            ? "已尝试打开真实 Chrome，请在浏览器中完成小红书登录后再回来校验。"
            : "尚未检测到有效的小红书登录态，请先在真实 Chrome 中完成登录。",
      );
      setXhsSessionSummary(data.loginSummary || "");
    } finally {
      setXhsActionBusy(null);
    }
  }
  void runXhsSessionAction;

  return (
    <form onSubmit={(event) => void handleSubmit(event)}>
      <div className="field-grid">
        <label className="field">
          学校
          <input defaultValue={profile.school} name="school" />
        </label>
        <label className="field">
          专业
          <input defaultValue={profile.major} name="major" />
        </label>
        <label className="field">
          当前目标
          <input defaultValue={profile.goal} name="goal" />
        </label>
        <label className="field">
          3-5 年愿景
          <input defaultValue={profile.targetVision} name="targetVision" />
        </label>
        <label className="field">
          GitHub 链接
          <input defaultValue={githubSource?.url ?? "https://github.com/liya-lab"} name="githubUrl" />
        </label>
        <label className="field">
          小红书链接
          <input
            defaultValue={xhsSource?.url ?? "https://www.xiaohongshu.com/user/profile/liya"}
            name="xhsUrl"
          />
        </label>
        <label className="field">
          进取心
          <input
            defaultValue={profile.persona.personalityAxes.ambition}
            max="100"
            min="0"
            name="ambition"
            type="range"
          />
        </label>
        <label className="field">
          学术 vs 实践
          <input
            defaultValue={profile.persona.personalityAxes.academicPractical}
            max="100"
            min="0"
            name="academicPractical"
            type="range"
          />
        </label>
        <label className="field">
          亲和度
          <input
            defaultValue={profile.persona.personalityAxes.warmth}
            max="100"
            min="0"
            name="warmth"
            type="range"
          />
        </label>
        <label className="field">
          直接程度
          <input
            defaultValue={profile.persona.personalityAxes.directness}
            max="100"
            min="0"
            name="directness"
            type="range"
          />
        </label>
        <label className="checkbox-card">
          <input defaultChecked={githubSource?.consentGranted ?? true} name="githubConsent" type="checkbox" />
          <div>
            <strong>授权采集 GitHub</strong>
            <p className="muted">
              REFUDAN 只会采集你明确提交的链接对应的公开资料：公开 profile、README、置顶仓库和近期公开动态。
            </p>
          </div>
        </label>
        <label className="checkbox-card">
          <input defaultChecked={xhsSource?.consentGranted ?? true} name="xhsConsent" type="checkbox" />
          <div>
            <strong>授权采集小红书</strong>
            <p className="muted">
              REFUDAN 复用真实 Chrome + CDP 登录流程，只有在你确认登录会话有效后，才会采集已授权的小红书页面。
            </p>
          </div>
        </label>
        <label className="checkbox-card checkbox-card--full">
          <input defaultChecked name="collectionConsent" type="checkbox" />
          <div>
            <strong>
              我确认这些链接属于本人，并授权 REFUDAN 将其用于画像构建、知识图谱抽取与 Agent 训练。
            </strong>
            <p className="muted">{COLLECTION_CONSENT_SUMMARY}</p>
            <div className="list" style={{ marginTop: 8 }}>
              {COLLECTION_CONSENT_SCOPE.map((item) => (
                <p className="muted" key={item}>
                  {item}
                </p>
              ))}
              <p className="muted">授权版本：{CURRENT_COLLECTION_CONSENT_VERSION}</p>
            </div>
          </div>
        </label>
        <label className="field--full">
          禁说主题
          <textarea
            defaultValue={profile.persona.bannedTopics.join(", ") || "真实联系方式, 导师隐私信息, 保密项目"}
            name="bannedTopics"
          />
        </label>
      </div>
      <div className="source-card" style={{ marginTop: 18 }}>
        <strong>小红书登录与提取准备</strong>
        <p className="muted" style={{ marginTop: 8 }}>
          第一步：打开真实 Chrome 小红书页面并手动登录。第二步：回到这里点击“我已登录，开始校验”。校验通过后，再去构建任务页点击“开始提取”。
        </p>
        <div className="score-row" style={{ marginTop: 10 }}>
          <span className="tag">状态 {xhsLoginStatusLabel(xhsSessionState)}</span>
          {xhsSource?.url ? <span className="tag">已保存主页链接</span> : <span className="tag">尚未保存主页链接</span>}
          {xhsSource?.consentGranted ? <span className="tag">已授权</span> : <span className="tag">未授权</span>}
        </div>
        <div className="button-row" style={{ marginTop: 12 }}>
          <button
            className="secondary-button"
            disabled={Boolean(xhsActionBusy)}
            onClick={() => void runXhsSessionAction("open")}
            type="button"
          >
            {xhsActionBusy === "opening" ? "正在打开..." : "打开小红书登录页"}
          </button>
          <button
            className="ghost-button"
            disabled={Boolean(xhsActionBusy)}
            onClick={() => void runXhsSessionAction("verify")}
            type="button"
          >
            {xhsActionBusy === "verifying" ? "正在校验..." : "我已登录，开始校验"}
          </button>
        </div>
        <div className="list" style={{ marginTop: 10 }}>
          <p className="muted">建议尽量粘贴从小红书 App 复制的完整分享链接，这样更容易包含 `xsec_token`。</p>
          <p className="muted">如果浏览器里出现验证码，请先在真实 Chrome 中完成验证，再回到这里重新校验。</p>
          {xhsSessionMessage ? <p className="muted">{xhsSessionMessage}</p> : null}
          {xhsSessionSummary ? <p className="muted">登录摘要：{xhsSessionSummary}</p> : null}
        </div>
      </div>
      <div className="button-row" style={{ marginTop: 18 }}>
        <button className="primary-button" disabled={submitting} type="submit">
          {submitting ? "正在启动建档..." : "开始建档任务"}
        </button>
        <button className="secondary-button" disabled={submitting} onClick={() => void rebuildFromVault()} type="button">
          {submitting ? "重建中..." : "从来源保险箱重建"}
        </button>
      </div>
      {message ? (
        <p className="muted" style={{ marginTop: 12 }}>
          {message}
        </p>
      ) : null}
    </form>
  );
}

export function ShadowTrainingForm({ profile }: { profile: AgentProfile }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  async function submitPayload(payload: Record<string, unknown>, successMessage: string) {
    setSaving(true);
    setMessage("");

    try {
      const response = await fetch("/api/agent-profile", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const data = (await response.json().catch(() => ({}))) as { summary?: string; error?: string };
      if (response.ok) {
        setMessage(data.summary || successMessage);
        router.refresh();
      } else {
        setMessage(data.error || "保存 Shadow Training 更新失败。");
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);

    await submitPayload(
      {
        viewerId: profile.userId,
        summary: String(formData.get("summary") || ""),
        targetVision: String(formData.get("targetVision") || ""),
        privacyTier: String(formData.get("privacyTier") || profile.privacyTier),
        bannedTopics: parseTopics(String(formData.get("bannedTopics") || "")),
        personalityAxes: {
          ambition: Number(formData.get("ambition") || profile.persona.personalityAxes.ambition),
          academicPractical: Number(
            formData.get("academicPractical") || profile.persona.personalityAxes.academicPractical,
          ),
          warmth: Number(formData.get("warmth") || profile.persona.personalityAxes.warmth),
          directness: Number(formData.get("directness") || profile.persona.personalityAxes.directness),
        },
      },
      "Shadow Training 已保存。",
    );
  }

  async function updatePublishState(action: "publish" | "unpublish") {
    await submitPayload(
      {
        viewerId: profile.userId,
        publishAction: action,
      },
      action === "publish" ? "Agent 已发布到广场。" : "Agent 已从广场下架。",
    );
  }

  const isSenior = profile.role === "senior";
  const isPublished = Boolean(profile.publishedAt) && !profile.unpublishedAt;

  return (
    <form onSubmit={(event) => void handleSubmit(event)}>
      <div className="field-grid">
        <label className="field--full">
          Agent 简介
          <textarea defaultValue={profile.summary} name="summary" />
        </label>
        <label className="field--full">
          目标愿景
          <textarea defaultValue={profile.targetVision} name="targetVision" />
        </label>
        <label className="field">
          进取心
          <input
            defaultValue={profile.persona.personalityAxes.ambition}
            max="100"
            min="0"
            name="ambition"
            type="range"
          />
        </label>
        <label className="field">
          学术 vs 实践
          <input
            defaultValue={profile.persona.personalityAxes.academicPractical}
            max="100"
            min="0"
            name="academicPractical"
            type="range"
          />
        </label>
        <label className="field">
          亲和度
          <input
            defaultValue={profile.persona.personalityAxes.warmth}
            max="100"
            min="0"
            name="warmth"
            type="range"
          />
        </label>
        <label className="field">
          直接程度
          <input
            defaultValue={profile.persona.personalityAxes.directness}
            max="100"
            min="0"
            name="directness"
            type="range"
          />
        </label>
        <label className="field--full">
          禁说主题
          <textarea defaultValue={profile.persona.bannedTopics.join(", ")} name="bannedTopics" />
        </label>
      </div>
      <div className="button-row" style={{ marginTop: 18 }}>
        <button className="primary-button" disabled={saving} type="submit">
          {saving ? "保存中..." : "保存 Shadow Training"}
        </button>
        {isSenior ? (
          <button
            className="secondary-button"
            disabled={saving}
            onClick={() => void updatePublishState(isPublished ? "unpublish" : "publish")}
            type="button"
          >
            {saving ? "更新中..." : isPublished ? "从广场下架" : "发布到广场"}
          </button>
        ) : null}
      </div>
      {message ? (
        <p className="muted" style={{ marginTop: 12 }}>
          {message}
        </p>
      ) : null}
    </form>
  );
}

export function ProfileVersionRestoreButton({
  versionId,
}: {
  versionId: string;
}) {
  const router = useRouter();
  const [restoring, setRestoring] = useState(false);
  const [message, setMessage] = useState("");

  async function restoreVersion() {
    setRestoring(true);
    setMessage("");

    try {
      const response = await fetch("/api/agent-profile", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          restoreVersionId: versionId,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };

      if (response.ok) {
        setMessage("已将该历史版本恢复为当前 Shadow Training 状态。");
        router.refresh();
      } else {
        setMessage(data.error || "恢复所选版本失败。");
      }
    } finally {
      setRestoring(false);
    }
  }

  return (
    <div style={{ marginTop: 12 }}>
      <div className="button-row">
        <button className="ghost-button" disabled={restoring} onClick={() => void restoreVersion()} type="button">
          {restoring ? "恢复中..." : "恢复此版本"}
        </button>
      </div>
      {message ? (
        <p className="muted" style={{ marginTop: 8 }}>
          {message}
        </p>
      ) : null}
    </div>
  );
}

export function SourceVaultForm({
  sourceAccounts,
}: {
  sourceAccounts: AgentProfile["sourceAccounts"];
}) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");

  const githubSource = sourceAccounts.find((item) => item.platform === "github");
  const xhsSource = sourceAccounts.find((item) => item.platform === "xiaohongshu");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const consentRecordedAt = new Date().toISOString();

    setSubmitting(true);
    setMessage("");

    try {
      const response = await fetch("/api/agent-sources", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          githubUrl: String(formData.get("githubUrl") || ""),
          xhsUrl: String(formData.get("xhsUrl") || ""),
          githubConsent: formData.get("githubConsent") === "on",
          xhsConsent: formData.get("xhsConsent") === "on",
          consentVersion: CURRENT_COLLECTION_CONSENT_VERSION,
          consentRecordedAt,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };

      if (response.ok) {
        setMessage("Source Vault 已更新，后续构建任务会复用这些已授权来源。");
        router.refresh();
      } else {
        setMessage(data.error || "保存 Source Vault 失败。");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={(event) => void handleSubmit(event)}>
      <div className="field-grid">
        <label className="field">
          GitHub 链接
          <input defaultValue={githubSource?.url ?? ""} name="githubUrl" placeholder="https://github.com/your-id" />
        </label>
        <label className="field">
          小红书链接
          <input
            defaultValue={xhsSource?.url ?? ""}
            name="xhsUrl"
            placeholder="https://www.xiaohongshu.com/user/profile/your-id"
          />
        </label>
        <label className="checkbox-card">
          <input defaultChecked={githubSource?.consentGranted ?? false} name="githubConsent" type="checkbox" />
          <div>
            <strong>保存并授权 GitHub</strong>
            <p className="muted">
              状态：{githubSource?.status ?? "未保存"} · 证据 {githubSource?.evidenceCount ?? 0}
              {githubSource?.lastCollectedAt
                ? ` · 最近抓取 ${githubSource.lastCollectedAt.slice(0, 16).replace("T", " ")}`
                : ""}
              {githubSource?.consentedAt
                ? ` · 授权于 ${githubSource.consentedAt.slice(0, 16).replace("T", " ")}`
                : ""}
            </p>
          </div>
        </label>
        <label className="checkbox-card">
          <input defaultChecked={xhsSource?.consentGranted ?? false} name="xhsConsent" type="checkbox" />
          <div>
            <strong>保存并授权小红书</strong>
            <p className="muted">
              状态：{xhsSource?.status ?? "未保存"} · 证据 {xhsSource?.evidenceCount ?? 0}
              {xhsSource?.lastCollectedAt
                ? ` · 最近抓取 ${xhsSource.lastCollectedAt.slice(0, 16).replace("T", " ")}`
                : ""}
              {xhsSource?.consentedAt
                ? ` · 授权于 ${xhsSource.consentedAt.slice(0, 16).replace("T", " ")}`
                : ""}
            </p>
          </div>
        </label>
      </div>
      <div className="button-row" style={{ marginTop: 18 }}>
        <button className="secondary-button" disabled={submitting} type="submit">
          {submitting ? "保存中..." : "保存来源保险箱"}
        </button>
      </div>
      {message ? (
        <p className="muted" style={{ marginTop: 12 }}>
          {message}
        </p>
      ) : null}
    </form>
  );
}

export function SourceVaultPanel({
  snapshot,
  profile,
}: {
  snapshot: SourceVaultSnapshot | null;
  profile: AgentProfile;
}) {
  const router = useRouter();
  const [actionMessage, setActionMessage] = useState("");
  const [actionKey, setActionKey] = useState<string | null>(null);

  const platforms = snapshot?.platforms ?? [];

  async function handleVaultRebuild() {
    setActionKey("rebuild");
    setActionMessage("");

    try {
      const response = await fetch("/api/agent-build-jobs", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          rebuildFromVault: true,
          school: profile.school,
          major: profile.major,
          goal: profile.goal,
          targetVision: profile.targetVision,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };

      if (response.ok) {
        setActionMessage("已基于当前来源保险箱发起重新建档任务。");
        router.refresh();
      } else {
        setActionMessage(data.error || "从来源保险箱重新建档失败。");
      }
    } finally {
      setActionKey(null);
    }
  }

  async function handleRetryFailedSource(jobId: string) {
    setActionKey(`retry-${jobId}`);
    setActionMessage("");

    try {
      const response = await fetch(`/api/agent-build-jobs/${jobId}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action: "retry_failed_sources" }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };

      if (response.ok) {
        setActionMessage("已针对失败来源发起重试任务。");
        router.refresh();
      } else {
        setActionMessage(data.error || "重试失败来源失败。");
      }
    } finally {
      setActionKey(null);
    }
  }

  return (
    <article className="panel" style={{ gridColumn: "span 3" }}>
      <div className="score-row" style={{ justifyContent: "space-between", marginTop: 0 }}>
        <div>
          <h3 style={{ margin: 0 }}>来源保险箱状态面板</h3>
          <p className="muted" style={{ marginTop: 8 }}>
            无需离开 Agent Studio，即可查看每个平台的授权、抓取结果、最近失败与恢复操作。
          </p>
        </div>
        <div className="button-row">
          <button
            className="secondary-button"
            disabled={actionKey === "rebuild" || !snapshot || snapshot.authorizedSources === 0}
            onClick={() => void handleVaultRebuild()}
            type="button"
          >
            {actionKey === "rebuild" ? "重建中..." : "从保险箱重建"}
          </button>
        </div>
      </div>
      <div className="list" style={{ marginTop: 16 }}>
        {snapshot ? (
          <div className="source-card">
            <strong>来源保险箱概览</strong>
            <div className="score-row">
              <span className="tag">已配置 {snapshot.totalConfiguredSources}</span>
              <span className="tag">已授权 {snapshot.authorizedSources}</span>
              <span className="tag">已抓取 {snapshot.collectedSources}</span>
              {snapshot.latestJobStatus ? <span className="tag">最近任务 {snapshot.latestJobStatus}</span> : null}
              {snapshot.latestJobId ? <span className="tag">{snapshot.latestJobId}</span> : null}
            </div>
            {snapshot.latestCompletedBuildAt ? (
              <p className="muted" style={{ marginTop: 8 }}>
                最近完成建档：{snapshot.latestCompletedBuildAt.slice(0, 16).replace("T", " ")}
              </p>
            ) : null}
          </div>
        ) : (
          <div className="empty-state">当前还没有来源保险箱快照。</div>
        )}

        {platforms.length === 0 ? (
          <div className="empty-state">先保存一个 GitHub 或小红书来源，才能填充此面板。</div>
        ) : (
          platforms.map((source) => (
            <div className="source-card" key={`vault-panel-${profile.userId}-${source.platform}`}>
              <div className="score-row" style={{ marginTop: 0 }}>
                <strong>{source.platform}</strong>
                <span className="tag">{source.configured ? "已配置" : "缺失"}</span>
                <span className="tag">{source.consentGranted ? "已授权" : "未授权"}</span>
                <span className="tag">状态 {source.sourceStatus}</span>
                {source.requiresRelogin ? <span className="tag">需重新登录</span> : null}
                {source.usedInLatestCompletedBuild ? <span className="tag">最近建档已用</span> : null}
              </div>
              <p className="muted" style={{ marginTop: 8 }}>
                {source.currentUrl || "尚未配置来源链接。"}
              </p>
              <div className="score-row">
                <span className="tag">证据 {source.evidenceCount}</span>
                <span className="tag">使用 {source.buildUsageCount}</span>
                <span className="tag">成功 {source.successfulBuildCount}</span>
                <span className="tag">失败 {source.failedBuildCount}</span>
              </div>
              {source.consentedAt ? (
                <p className="muted" style={{ marginTop: 8 }}>
                  授权于 {source.consentedAt.slice(0, 16).replace("T", " ")}
                  {source.consentVersion ? ` / ${source.consentVersion}` : ""}
                </p>
              ) : null}
              {source.lastCollectedAt ? (
                <p className="muted" style={{ marginTop: 8 }}>
                  最近抓取：{source.lastCollectedAt.slice(0, 16).replace("T", " ")}
                </p>
              ) : null}
              {source.latestJobId ? (
                <p className="muted" style={{ marginTop: 8 }}>
                  最近任务：{source.latestJobId} / {source.latestJobStatus ?? "未知"}
                </p>
              ) : null}
              {source.latestFailureMessage ? (
                <div className="list" style={{ marginTop: 10 }}>
                  <div className="source-card">
                    <strong>{source.latestRecoveryTitle || "最近恢复建议"}</strong>
                    <p className="muted" style={{ marginTop: 8 }}>
                      {source.latestFailureMessage}
                    </p>
                    {source.latestFailureCode ? (
                      <p className="muted" style={{ marginTop: 8 }}>
                        失败代码：{source.latestFailureCode}
                      </p>
                    ) : null}
                    {source.latestRecoverySteps.slice(0, 3).map((step) => (
                      <p className="muted" key={`${source.platform}-${step}`}>
                        {step}
                      </p>
                    ))}
                    <div className="button-row" style={{ marginTop: 10 }}>
                      {source.latestRetryAction === "retry_failed_sources" && source.latestFailedJobId ? (
                        <button
                          className="secondary-button"
                          disabled={actionKey === `retry-${source.latestFailedJobId}`}
                          onClick={() => void handleRetryFailedSource(source.latestFailedJobId!)}
                          type="button"
                        >
                          {actionKey === `retry-${source.latestFailedJobId}` ? "重试中..." : "重试失败来源"}
                        </button>
                      ) : null}
                      {source.latestRetryAction === "rebuild_from_vault" ? (
                        <button
                          className="ghost-button"
                          disabled={actionKey === "rebuild"}
                          onClick={() => void handleVaultRebuild()}
                          type="button"
                        >
                          从保险箱重建
                        </button>
                      ) : null}
                    </div>
                  </div>
                </div>
              ) : source.latestSuccessAt ? (
                <p className="muted" style={{ marginTop: 8 }}>
                  最近成功建档：{source.latestSuccessAt.slice(0, 16).replace("T", " ")}
                </p>
              ) : null}
            </div>
          ))
        )}
      </div>
      {actionMessage ? (
        <p className="muted" style={{ marginTop: 12 }}>
          {actionMessage}
        </p>
      ) : null}
    </article>
  );
}

export function BuildJobsPanel({
  initialJobs,
  viewerId,
  riskWarnings,
  canRetryBuilds,
  suggestedActions,
  buildProfile,
  hasXhsAuthorizedSource,
}: {
  initialJobs: BuildJob[];
  viewerId: string;
  riskWarnings: string[];
  canRetryBuilds: boolean;
  suggestedActions: string[];
  buildProfile?: {
    school: string;
    major: string;
    goal: string;
    targetVision: string;
    authorizedSourceCount: number;
  };
  hasXhsAuthorizedSource?: boolean;
}) {
  const router = useRouter();
  const [jobs, setJobs] = useState(() => initialJobs);
  const [polling, setPolling] = useState(
    initialJobs.some((job) => job.status === "queued" || job.status === "running"),
  );
  const [message, setMessage] = useState("");
  const [retryingJobId, setRetryingJobId] = useState<string | null>(null);
  const [startingExtraction, setStartingExtraction] = useState(false);

  const refreshJobs = useCallback(
    async (silent = false) => {
      const response = await fetch(`/api/agent-build-jobs?viewerId=${encodeURIComponent(viewerId)}`, {
        method: "GET",
        cache: "no-store",
      });
      const data = (await response.json().catch(() => ({}))) as { jobs?: BuildJob[]; error?: string };

      if (!response.ok) {
        if (!silent) {
          setMessage(data.error || "刷新建档任务列表失败。");
        }
        return;
      }

      const nextJobs = data.jobs ?? [];
      setJobs(nextJobs);
      const stillActive = nextJobs.some((job) => job.status === "queued" || job.status === "running");
      setPolling(stillActive);

      if (!stillActive) {
        router.refresh();
      }
    },
    [router, viewerId],
  );

  useEffect(() => {
    if (!polling) return undefined;

    const timer = window.setInterval(() => {
      void refreshJobs(true);
    }, 2500);

    return () => window.clearInterval(timer);
  }, [polling, refreshJobs]);

  async function retryFailedSources(jobId: string) {
    setRetryingJobId(jobId);
    setMessage("");

    try {
      const response = await fetch(`/api/agent-build-jobs/${jobId}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action: "retry_failed_sources" }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };

      if (response.ok) {
        setMessage("已针对失败来源发起重试任务。");
        setPolling(true);
        await refreshJobs(true);
        router.refresh();
      } else {
        setMessage(data.error || "重试失败来源失败。");
      }
    } finally {
      setRetryingJobId(null);
    }
  }

  async function startExtraction() {
    if (!buildProfile) {
      setMessage("暂时无法获取建档所需资料，请先补全基础档案。");
      return;
    }

    if (buildProfile.authorizedSourceCount === 0) {
      setMessage("开始提取前，请先保存并授权至少一个 GitHub 或小红书来源。");
      return;
    }

    if (hasXhsAuthorizedSource) {
      const verifyResponse = await fetch("/api/xhs/session/verify", {
        method: "POST",
      });
      const verifyData = (await verifyResponse.json().catch(() => ({}))) as XhsSessionActionResult & { error?: string };
      if (!verifyData.ready) {
        setMessage(
          verifyData.message ||
            verifyData.error ||
            "尚未检测到有效的小红书登录态，请先回到来源授权页完成登录并校验。",
        );
        return;
      }
    }

    setStartingExtraction(true);
    setMessage("");

    try {
      const response = await fetch("/api/agent-build-jobs", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          rebuildFromVault: true,
          school: buildProfile.school,
          major: buildProfile.major,
          goal: buildProfile.goal,
          targetVision: buildProfile.targetVision,
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string; summary?: string };

      if (response.ok) {
        setMessage(
          data.summary ||
            "抓取任务已启动。REFUDAN 正在后台访问已授权的社媒链接并生成结构化画像数据。",
        );
        setPolling(true);
        await refreshJobs(true);
        router.refresh();
      } else {
        setMessage(data.error || "启动抓取任务失败。");
      }
    } finally {
      setStartingExtraction(false);
    }
  }

  return (
    <article className="panel">
      <div className="score-row" style={{ justifyContent: "space-between", marginTop: 0 }}>
        <h3 style={{ margin: 0 }}>最近构建队列</h3>
        <div className="button-row">
          {polling ? <span className="tag">后台处理中...</span> : <span className="tag">队列空闲</span>}
          <button
            className="primary-button"
            disabled={startingExtraction || !buildProfile || buildProfile.authorizedSourceCount === 0}
            onClick={() => void startExtraction()}
            type="button"
          >
            {startingExtraction ? "启动抓取中..." : "开始提取"}
          </button>
          <button className="ghost-button" onClick={() => void refreshJobs()} type="button">
            刷新任务
          </button>
        </div>
      </div>
      <div className="list" style={{ marginTop: 16 }}>
        {buildProfile ? (
          <div className="source-card">
            <strong>抓取任务启动器</strong>
            <div className="score-row" style={{ marginTop: 8 }}>
              <span className="tag">学校 {buildProfile.school || "缺失"}</span>
              <span className="tag">专业 {buildProfile.major || "缺失"}</span>
              <span className="tag">来源数 {buildProfile.authorizedSourceCount}</span>
            </div>
            <p className="muted" style={{ marginTop: 8 }}>
              抓取任务会复用你在来源保险箱中已授权的链接，然后以一个异步建档任务的形式，依次完成社媒采集、结构化抽取与 Persona 生成。
            </p>
            {buildProfile.authorizedSourceCount === 0 ? (
              <p className="muted" style={{ marginTop: 8 }}>
                当前还没有已授权来源。请先在来源保险箱里保存你的 GitHub 或小红书主页链接。
              </p>
            ) : null}
          </div>
        ) : null}
        {riskWarnings.length > 0 ? (
          <div className="source-card">
            <strong>当前建档风险提醒</strong>
            <div className="list" style={{ marginTop: 8 }}>
              {riskWarnings.map((item) => (
                <p className="muted" key={item}>
                  {item}
                </p>
              ))}
              {suggestedActions.slice(0, 3).map((item) => (
                <p className="muted" key={item}>
                  建议操作：{item}
                </p>
              ))}
            </div>
          </div>
        ) : null}
        {jobs.length === 0 ? (
          <div className="empty-state">建档任务会显示在这里，包含状态、摘要与来源诊断。</div>
        ) : (
          jobs.map((job) => (
            <div className="session-card" key={job.id}>
              <strong>{job.id}</strong>
              <p className="muted">
                状态：
                {job.status === "queued"
                  ? " 排队中"
                  : job.status === "running"
                    ? " 运行中"
                    : job.status === "completed"
                      ? " 已完成"
                      : " 失败"}
              </p>
              <p className="muted">{job.summary || job.error || "等待完成。"}</p>
              <div className="score-row">
                <span className="tag">创建 {job.createdAt.slice(11, 16)}</span>
                {job.completedAt ? <span className="tag">完成 {job.completedAt.slice(11, 16)}</span> : null}
                {job.diagnostics?.strategy ? <span className="tag">策略 {job.diagnostics.strategy}</span> : null}
                {job.diagnostics?.personaProvider ? (
                  <span className="tag">
                    Persona {job.diagnostics.personaProvider.used}
                    {job.diagnostics.personaProvider.requested !== job.diagnostics.personaProvider.used
                      ? ` (从 ${job.diagnostics.personaProvider.requested} 回退)`
                      : ""}
                  </span>
                ) : null}
                {job.sourceAccounts.map((source) => (
                  <span className="tag" key={source.id}>
                    {source.platform}:{source.status}
                  </span>
                ))}
              </div>
              {job.diagnostics?.warnings?.length ? (
                <div className="list" style={{ marginTop: 12 }}>
                  {job.diagnostics.warnings.map((warning) => (
                    <div className="source-card" key={`${job.id}-warning-${warning}`}>
                      <p className="muted">{warning}</p>
                    </div>
                  ))}
                </div>
              ) : null}
              {job.diagnostics?.sourceResults?.length ? (
                <div className="list" style={{ marginTop: 12 }}>
                  {job.diagnostics.sourceResults.map((rawResult) => {
                    const result = sanitizeSourceDiagnostic(rawResult);
                    return (
                    <div className="source-card" key={`${job.id}-${result.platform}-${result.url}`}>
                      <div className="score-row" style={{ marginTop: 0 }}>
                        <strong>{result.platform}</strong>
                        <span className="tag">{result.status}</span>
                        <span className="tag">{result.strategy}</span>
                        {result.recoverable ? <span className="tag">可恢复</span> : null}
                        {result.requiresRelogin ? <span className="tag">需重新登录</span> : null}
                      </div>
                      <p className="muted" style={{ marginTop: 10 }}>
                        {result.message}
                      </p>
                      {result.recoveryTitle ? (
                        <div className="source-card" style={{ marginTop: 10 }}>
                          <strong>{result.recoveryTitle}</strong>
                          <div className="list" style={{ marginTop: 8 }}>
                            {(result.recoverySteps ?? []).map((step) => (
                              <p className="muted" key={`${job.id}-${result.platform}-${step}`}>
                                {step}
                              </p>
                            ))}
                            {result.retryAction ? (
                              <p className="muted">
                                建议恢复：
                                {result.retryAction === "retry_failed_sources"
                                  ? " 仅重试失败来源"
                                  : result.retryAction === "rebuild_from_vault"
                                    ? " 从来源保险箱重建"
                                    : " 重新保存来源"}
                              </p>
                            ) : null}
                          </div>
                        </div>
                      ) : null}
                      {result.debug ? (
                        <div className="list" style={{ marginTop: 10 }}>
                          {Object.entries(result.debug)
                            .filter(([, value]) => formatDiagnosticValue(value))
                            .map(([key, value]) => (
                              <div className="score-row" key={`${job.id}-${result.platform}-debug-${key}`}>
                                <span className="tag">{key}</span>
                                <span className="muted">{formatDiagnosticValue(value)}</span>
                              </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                    );
                  })}
                </div>
              ) : null}
              {job.diagnostics?.collectorDebug ? (
                <div className="source-card" style={{ marginTop: 12 }}>
                  <strong>Collector 调试摘要</strong>
                  <div className="list" style={{ marginTop: 10 }}>
                    {Object.entries(job.diagnostics.collectorDebug)
                      .filter(([, value]) => formatDiagnosticValue(value))
                      .map(([key, value]) => (
                        <div className="score-row" key={`${job.id}-collector-debug-${key}`}>
                          <span className="tag">{key}</span>
                          <span className="muted">{formatDiagnosticValue(value)}</span>
                        </div>
                      ))}
                  </div>
                </div>
              ) : null}
              {job.status === "failed" || job.sourceAccounts.some((source) => source.status === "failed") ? (
                <div className="button-row" style={{ marginTop: 12 }}>
                  <button
                    className="secondary-button"
                    disabled={retryingJobId === job.id || !canRetryBuilds}
                    onClick={() => void retryFailedSources(job.id)}
                    type="button"
                  >
                    {retryingJobId === job.id
                      ? "重试中..."
                      : !canRetryBuilds
                        ? "重试已暂停"
                        : "仅重试失败来源"}
                  </button>
                </div>
              ) : null}
            </div>
          ))
        )}
      </div>
      {message ? (
        <p className="muted" style={{ marginTop: 12 }}>
          {message}
        </p>
      ) : null}
    </article>
  );
}
