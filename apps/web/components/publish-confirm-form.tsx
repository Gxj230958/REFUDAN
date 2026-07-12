"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusBanner } from "@/components/ui/feedback";
import { StaggerItem, StaggerList } from "@/components/ui/reveal";
import { cn } from "@/lib/utils";

type Tier = "public" | "handshake" | "handoff_only";

const TIERS: Array<{ value: Tier; title: string; desc: string }> = [
  { value: "public", title: "公开层", desc: "仅展示能力标签与脱敏路径，不含具体经历细节。" },
  { value: "handshake", title: "握手层", desc: "握手后可看到脱敏经历与证据，适合 A2A 预沟通。" },
  { value: "handoff_only", title: "引荐后解锁", desc: "仅在学长批准真人引荐后，开放完整信息与联系方式。" },
];

export function PublishConfirmForm({ initialTier }: { initialTier: Tier }) {
  const router = useRouter();
  const [tier, setTier] = useState<Tier>(initialTier);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  async function confirm() {
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch("/api/agent-profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ privacyTier: tier, publishAction: "publish" }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (response.ok) {
        setDone(true);
        // Let the success state land before navigating to the agent page.
        window.setTimeout(() => {
          router.push("/workspace/studio/agent");
          router.refresh();
        }, 700);
      } else {
        setError(data.error || "确认生成失败，请稍后重试。");
        setSubmitting(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "确认生成失败，请稍后重试。");
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <StaggerList className="grid gap-3">
        {TIERS.map((item) => {
          const selected = tier === item.value;
          return (
            <StaggerItem key={item.value}>
              <label
                className={cn(
                  "flex cursor-pointer items-start gap-3 rounded-[var(--radius)] border p-4 outline-none transition-all duration-200 hover:border-ring/50 focus-within:ring-2 focus-within:ring-ring/35",
                  selected
                    ? "border-primary bg-accent shadow-sm ring-2 ring-ring/25"
                    : "border-border hover:-translate-y-px",
                )}
              >
                <input
                  checked={selected}
                  className="sr-only"
                  name="privacyTier"
                  onChange={() => setTier(item.value)}
                  type="radio"
                  value={item.value}
                />
                <span
                  className={cn(
                    "mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full border transition-colors",
                    selected ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background",
                  )}
                >
                  {selected ? <Check className="h-3.5 w-3.5" /> : null}
                </span>
                <div>
                  <div className="font-medium">{item.title}</div>
                  <p className="mt-1 text-sm leading-6 text-muted-foreground">{item.desc}</p>
                </div>
              </label>
            </StaggerItem>
          );
        })}
      </StaggerList>
      <Button
        className="cta-sheen"
        disabled={done}
        loading={submitting && !done}
        onClick={() => void confirm()}
        size="lg"
        type="button"
      >
        <ShieldCheck className="h-4 w-4" />
        {done ? "已发布，正在跳转…" : "确认生成 Agent"}
      </Button>
      {done ? (
        <StatusBanner tone="success" title="发布成功">
          隐私层级已设置为「{TIERS.find((t) => t.value === tier)?.title}」，正在进入 Agent 管理页…
        </StatusBanner>
      ) : null}
      {error ? <StatusBanner tone="error">{error}</StatusBanner> : null}
    </div>
  );
}
