"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { StatusBanner } from "@/components/ui/feedback";

export function ProfileBasicsForm({
  initialDisplayName,
  initialEmail,
  initialSchool,
  initialMajor,
  initialGraduationYear,
  initialTargetVision,
  initialRole,
}: {
  initialDisplayName: string;
  initialEmail: string;
  initialSchool: string;
  initialMajor: string;
  initialGraduationYear: number;
  initialTargetVision: string;
  initialRole: "admin" | "junior" | "senior";
}) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [message, setMessage] = useState("");
  const [tone, setTone] = useState<"success" | "warning">("success");

  async function handleSubmit(formData: FormData) {
    setSubmitting(true);
    setMessage("");

    try {
      const response = await fetch("/api/agent-profile", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          displayName: String(formData.get("displayName") || ""),
          email: String(formData.get("email") || ""),
          school: String(formData.get("school") || ""),
          major: String(formData.get("major") || ""),
          graduationYear: Number(formData.get("graduationYear") || 0),
          targetVision: String(formData.get("targetVision") || ""),
        }),
      });

      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setTone("warning");
        setMessage(data.error || "保存失败，请稍后重试。");
        setSubmitting(false);
        return;
      }

      setTone("success");
      setDone(true);
      setMessage("基础档案已保存，正在进入来源授权…");
      // Keep the success state on screen briefly before navigating on.
      window.setTimeout(() => router.push("/workspace/studio/sources"), 700);
    } catch (error) {
      setTone("warning");
      setMessage(error instanceof Error ? error.message : "保存失败，请稍后重试。");
      setSubmitting(false);
    }
  }

  return (
    <form action={handleSubmit} className="page-stack">
      <div className="form-grid">
        <div className="form-field">
          <Label htmlFor="displayName">显示名称</Label>
          <Input defaultValue={initialDisplayName} id="displayName" name="displayName" />
        </div>
        <div className="form-field">
          <Label htmlFor="email">邮箱</Label>
          <Input defaultValue={initialEmail} id="email" name="email" type="email" />
        </div>
        <div className="form-field">
          <Label htmlFor="school">学校</Label>
          <Input defaultValue={initialSchool} id="school" name="school" placeholder="例如：复旦大学" />
        </div>
        <div className="form-field">
          <Label htmlFor="major">专业</Label>
          <Input defaultValue={initialMajor} id="major" name="major" placeholder="例如：数学与应用数学" />
        </div>
        <div className="form-field">
          <Label htmlFor="graduationYear">毕业年份</Label>
          <Input defaultValue={initialGraduationYear || ""} id="graduationYear" name="graduationYear" type="number" />
        </div>
        <div className="form-field">
          <Label>当前角色</Label>
          <div className="rounded-[var(--radius)] border border-border bg-secondary px-3 py-2 text-sm text-muted-foreground">
            {initialRole === "admin" ? "管理员" : initialRole === "senior" ? "学长" : "学弟/学妹"}，注册后不可切换
          </div>
        </div>
        <div className="form-field form-full">
          <Label htmlFor="targetVision">3-5 年目标愿景</Label>
          <Textarea
            defaultValue={initialTargetVision}
            id="targetVision"
            name="targetVision"
            placeholder="例如：3 年内形成可迁移的 AI + 数理建模路径"
          />
        </div>
      </div>
      <div className="cta-row">
        <Button disabled={done} loading={submitting && !done} type="submit">
          保存并进入来源授权
        </Button>
      </div>
      {message ? (
        <StatusBanner tone={tone === "warning" ? "warning" : "success"}>{message}</StatusBanner>
      ) : null}
    </form>
  );
}
