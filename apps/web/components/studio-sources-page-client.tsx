"use client";

import { useState } from "react";
import { CheckCircle2, ExternalLink, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StatusBanner } from "@/components/ui/feedback";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import {
  COLLECTION_CONSENT_SCOPE,
  COLLECTION_CONSENT_SUMMARY,
  CURRENT_COLLECTION_CONSENT_VERSION,
} from "@/lib/consent";
import type { SourceAccount, SourceVaultSnapshot } from "@/lib/domain";

type XhsState = "idle" | "opening" | "verifying" | "ready" | "needs_login" | "error";

function sourceByPlatform(sourceAccounts: SourceAccount[], platform: SourceAccount["platform"]) {
  return sourceAccounts.find((item) => item.platform === platform);
}

function xhsLabel(state: XhsState) {
  switch (state) {
    case "opening":
      return "正在打开登录页";
    case "verifying":
      return "正在校验";
    case "ready":
      return "已通过校验";
    case "needs_login":
      return "等待登录";
    case "error":
      return "校验失败";
    default:
      return "尚未开始";
  }
}

function xhsDotClass(state: XhsState) {
  if (state === "ready") return "status-dot status-dot--success";
  if (state === "opening" || state === "verifying") return "status-dot status-dot--running";
  if (state === "needs_login" || state === "error") return "status-dot status-dot--warning";
  return "status-dot status-dot--idle";
}

/** Two-step progress for the xiaohongshu login → verify flow. */
const XHS_STEPS = [
  { key: "open", label: "打开登录页" },
  { key: "verify", label: "校验登录状态" },
] as const;

function xhsStepStatus(state: XhsState, step: "open" | "verify"): "done" | "active" | "todo" {
  if (step === "open") {
    if (state === "opening") return "active";
    if (state === "idle") return "todo";
    return "done";
  }
  if (state === "verifying") return "active";
  if (state === "ready") return "done";
  if (state === "needs_login" || state === "error") return "active";
  return "todo";
}

export function StudioSourcesPageClient({
  sourceAccounts,
}: {
  sourceAccounts: SourceAccount[];
  snapshot?: SourceVaultSnapshot | null;
}) {
  const githubSource = sourceByPlatform(sourceAccounts, "github");
  const xhsSource = sourceByPlatform(sourceAccounts, "xiaohongshu");
  const [githubUrl, setGithubUrl] = useState(githubSource?.url ?? "");
  const [xhsUrl, setXhsUrl] = useState(xhsSource?.url ?? "");
  const [githubConsent, setGithubConsent] = useState(Boolean(githubSource?.consentGranted && githubSource.url.trim()));
  const [xhsConsent, setXhsConsent] = useState(Boolean(xhsSource?.consentGranted && xhsSource.url.trim()));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<"success" | "warning">("success");
  const [xhsState, setXhsState] = useState<XhsState>("idle");
  const [xhsMessage, setXhsMessage] = useState("");
  const [xhsSummary, setXhsSummary] = useState("");

  async function saveSources() {
    setSaving(true);
    setMessage("");

    try {
      const response = await fetch("/api/agent-sources", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          githubUrl,
          xhsUrl,
          githubConsent,
          xhsConsent,
          consentVersion: CURRENT_COLLECTION_CONSENT_VERSION,
          consentRecordedAt: new Date().toISOString(),
        }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };

      if (!response.ok) {
        setMessageTone("warning");
        setMessage(data.error || "来源保存失败，请检查 URL 和授权勾选。");
        setSaving(false);
        return;
      }

      setMessageTone("success");
      setMessage("来源授权已保存，可用于后续构建。后续提取任务会直接复用这里的 URL。");
      // Keep the success state visible briefly before refreshing to reflect the saved vault.
      window.setTimeout(() => window.location.reload(), 900);
    } catch (error) {
      setMessageTone("warning");
      setMessage(error instanceof Error ? error.message : "来源保存失败，请稍后再试。");
      setSaving(false);
    }
  }

  async function runXhsAction(action: "open" | "verify") {
    const nextState: XhsState = action === "open" ? "opening" : "verifying";
    setXhsState(nextState);
    setXhsMessage("");
    setXhsSummary("");

    try {
      const response = await fetch(
        action === "open" ? "/api/xhs/session/open" : "/api/xhs/session/verify",
        {
          method: "POST",
        },
      );
      const data = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        ready?: boolean;
        message?: string;
        loginSummary?: string;
        error?: string;
      };

      const ready = Boolean(data.ready);
      setXhsState(ready ? "ready" : response.ok ? "needs_login" : "error");
      setXhsMessage(
        data.message ||
          data.error ||
          (ready ? "小红书登录已校验通过，现在可以进入提取。" : "尚未检测到有效登录，请先在真实 Chrome 中完成登录。"),
      );
      setXhsSummary(data.loginSummary || "");
    } catch (error) {
      setXhsState("error");
      setXhsMessage(error instanceof Error ? error.message : "小红书登录校验失败。");
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_360px]">
        <Card>
          <CardHeader>
            <CardTitle>来源授权</CardTitle>
            <CardDescription>
              这里只保存你主动提交并明确授权的平台链接。后续构建任务会直接从这里读取，不需要每次重复填写。
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <Tabs defaultValue="github" className="space-y-5">
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="github">GitHub</TabsTrigger>
                <TabsTrigger value="xiaohongshu">小红书</TabsTrigger>
              </TabsList>
              <TabsContent value="github" className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="github-url">GitHub 主页 URL</Label>
                  <Input
                    id="github-url"
                    placeholder="https://github.com/your-account"
                    value={githubUrl}
                    onChange={(event) => setGithubUrl(event.target.value)}
                  />
                </div>
                <label
                  className={cn(
                    "flex cursor-pointer items-start gap-3 rounded-[var(--radius)] border p-4 transition-all duration-150 hover:border-ring/40",
                    githubConsent ? "border-ring/50 bg-accent/50 shadow-sm" : "border-border bg-background",
                  )}
                >
                  <input
                    checked={githubConsent}
                    className="mt-1 h-4 w-4 rounded border-border accent-[hsl(var(--primary))]"
                    onChange={(event) => setGithubConsent(event.target.checked)}
                    type="checkbox"
                  />
                  <div className="space-y-2">
                    <div className="font-medium">授权 REFUDAN 抓取 GitHub 公开资料</div>
                    <p className="text-sm leading-6 text-muted-foreground">
                      仅抓取你提交的公开 profile、README、置顶仓库与近期公开 activity，不会主动扩展到其他账号。
                    </p>
                  </div>
                </label>
              </TabsContent>
              <TabsContent value="xiaohongshu" className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="xhs-url">小红书主页 URL</Label>
                  <Input
                    id="xhs-url"
                    placeholder="建议粘贴小红书 App 复制出的完整分享链接"
                    value={xhsUrl}
                    onChange={(event) => setXhsUrl(event.target.value)}
                  />
                </div>
                <label
                  className={cn(
                    "flex cursor-pointer items-start gap-3 rounded-[var(--radius)] border p-4 transition-all duration-150 hover:border-ring/40",
                    xhsConsent ? "border-ring/50 bg-accent/50 shadow-sm" : "border-border bg-background",
                  )}
                >
                  <input
                    checked={xhsConsent}
                    className="mt-1 h-4 w-4 rounded border-border accent-[hsl(var(--primary))]"
                    onChange={(event) => setXhsConsent(event.target.checked)}
                    type="checkbox"
                  />
                  <div className="space-y-2">
                    <div className="font-medium">授权 REFUDAN 使用真实 Chrome + CDP 抓取小红书主页</div>
                    <p className="text-sm leading-6 text-muted-foreground">
                      仅在你本人已登录的小红书会话中抓取你授权的主页内容，不做站外扩展。
                    </p>
                  </div>
                </label>
              </TabsContent>
            </Tabs>

            <div className="rounded-[var(--radius)] border border-border bg-muted/40 p-4">
              <div className="flex items-start gap-3">
                <ShieldCheck className="mt-0.5 h-4 w-4 text-muted-foreground" />
                <div className="space-y-2">
                  <div className="font-medium">显式授权说明</div>
                  <p className="text-sm leading-6 text-muted-foreground">{COLLECTION_CONSENT_SUMMARY}</p>
                  <div className="space-y-1 text-sm text-muted-foreground">
                    {COLLECTION_CONSENT_SCOPE.map((item) => (
                      <p key={item}>{item}</p>
                    ))}
                    <p>授权版本：{CURRENT_COLLECTION_CONSENT_VERSION}</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              <Button onClick={() => void saveSources()} loading={saving} variant="outline">
                保存来源授权
              </Button>
            </div>

            {message ? (
              <StatusBanner tone={messageTone === "warning" ? "warning" : "success"}>{message}</StatusBanner>
            ) : null}
          </CardContent>
        </Card>

        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>小红书登录 / 校验</CardTitle>
              <CardDescription>
                先打开真实 Chrome 的小红书页面完成登录，再回到这里点击校验。通过后，构建任务才会真正发起抓取。
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-2 rounded-full border border-border bg-background px-3 py-1 text-sm font-medium">
                  <span className={xhsDotClass(xhsState)} />
                  状态：{xhsLabel(xhsState)}
                </span>
                <Badge variant="outline">{xhsUrl.trim() ? "已填写主页 URL" : "尚未填写主页 URL"}</Badge>
                <Badge variant="outline">{xhsConsent ? "已授权抓取" : "尚未授权抓取"}</Badge>
              </div>

              <ol className="grid gap-2">
                {XHS_STEPS.map((step, index) => {
                  const status = xhsStepStatus(xhsState, step.key);
                  return (
                    <li
                      key={step.key}
                      className={cn(
                        "flex items-center gap-3 rounded-[var(--radius)] border px-3 py-2.5 text-sm transition-all duration-200",
                        status === "done" && "border-emerald-300/60 bg-emerald-50/60 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200",
                        status === "active" && "border-ring/50 bg-accent/50 text-foreground",
                        status === "todo" && "border-border bg-background text-muted-foreground",
                      )}
                    >
                      <span
                        className={cn(
                          "flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full text-xs font-semibold",
                          status === "done" ? "bg-emerald-500 text-white" : status === "active" ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground",
                        )}
                      >
                        {status === "done" ? <CheckCircle2 className="h-3.5 w-3.5" /> : index + 1}
                      </span>
                      <span className="leading-5">
                        {index === 0
                          ? "点击“打开小红书登录页”，在真实 Chrome 中完成登录。"
                          : "返回本页点击“已登录，开始校验”。"}
                      </span>
                    </li>
                  );
                })}
                <li className="px-1 pt-0.5 text-xs text-muted-foreground">
                  建议优先使用从小红书 App 复制的完整分享链接，以便携带更完整的访问参数。
                </li>
              </ol>

              <div className="flex flex-wrap gap-3">
                <Button
                  loading={xhsState === "opening"}
                  disabled={xhsState === "verifying"}
                  variant="outline"
                  onClick={() => void runXhsAction("open")}
                >
                  <ExternalLink className="h-4 w-4" />
                  打开小红书登录页
                </Button>
                <Button
                  variant="outline"
                  loading={xhsState === "verifying"}
                  disabled={xhsState === "opening"}
                  onClick={() => void runXhsAction("verify")}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  已登录，点击此处校验登陆状态
                </Button>
              </div>

              {xhsState === "ready" ? (
                <StatusBanner tone="success" title="小红书登录已校验通过">
                  现在可以进入构建任务发起提取。{xhsSummary ? <span className="mt-1 block text-xs opacity-90">{xhsSummary}</span> : null}
                </StatusBanner>
              ) : xhsMessage ? (
                <StatusBanner tone={xhsState === "error" ? "error" : xhsState === "needs_login" ? "warning" : "info"}>
                  {xhsMessage}
                  {xhsSummary ? <span className="mt-1 block text-xs opacity-90">{xhsSummary}</span> : null}
                </StatusBanner>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
