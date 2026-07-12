"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusBanner } from "@/components/ui/feedback";

export function AgentRegenerateButton({
  buildInput,
}: {
  buildInput: { school: string; major: string; goal: string; targetVision: string };
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [tone, setTone] = useState<"success" | "warning">("success");
  const reduce = useReducedMotion();

  async function regenerate() {
    setSubmitting(true);
    setMessage("");
    try {
      const response = await fetch("/api/agent-build-jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rebuildFromVault: true, ...buildInput }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (response.ok) {
        setTone("success");
        setMessage("已发起重新生成，Agent 将基于当前来源重新构建。");
        setConfirming(false);
        router.push("/workspace/studio/builds");
        router.refresh();
      } else {
        setTone("warning");
        setMessage(data.error || "重新生成失败，请稍后重试。");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-2">
      <AnimatePresence initial={false} mode="wait">
        {confirming ? (
          <motion.div
            animate={{ opacity: 1, height: "auto" }}
            className="overflow-hidden"
            exit={{ opacity: 0, height: 0 }}
            initial={{ opacity: 0, height: reduce ? "auto" : 0 }}
            key="confirm"
            transition={{ duration: reduce ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
          >
            <div className="space-y-3 rounded-[var(--radius)] border border-amber-300/60 bg-amber-50/60 p-4 dark:border-amber-900/70 dark:bg-amber-950/30">
              <p className="text-sm leading-6 text-amber-800 dark:text-amber-200">
                重新生成会基于当前授权来源重跑抓取与 AI 生成，覆盖现有 Agent 内容。确定继续？
              </p>
              <div className="flex gap-2">
                <Button loading={submitting} onClick={() => void regenerate()} type="button">
                  {submitting ? "正在基于当前来源重构建…" : "确认重新生成"}
                </Button>
                <Button disabled={submitting} onClick={() => setConfirming(false)} type="button" variant="ghost">
                  取消
                </Button>
              </div>
            </div>
          </motion.div>
        ) : (
          <motion.div
            animate={{ opacity: 1 }}
            initial={{ opacity: reduce ? 1 : 0 }}
            key="trigger"
            transition={{ duration: 0.18 }}
          >
            <Button onClick={() => setConfirming(true)} type="button" variant="outline">
              <RefreshCw className="h-4 w-4" />
              重新生成 Agent
            </Button>
          </motion.div>
        )}
      </AnimatePresence>
      {message ? <StatusBanner tone={tone === "warning" ? "warning" : "success"}>{message}</StatusBanner> : null}
    </div>
  );
}
