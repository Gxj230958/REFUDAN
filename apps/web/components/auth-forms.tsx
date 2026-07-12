"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  AlertTriangle,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  User,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { ParticleButton } from "@/components/ui/particle-button";
import { useAuthScene } from "@/components/auth-mascots";
import { cn } from "@/lib/utils";

type Role = "junior" | "senior";

// --- password strength (signup only) -------------------------------------

interface PasswordStrength {
  score: number;
  missing: string[];
}

function evaluatePassword(password: string): PasswordStrength {
  const checks = {
    length: password.length >= 8,
    upperLower: /[a-z]/.test(password) && /[A-Z]/.test(password),
    number: /\d/.test(password),
    special: /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(password),
  };
  const score = Object.values(checks).filter(Boolean).length;
  const missing: string[] = [];
  if (!checks.length) missing.push("至少 8 位");
  if (!checks.upperLower) missing.push("大小写字母");
  if (!checks.number) missing.push("包含数字");
  if (!checks.special) missing.push("特殊符号");
  return { score, missing };
}

const STRENGTH_META = [
  { label: "太弱", color: "hsl(var(--destructive))" },
  { label: "较弱", color: "#f97316" },
  { label: "一般", color: "#eab308" },
  { label: "良好", color: "#3b82f6" },
  { label: "很强", color: "hsl(var(--primary))" },
];

function PasswordStrengthIndicator({ password }: { password: string }) {
  const { score, missing } = evaluatePassword(password);
  if (!password) return null;
  const meta = STRENGTH_META[Math.max(0, score - 1)] ?? STRENGTH_META[0];

  return (
    <div className="animate-fade-in mt-2 space-y-2">
      <div className="flex items-center gap-2">
        <div className="strength-track">
          <div className="strength-fill" style={{ width: `${(score / 4) * 100}%`, background: meta.color }} />
        </div>
        <span className="min-w-[42px] text-xs text-muted-foreground">{meta.label}</span>
      </div>
      {missing.length > 0 ? (
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          {missing.map((item) => (
            <span className="flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400" key={item}>
              <AlertTriangle className="h-3 w-3" />
              {item}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p className="mt-1 flex items-center gap-1 text-xs text-destructive" id={id}>
      <AlertTriangle className="h-3 w-3" />
      {message}
    </p>
  );
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// --- Login ---------------------------------------------------------------

export function LoginForm() {
  const router = useRouter();
  const scene = useAuthScene();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [touched, setTouched] = useState<Record<string, boolean>>({});

  const emailError = touched.email && !EMAIL_RE.test(email) ? "请输入有效的邮箱地址" : undefined;
  const passwordError = touched.password && password.length < 8 ? "密码至少 8 位" : undefined;

  function togglePassword() {
    const next = !showPassword;
    setShowPassword(next);
    scene?.setPasswordVisible(next);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setTouched({ email: true, password: true });
    if (!EMAIL_RE.test(email) || password.length < 8) return;

    setSubmitting(true);
    setMessage("");
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string; redirectTo?: string };
      if (!response.ok) {
        setMessage(data.error || "登录失败，请稍后再试。");
        return;
      }
      router.push(data.redirectTo || "/workspace");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="animate-slide-up">
      <div className="mb-8">
        <span className="auth-panel__eyebrow text-xs font-bold uppercase tracking-[0.16em] text-muted-foreground">
          账户登录
        </span>
        <h2 className="mt-2 text-3xl font-extrabold tracking-tight">登录你的账号</h2>
        <p className="mt-2 text-sm leading-7 text-muted-foreground">
          回到你的 REFUDAN 工作台，继续构建数字分身、路径匹配与 A2A 预沟通。
        </p>
      </div>

      <form className="space-y-4" onSubmit={handleSubmit} noValidate>
        <div>
          <label className="mb-1.5 block text-sm font-semibold" htmlFor="login-email">邮箱</label>
          <div className="auth-field">
            <span className="auth-field-icon"><Mail className="h-5 w-5" /></span>
            <input
              aria-invalid={Boolean(emailError)}
              className="auth-input"
              data-invalid={Boolean(emailError)}
              id="login-email"
              onBlur={() => {
                setTouched((prev) => ({ ...prev, email: true }));
                scene?.setActiveField(null);
              }}
              onChange={(event) => setEmail(event.target.value)}
              onFocus={() => scene?.setActiveField("text")}
              placeholder="you@fudan.edu.cn"
              type="email"
              value={email}
            />
          </div>
          <FieldError id="login-email-error" message={emailError} />
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-semibold" htmlFor="login-password">密码</label>
          <div className="auth-field">
            <span className="auth-field-icon"><Lock className="h-5 w-5" /></span>
            <input
              aria-invalid={Boolean(passwordError)}
              className="auth-input"
              data-invalid={Boolean(passwordError)}
              id="login-password"
              onBlur={() => {
                setTouched((prev) => ({ ...prev, password: true }));
                scene?.setActiveField(null);
              }}
              onChange={(event) => setPassword(event.target.value)}
              onFocus={() => scene?.setActiveField("password")}
              placeholder="请输入密码"
              type={showPassword ? "text" : "password"}
              value={password}
            />
            <button
              aria-label={showPassword ? "隐藏密码" : "显示密码"}
              className="auth-field-trailing"
              onClick={togglePassword}
              onMouseDown={(event) => event.preventDefault()}
              type="button"
            >
              {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
            </button>
          </div>
          <FieldError id="login-password-error" message={passwordError} />
        </div>

        <div className="flex items-center justify-between pt-1 text-sm">
          <label className="flex cursor-pointer items-center gap-2 text-muted-foreground">
            <input className="h-4 w-4 rounded border-input" type="checkbox" name="remember" />
            30 天内记住我
          </label>
          <Link className="font-semibold text-primary hover:text-primary/80" href="/register?role=junior">
            需要帮助？
          </Link>
        </div>

        <ParticleButton className="w-full rounded-full" disabled={submitting} size="lg" type="submit">
          {submitting ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" />
              登录中...
            </>
          ) : (
            "登录"
          )}
        </ParticleButton>

        {message ? (
          <div className="animate-fade-in flex items-center gap-2 rounded-[var(--radius)] border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
            <AlertTriangle className="h-4 w-4" />
            {message}
          </div>
        ) : null}
      </form>

      <p className="mt-6 text-center text-sm text-muted-foreground">
        还没有账号？{" "}
        <Link className="font-semibold text-primary hover:text-primary/80" href="/register?role=junior">
          注册学弟
        </Link>{" "}
        或{" "}
        <Link className="font-semibold text-primary hover:text-primary/80" href="/register?role=senior">
          注册学长
        </Link>
      </p>
    </div>
  );
}

// --- Register ------------------------------------------------------------

export function RegisterForm({ initialRole }: { initialRole: Role }) {
  const router = useRouter();
  const scene = useAuthScene();
  const [role, setRole] = useState<Role>(initialRole);
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [touched, setTouched] = useState<Record<string, boolean>>({});

  const nameError = touched.displayName && !displayName.trim() ? "请填写显示名称" : undefined;
  const emailError = touched.email && !EMAIL_RE.test(email) ? "请输入有效的邮箱地址" : undefined;
  const passwordError = touched.password && password.length < 8 ? "密码至少 8 位" : undefined;

  function togglePassword() {
    const next = !showPassword;
    setShowPassword(next);
    scene?.setPasswordVisible(next);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setTouched({ displayName: true, email: true, password: true });
    if (!displayName.trim() || !EMAIL_RE.test(email) || password.length < 8) return;

    setSubmitting(true);
    setMessage("");
    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, displayName, role }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string; redirectTo?: string };
      if (!response.ok) {
        setMessage(data.error || "注册失败，请稍后再试。");
        return;
      }
      router.push(data.redirectTo || "/workspace/studio/profile");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="animate-slide-up">
      <div className="mb-6">
        <span className="auth-panel__eyebrow text-xs font-bold uppercase tracking-[0.16em] text-muted-foreground">
          新用户注册
        </span>
        <h2 className="mt-2 text-3xl font-extrabold tracking-tight">创建新账号</h2>
        <p className="mt-2 text-sm leading-7 text-muted-foreground">注册后角色不可更改，请谨慎选择。</p>
      </div>

      <div className="auth-tabs mb-5" role="tablist">
        <button
          aria-selected={role === "junior"}
          className="auth-tab"
          data-active={role === "junior"}
          onClick={() => setRole("junior")}
          role="tab"
          type="button"
        >
          学弟
        </button>
        <button
          aria-selected={role === "senior"}
          className="auth-tab"
          data-active={role === "senior"}
          onClick={() => setRole("senior")}
          role="tab"
          type="button"
        >
          学长
        </button>
      </div>

      <form className="animate-slide-in-right space-y-4" key={role} onSubmit={handleSubmit} noValidate>
        <div className="flex justify-center">
          <Badge variant={role === "senior" ? "warning" : "default"}>
            {role === "senior" ? "学长注册 · 分享经验" : "学弟注册 · 寻找路径"}
          </Badge>
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-semibold" htmlFor="reg-name">显示名称</label>
          <div className="auth-field">
            <span className="auth-field-icon"><User className="h-5 w-5" /></span>
            <input
              aria-invalid={Boolean(nameError)}
              className="auth-input"
              data-invalid={Boolean(nameError)}
              id="reg-name"
              onBlur={() => {
                setTouched((prev) => ({ ...prev, displayName: true }));
                scene?.setActiveField(null);
              }}
              onChange={(event) => setDisplayName(event.target.value)}
              onFocus={() => scene?.setActiveField("text")}
              placeholder="例如：李华 / 陈思睿"
              type="text"
              value={displayName}
            />
          </div>
          <FieldError id="reg-name-error" message={nameError} />
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-semibold" htmlFor="reg-email">邮箱</label>
          <div className="auth-field">
            <span className="auth-field-icon"><Mail className="h-5 w-5" /></span>
            <input
              aria-invalid={Boolean(emailError)}
              className="auth-input"
              data-invalid={Boolean(emailError)}
              id="reg-email"
              onBlur={() => {
                setTouched((prev) => ({ ...prev, email: true }));
                scene?.setActiveField(null);
              }}
              onChange={(event) => setEmail(event.target.value)}
              onFocus={() => scene?.setActiveField("text")}
              placeholder="you@fudan.edu.cn"
              type="email"
              value={email}
            />
          </div>
          <FieldError id="reg-email-error" message={emailError} />
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-semibold" htmlFor="reg-password">密码</label>
          <div className="auth-field">
            <span className="auth-field-icon"><Lock className="h-5 w-5" /></span>
            <input
              aria-invalid={Boolean(passwordError)}
              className="auth-input"
              data-invalid={Boolean(passwordError)}
              id="reg-password"
              minLength={8}
              onBlur={() => {
                setTouched((prev) => ({ ...prev, password: true }));
                scene?.setActiveField(null);
              }}
              onChange={(event) => setPassword(event.target.value)}
              onFocus={() => scene?.setActiveField("password")}
              placeholder="至少 8 位字符"
              type={showPassword ? "text" : "password"}
              value={password}
            />
            <button
              aria-label={showPassword ? "隐藏密码" : "显示密码"}
              className="auth-field-trailing"
              onClick={togglePassword}
              onMouseDown={(event) => event.preventDefault()}
              type="button"
            >
              {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
            </button>
          </div>
          <FieldError id="reg-password-error" message={passwordError} />
          <PasswordStrengthIndicator password={password} />
        </div>

        <div className="auth-form__tips rounded-[var(--radius)] border border-border bg-accent/60 p-3 text-xs leading-6 text-muted-foreground">
          <strong className="text-foreground">密码规则：</strong>至少 8 位，并且至少包含字母、数字、符号中的两类。
        </div>

        <ParticleButton
          className={cn("w-full rounded-full", role === "senior" && "bg-amber-500 text-white hover:bg-amber-500")}
          disabled={submitting}
          size="lg"
          type="submit"
        >
          {submitting ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" />
              创建中...
            </>
          ) : (
            "注册"
          )}
        </ParticleButton>

        {message ? (
          <div className="animate-fade-in flex items-center gap-2 rounded-[var(--radius)] border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
            <AlertTriangle className="h-4 w-4" />
            {message}
          </div>
        ) : null}
      </form>

      <p className="mt-6 text-center text-sm text-muted-foreground">
        已有账号？{" "}
        <Link className="font-semibold text-primary hover:text-primary/80" href="/login">
          返回登录
        </Link>
      </p>
    </div>
  );
}
