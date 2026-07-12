"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  CheckCircle2,
  Clock3,
  History,
  RefreshCw,
  RotateCcw,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ParticleButton } from "@/components/ui/particle-button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBanner, EmptyState } from "@/components/ui/feedback";
import { ConfirmInline } from "@/components/ui/confirm-inline";
import { Reveal, StaggerItem, StaggerList } from "@/components/ui/reveal";
import { cn } from "@/lib/utils";
import type { BuildJob, SourceCollectionDiagnostic } from "@/lib/domain";

function jobStatusBadge(job: BuildJob | undefined) {
  if (!job) return { label: "暂无任务", variant: "outline" as const };
  if (job.status === "completed") return { label: "已完成", variant: "success" as const };
  if (job.status === "failed") return { label: "失败", variant: "warning" as const };
  if (job.status === "running") return { label: "运行中", variant: "outline" as const };
  return { label: "排队中", variant: "outline" as const };
}

function jobStatusDot(job: BuildJob | undefined) {
  if (!job) return "status-dot status-dot--idle";
  if (job.status === "completed") return "status-dot status-dot--success";
  if (job.status === "failed") return "status-dot status-dot--warning";
  if (job.status === "running" || job.status === "queued") return "status-dot status-dot--running";
  return "status-dot status-dot--idle";
}

function diagnosticTone(result: SourceCollectionDiagnostic["status"]) {
  return result === "collected" ? "success" : "warning";
}

function formatTime(value?: string) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function SummaryStat({
  label,
  value,
  helper,
  dotClass,
  running,
}: {
  label: string;
  value: string | number;
  helper?: string;
  dotClass?: string;
  running?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-[var(--radius)] border border-border bg-background p-4 transition-shadow",
        running && "pulse-soft border-ring/40",
      )}
    >
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        {dotClass ? <span className={dotClass} /> : null}
        {label}
      </div>
      <div className="mt-2 text-2xl font-semibold tracking-tight">{value}</div>
      {helper ? <p className="mt-2 text-xs text-muted-foreground">{helper}</p> : null}
    </div>
  );
}

export function StudioBuildsPageClient({
  initialJobs,
  buildProfile,
  hasXhsAuthorizedSource,
}: {
  initialJobs: BuildJob[];
  buildProfile?: {
    school: string;
    major: string;
    goal: string;
    targetVision: string;
    authorizedSourceCount: number;
  };
  hasXhsAuthorizedSource: boolean;
}) {
  const [jobs, setJobs] = useState(initialJobs);
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<"success" | "warning">("success");
  const [starting, setStarting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [restoringJobId, setRestoringJobId] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const reduce = useReducedMotion();

  const latestCompletedJob = useMemo(
    () => jobs.find((job) => job.activeResult) ?? jobs.find((job) => job.status === "completed"),
    [jobs],
  );
  const recentHistory = useMemo(
    () =>
      jobs
        .filter((job) => job.status === "completed" && job.resultSnapshot)
        .slice(0, 3),
    [jobs],
  );
  const activeJobsExist = jobs.some((job) => job.status === "queued" || job.status === "running");

  async function refreshJobs(silent = false) {
    if (!silent) {
      setRefreshing(true);
      setMessage("");
    }

    try {
      const response = await fetch("/api/agent-build-jobs", {
        method: "GET",
        cache: "no-store",
      });
      const data = (await response.json().catch(() => ({}))) as { jobs?: BuildJob[]; error?: string };
      if (!response.ok) {
        if (!silent) {
          setMessageTone("warning");
          setMessage(data.error || "提取结果刷新失败。");
        }
        return;
      }
      setJobs(data.jobs ?? []);
    } finally {
      if (!silent) {
        setRefreshing(false);
      }
    }
  }

  useEffect(() => {
    if (!activeJobsExist) return undefined;
    const timer = window.setInterval(() => {
      void refreshJobs(true);
    }, 2500);
    return () => window.clearInterval(timer);
  }, [activeJobsExist]);

  async function startExtraction() {
    if (!buildProfile) {
      setMessageTone("warning");
      setMessage("请先完善基础档案，再启动社媒提取。");
      return;
    }

    if (buildProfile.authorizedSourceCount === 0) {
      setMessageTone("warning");
      setMessage("请先在来源授权页保存并授权至少一个 GitHub 或小红书来源。");
      return;
    }

    setStarting(true);
    setMessage("");
    setMessageTone("success");

    try {
      if (hasXhsAuthorizedSource) {
        const verifyResponse = await fetch("/api/xhs/session/verify", {
          method: "POST",
        });
        const verifyData = (await verifyResponse.json().catch(() => ({}))) as {
          ready?: boolean;
          message?: string;
          error?: string;
        };
        if (!verifyData.ready) {
          setMessageTone("warning");
          setMessage(
            verifyData.message ||
              verifyData.error ||
              "尚未检测到有效的小红书登录状态，请先返回来源授权页完成登录校验。",
          );
          return;
        }
      }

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

      if (!response.ok) {
        setMessageTone("warning");
        setMessage(data.error || "提取任务启动失败。");
        return;
      }

      setMessage(data.summary || "提取任务已启动，正在后台抓取 GitHub / 小红书并生成结构化结果。");
      await refreshJobs(true);
    } finally {
      setStarting(false);
    }
  }

  async function restoreHistory(jobId: string) {
    setRestoringJobId(jobId);
    setMessage("");
    setMessageTone("success");

    try {
      const response = await fetch(`/api/agent-build-jobs/${jobId}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          action: "restore_result",
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };

      if (!response.ok) {
        setMessageTone("warning");
        setMessage(data.error || "历史提取结果覆盖失败。");
        return;
      }

      setMessage("已用这次历史提取结果覆盖当前结果。你现在在 Persona、Insights 和发布链路中看到的将是这次版本。");
      await refreshJobs(true);
    } finally {
      setRestoringJobId(null);
    }
  }

  const latestStatus = jobStatusBadge(latestCompletedJob);

  return (
    <div className="space-y-5">
      <StaggerList className="grid gap-4 sm:grid-cols-3">
        <StaggerItem>
          <SummaryStat
            label="当前生效结果"
            value={latestCompletedJob?.activeResult ? "历史覆盖中" : latestCompletedJob ? "最新提取" : "暂无"}
            helper="提取结果会用于构建你的数字分身"
            dotClass={jobStatusDot(latestCompletedJob)}
            running={activeJobsExist}
          />
        </StaggerItem>
        <StaggerItem>
          <SummaryStat
            label="最近成功提取"
            value={latestCompletedJob ? formatTime(latestCompletedJob.completedAt ?? latestCompletedJob.createdAt) : "—"}
            helper="仅保留最近 3 次可恢复结果。"
          />
        </StaggerItem>
        <StaggerItem>
          <SummaryStat
            label="当前授权来源数"
            value={buildProfile?.authorizedSourceCount ?? 0}
            helper="至少一个来源才能启动提取。"
          />
        </StaggerItem>
      </StaggerList>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_360px]">
        <Card>
          <CardHeader>
            <CardTitle>开始提取任务</CardTitle>
            <CardDescription>
              这里仅展示当前生效的一次提取结果。若你想回看或覆盖历史结果，请打开右侧“历史记录”。
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-2 rounded-full border border-border bg-background px-3 py-1 text-sm font-medium">
                <span className={jobStatusDot(latestCompletedJob)} />
                状态：{latestStatus.label}
              </span>
              {latestCompletedJob?.diagnostics?.strategy ? (
                <Badge variant="outline">策略：{latestCompletedJob.diagnostics.strategy}</Badge>
              ) : null}
              {latestCompletedJob?.activeResult ? <Badge variant="success">当前生效结果</Badge> : null}
            </div>

            {activeJobsExist ? (
              <div className="pulse-soft flex items-center gap-2.5 rounded-[var(--radius)] border border-ring/40 bg-accent/40 p-3.5 text-sm">
                <span className="status-dot status-dot--running" />
                <span className="font-medium text-foreground">后台正在抓取并生成结构化结果…</span>
                <span className="text-muted-foreground">结果会自动刷新，无需离开本页。</span>
              </div>
            ) : null}

            <div className="flex flex-wrap gap-3">
              <ParticleButton className="cta-sheen" onClick={() => void startExtraction()} loading={starting}>
                <Sparkles className="h-4 w-4" />
                开始提取
              </ParticleButton>
              <Button variant="outline" onClick={() => void refreshJobs()} loading={refreshing}>
                <RefreshCw className="h-4 w-4" />
                刷新结果
              </Button>
              <Button variant="outline" onClick={() => setShowHistory((value) => !value)}>
                <History className={cn("h-4 w-4 transition-transform", showHistory && "rotate-180")} />
                {showHistory ? "收起历史记录" : "历史记录"}
              </Button>
            </div>

            {!latestCompletedJob ? (
              <EmptyState
                icon={Sparkles}
                title="还没有可展示的提取结果"
                description="请先在来源授权页完成 GitHub / 小红书 授权，然后回到这里点击“开始提取”。"
                action={
                  <Button asChild size="sm" variant="outline">
                    <Link href="/workspace/studio/sources">去完成来源授权</Link>
                  </Button>
                }
              />
            ) : (
              <>
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="rounded-[var(--radius)] border border-border bg-background p-4">
                    <div className="text-sm text-muted-foreground">任务摘要</div>
                    <p className="mt-3 text-sm leading-6 text-foreground">
                      {(latestCompletedJob.summary || latestCompletedJob.error || "暂无任务摘要。").replace("种子建档：已完成一次结构化建档。", "已完成一次构建")}
                    </p>
                  </div>
                  <div className="rounded-[var(--radius)] border border-border bg-background p-4">
                    <div className="text-sm text-muted-foreground">时间信息</div>
                    <div className="mt-3 space-y-2 text-sm text-foreground">
                      <p>创建时间：{formatTime(latestCompletedJob.createdAt)}</p>
                      <p>完成时间：{formatTime(latestCompletedJob.completedAt)}</p>
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="text-sm font-medium">来源结果</div>
                  <StaggerList className="grid gap-3">
                    {(latestCompletedJob.diagnostics?.sourceResults ?? []).map((result) => (
                      <StaggerItem key={`${latestCompletedJob.id}-${result.platform}`}>
                        <div
                          className={cn(
                            "rounded-[var(--radius)] border bg-background p-4 transition-colors",
                            result.status === "collected"
                              ? "border-emerald-300/50 dark:border-emerald-900/70"
                              : "border-amber-300/50 dark:border-amber-900/70",
                          )}
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <div className="font-medium">{result.platform === "github" ? "GitHub" : "小红书"}</div>
                            <Badge variant={diagnosticTone(result.status)}>
                              {result.status === "collected" ? "抓取成功" : "抓取失败"}
                            </Badge>
                            <Badge variant="outline">{result.strategy}</Badge>
                            {result.requiresRelogin ? <Badge variant="warning">需要重新登录</Badge> : null}
                          </div>
                          <p className="mt-3 break-all text-sm leading-6 text-muted-foreground">{result.message}</p>
                          {result.recoverySteps?.length ? (
                            <div className="mt-3 rounded-[var(--radius)] border border-amber-300/50 bg-amber-50/60 p-3 text-sm text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-200">
                              {result.recoveryTitle ? <div className="mb-2 font-medium">{result.recoveryTitle}</div> : null}
                              <div className="space-y-1">
                                {result.recoverySteps.map((step) => (
                                  <p key={step}>{step}</p>
                                ))}
                              </div>
                            </div>
                          ) : null}
                        </div>
                      </StaggerItem>
                    ))}
                  </StaggerList>
                </div>

                {latestCompletedJob.diagnostics?.warnings?.length ? (
                  <StatusBanner tone="warning" title="本次提取提醒">
                    <div className="space-y-1">
                      {latestCompletedJob.diagnostics.warnings.map((warning) => (
                        <p key={warning}>{warning}</p>
                      ))}
                    </div>
                  </StatusBanner>
                ) : null}
              </>
            )}

            {message ? (
              <StatusBanner tone={messageTone === "warning" ? "warning" : "success"}>{message}</StatusBanner>
            ) : null}
          </CardContent>
        </Card>

        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>提取启动条件</CardTitle>
              <CardDescription>启动按钮会先检查这些条件，避免无效抓取</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="rounded-[var(--radius)] border border-border bg-background p-4">
                <div className="flex items-center gap-2 font-medium">
                  {buildProfile?.authorizedSourceCount ? <CheckCircle2 className="h-4 w-4" /> : <Clock3 className="h-4 w-4" />}
                  来源授权
                </div>
                <p className="mt-2 text-sm text-muted-foreground">
                  {`当前已授权 ${buildProfile?.authorizedSourceCount ?? 0} 个来源`}
                </p>
              </div>
              <div className="rounded-[var(--radius)] border border-border bg-background p-4">
                <div className="flex items-center gap-2 font-medium">
                  {hasXhsAuthorizedSource ? <Clock3 className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
                  小红书登录校验
                </div>
                <p className="mt-2 text-sm text-muted-foreground">
                  {hasXhsAuthorizedSource
                    ? "如果你授权了小红书来源，点击开始提取前会自动校验真实 Chrome 登录状态"
                    : "当前未启用小红书来源，无需额外登录校验。"}
                </p>
              </div>
              <Button asChild variant="outline" className="w-full bg-[#051938] text-white hover:bg-[#051938] hover:text-white">
                <Link href="/workspace/studio/sources">返回来源授权页</Link>
              </Button>
            </CardContent>
          </Card>

          <AnimatePresence initial={false}>
            {showHistory ? (
              <motion.div
                animate={{ opacity: 1, height: "auto" }}
                className="overflow-hidden"
                exit={{ opacity: 0, height: 0 }}
                initial={{ opacity: 0, height: 0 }}
                key="history"
                transition={{ duration: reduce ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}
              >
                <Card>
                  <CardHeader>
                    <CardTitle>历史记录</CardTitle>
                    <CardDescription>仅保留最近 3 次可恢复的提取结果。选择某一条后，可直接覆盖当前生效结果。</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {recentHistory.length === 0 ? (
                      <EmptyState icon={History} title="暂无可恢复的历史提取结果" description="完成一次成功提取后，这里会保留最近 3 次结果供回看与覆盖。" />
                    ) : (
                      <StaggerList className="space-y-3">
                        {recentHistory.map((job) => (
                          <StaggerItem key={job.id}>
                            <div className="rounded-[var(--radius)] border border-border bg-background p-4">
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <div>
                                  <div className="font-medium">{job.activeResult ? "当前生效结果" : "历史提取结果"}</div>
                                  <p className="mt-1 text-sm text-muted-foreground">
                                    完成于 {formatTime(job.completedAt ?? job.createdAt)}
                                  </p>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                  {job.activeResult ? <Badge variant="success">生效中</Badge> : null}
                                  <Badge variant="outline">{job.diagnostics?.strategy || "unknown"}</Badge>
                                </div>
                              </div>
                              <p className="mt-3 text-sm leading-6 text-muted-foreground">
                                {job.resultSnapshot?.summary || job.summary || "暂无可展示摘要。"}
                              </p>
                              <div className="mt-3 flex flex-wrap gap-2">
                                {(job.diagnostics?.sourceResults ?? []).map((result) => (
                                  <Badge key={`${job.id}-${result.platform}`} variant={diagnosticTone(result.status)}>
                                    {result.platform === "github" ? "GitHub" : "小红书"} {result.status === "collected" ? "成功" : "失败"}
                                  </Badge>
                                ))}
                              </div>
                              <div className="mt-4">
                                {job.activeResult ? (
                                  <Button disabled variant="outline">
                                    <CheckCircle2 className="h-4 w-4" />
                                    已是当前生效结果
                                  </Button>
                                ) : (
                                  <ConfirmInline
                                    align="start"
                                    busy={restoringJobId === job.id}
                                    confirmLabel="确认覆盖"
                                    description="覆盖后，Persona、Insights 与发布链路都会切换为这次版本。"
                                    onConfirm={() => void restoreHistory(job.id)}
                                    title="用这次历史结果覆盖当前结果？"
                                  >
                                    <Button
                                      className="border-amber-400/60 text-amber-700 hover:bg-amber-50 dark:text-amber-300 dark:hover:bg-amber-950/40"
                                      loading={restoringJobId === job.id}
                                      type="button"
                                      variant="outline"
                                    >
                                      <RotateCcw className="h-4 w-4" />
                                      用这次结果覆盖当前结果
                                    </Button>
                                  </ConfirmInline>
                                )}
                              </div>
                            </div>
                          </StaggerItem>
                        ))}
                      </StaggerList>
                    )}
                  </CardContent>
                </Card>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
