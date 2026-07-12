"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Database, Trash2 } from "lucide-react";
import type { SeedSeniorDraft } from "@/lib/domain";
import type { PersistenceSummary } from "@/lib/persistence";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { StatusBanner } from "@/components/ui/feedback";
import { ConfirmInline } from "@/components/ui/confirm-inline";

type PersistenceAction = "schema" | "import" | "reset";

type PersistenceActionResult = {
  ok?: boolean;
  reason?: string;
  sourceMode?: string;
  targetMode?: string;
  defaultPassword?: string;
  counts?: {
    users: number;
    profiles: number;
    buildJobs: number;
    sessions: number;
    handoffRequests: number;
    ratings: number;
    profileVersions: number;
  };
};

type SeedSeniorImportResult = {
  ok?: boolean;
  reason?: string;
  created?: number;
  updated?: number;
  total?: number;
  importedUserIds?: string[];
};

const DEFAULT_SEED_SENIOR_JSON = JSON.stringify(
  [
    {
      displayName: "Zhou Minglang",
      email: "zhou.minglang@fudan.edu.cn",
      school: "Fudan University",
      major: "Data Science",
      graduationYear: 2025,
      goal: "Grad school / AI research internship",
      targetVision: "A balanced research-and-engineering AI path",
      summary: "Good at breaking down research, competitions, and engineering internships into practical next steps.",
      scenarios: ["career", "research"],
      badges: ["Seed senior"],
      evidence: ["Reviewed multiple grad-school packets.", "Can share redacted project summaries."],
      skillLabels: ["Grad strategy", "AI research", "Path planning"],
      githubUrl: "https://github.com/zhou-refudan",
      xhsUrl: "https://www.xiaohongshu.com/user/profile/zhou-refudan",
      contact: {
        wechat: "zhou-minglang",
        email: "zhou.minglang@fudan.edu.cn",
        xiaohongshu: "@zhouminglang",
      },
    },
  ] satisfies SeedSeniorDraft[],
  null,
  2,
);

export function PersistenceAdminForm({
  initialSummary,
}: {
  initialSummary: PersistenceSummary;
}) {
  const router = useRouter();
  const [isRefreshing, startRefresh] = useTransition();
  const [runningAction, setRunningAction] = useState<PersistenceAction | null>(null);
  const [message, setMessage] = useState("");
  const [tone, setTone] = useState<"success" | "error">("success");
  const [result, setResult] = useState<PersistenceActionResult | null>(null);

  const databaseReady = initialSummary.databaseConfigured;

  async function runAction(action: PersistenceAction) {
    setRunningAction(action);
    setMessage("");
    setResult(null);

    try {
      const response = await fetch("/api/admin/persistence", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action }),
      });
      const data = (await response.json().catch(() => ({}))) as PersistenceActionResult;

      if (response.ok) {
        setResult(data);
        setTone("success");
        setMessage(data.reason || "数据库操作已完成。");
        startRefresh(() => {
          router.refresh();
        });
      } else {
        setResult(data);
        setTone("error");
        setMessage(data.reason || "数据库操作失败，请检查 DATABASE_URL 与 MySQL 权限。");
      }
    } finally {
      setRunningAction(null);
    }
  }

  const busy = runningAction !== null || isRefreshing;

  return (
    <div className="space-y-4">
      <p className="text-sm leading-6 text-muted-foreground">
        这里用于验证 V1 的 MySQL 数据层：初始化 schema、从本地 store 导入种子数据，以及清空业务表后重新做内测灌库。
      </p>
      <div className="flex flex-wrap gap-2">
        <span className="nav-link">mode {initialSummary.mode}</span>
        <span className="nav-link">engine {initialSummary.databaseEngine}</span>
        <span className="nav-link">file store {initialSummary.fileStorePath}</span>
      </div>
      <p className="text-sm text-muted-foreground">
        {initialSummary.databaseUrlPreview
          ? `DATABASE_URL：${initialSummary.databaseUrlPreview}`
          : "DATABASE_URL 尚未配置，因此 MySQL 操作当前不可用。"}
      </p>
      <div className="cta-row">
        <Button
          disabled={!databaseReady || busy}
          loading={runningAction === "schema"}
          onClick={() => void runAction("schema")}
          type="button"
          variant="outline"
        >
          <Database className="h-4 w-4" />
          初始化 Schema
        </Button>
        <Button
          disabled={!databaseReady || busy}
          loading={runningAction === "import"}
          onClick={() => void runAction("import")}
          type="button"
          variant="outline"
        >
          导入本地 Store
        </Button>
        <ConfirmInline
          align="start"
          busy={runningAction === "reset"}
          confirmLabel="确认清空"
          description="这会清空 MySQL 中的业务数据表（不会删除本地 .refudan-dev/store.json）。此操作不可撤销。"
          onConfirm={() => void runAction("reset")}
          title="清空 MySQL 业务数据？"
        >
          <Button
            className="text-destructive hover:bg-destructive/10"
            disabled={!databaseReady || busy}
            loading={runningAction === "reset"}
            type="button"
            variant="ghost"
          >
            <Trash2 className="h-4 w-4" />
            清空 MySQL 业务数据
          </Button>
        </ConfirmInline>
      </div>
      {message ? <StatusBanner tone={tone}>{message}</StatusBanner> : null}
      {result?.counts ? (
        <div className="flex flex-wrap gap-2">
          <span className="nav-link">users {result.counts.users}</span>
          <span className="nav-link">profiles {result.counts.profiles}</span>
          <span className="nav-link">jobs {result.counts.buildJobs}</span>
          <span className="nav-link">sessions {result.counts.sessions}</span>
          <span className="nav-link">handoffs {result.counts.handoffRequests}</span>
          <span className="nav-link">ratings {result.counts.ratings}</span>
          <span className="nav-link">versions {result.counts.profileVersions}</span>
        </div>
      ) : null}
      {result?.defaultPassword ? (
        <p className="text-sm text-muted-foreground">导入后的测试账号默认密码：{result.defaultPassword}</p>
      ) : null}
    </div>
  );
}

export function SeedSeniorImportForm() {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [tone, setTone] = useState<"success" | "error">("success");
  const [result, setResult] = useState<SeedSeniorImportResult | null>(null);
  const [payload, setPayload] = useState(DEFAULT_SEED_SENIOR_JSON);

  async function submit() {
    setSubmitting(true);
    setMessage("");
    setResult(null);

    let drafts: SeedSeniorDraft[];
    try {
      drafts = JSON.parse(payload) as SeedSeniorDraft[];
      if (!Array.isArray(drafts)) throw new Error("JSON payload must be an array.");
    } catch (error) {
      setTone("error");
      setMessage(error instanceof Error ? error.message : "JSON 解析失败。");
      setSubmitting(false);
      return;
    }

    try {
      const response = await fetch("/api/admin/seed-seniors", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ drafts }),
      });
      const data = (await response.json().catch(() => ({}))) as SeedSeniorImportResult & { error?: string };

      if (response.ok) {
        setResult(data);
        setTone("success");
        setMessage(data.reason || "种子学长导入完成。");
        router.refresh();
      } else {
        setTone("error");
        setMessage(data.error || data.reason || "导入失败。");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm leading-6 text-muted-foreground">
        用于批量导入内测期的种子学长账号与 Agent 档案，帮助 Agent 广场和 A2A 冷启动。
      </p>
      <div className="grid gap-2">
        <div className="text-sm font-medium">种子学长 JSON</div>
        <Textarea className="min-h-[260px] font-mono text-xs" onChange={(event) => setPayload(event.target.value)} value={payload} />
      </div>
      <div className="cta-row">
        <Button loading={submitting} onClick={() => void submit()} type="button">
          导入种子学长
        </Button>
      </div>
      {message ? <StatusBanner tone={tone}>{message}</StatusBanner> : null}
      {result ? (
        <div className="flex flex-wrap gap-2">
          <span className="nav-link">created {result.created ?? 0}</span>
          <span className="nav-link">updated {result.updated ?? 0}</span>
          <span className="nav-link">total {result.total ?? 0}</span>
        </div>
      ) : null}
    </div>
  );
}
