import * as React from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Shared state-feedback vocabulary. Every page previously hand-rolled its own
 * amber/border "message" div; these components unify success / warning / error /
 * info banners, empty states and skeletons so the whole app speaks one visual
 * language. All entrance motion is CSS-based (animate-fade-in) and therefore
 * already respects prefers-reduced-motion via globals.css.
 */

type BannerTone = "success" | "warning" | "error" | "info";

const BANNER_META: Record<BannerTone, { icon: LucideIcon; className: string }> = {
  success: {
    icon: CheckCircle2,
    className:
      "border-emerald-300/70 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200",
  },
  warning: {
    icon: AlertTriangle,
    className:
      "border-amber-300/70 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-200",
  },
  error: {
    icon: AlertCircle,
    className:
      "border-destructive/40 bg-destructive/10 text-destructive dark:border-destructive/50",
  },
  info: {
    icon: Info,
    className: "border-border bg-muted/50 text-muted-foreground",
  },
};

export interface StatusBannerProps extends React.HTMLAttributes<HTMLDivElement> {
  tone?: BannerTone;
  title?: React.ReactNode;
  /** Hide the leading icon (e.g. for compact inline strips). */
  hideIcon?: boolean;
}

export function StatusBanner({
  tone = "info",
  title,
  hideIcon,
  className,
  children,
  ...props
}: StatusBannerProps) {
  const meta = BANNER_META[tone];
  const Icon = meta.icon;
  return (
    <div
      className={cn(
        "animate-fade-in flex items-start gap-2.5 rounded-[var(--radius)] border p-3.5 text-sm leading-6",
        meta.className,
        className,
      )}
      role={tone === "error" || tone === "warning" ? "alert" : "status"}
      {...props}
    >
      {hideIcon ? null : <Icon className="mt-0.5 h-4 w-4 flex-shrink-0" aria-hidden />}
      <div className="min-w-0 flex-1">
        {title ? <div className="font-medium text-current">{title}</div> : null}
        {children ? <div className={cn(title && "mt-1 opacity-90")}>{children}</div> : null}
      </div>
    </div>
  );
}

export interface EmptyStateProps extends React.HTMLAttributes<HTMLDivElement> {
  icon?: LucideIcon;
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Optional call-to-action rendered under the copy. */
  action?: React.ReactNode;
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
  ...props
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "animate-fade-in flex flex-col items-center gap-3 rounded-[var(--radius)] border border-dashed border-border bg-secondary/40 px-6 py-10 text-center",
        className,
      )}
      {...props}
    >
      {Icon ? (
        <span className="flex h-12 w-12 items-center justify-center rounded-full border border-border bg-card text-muted-foreground shadow-sm">
          <Icon className="h-5 w-5" aria-hidden />
        </span>
      ) : null}
      <div className="space-y-1">
        <div className="text-base font-semibold text-foreground">{title}</div>
        {description ? (
          <p className="mx-auto max-w-md text-sm leading-6 text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {action ? <div className="mt-1 flex flex-wrap items-center justify-center gap-2">{action}</div> : null}
    </div>
  );
}

export function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("skeleton-block rounded-[var(--radius)] bg-muted", className)}
      {...props}
    />
  );
}
