import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function WorkspacePage({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className="page-section">
      <div className={cn("page-stack", className)}>{children}</div>
    </section>
  );
}

export function WorkspaceHero({
  eyebrow,
  title,
  description,
  meta,
  actions,
  asideTitle,
  asideDescription,
  asideContent,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  meta?: ReactNode;
  actions?: ReactNode;
  asideTitle?: string;
  asideDescription?: string;
  asideContent?: ReactNode;
}) {
  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_360px]">
      <Card>
        <CardContent className="space-y-5 p-8">
          {eyebrow ? (
            <Badge className="w-fit" variant="outline">
              {eyebrow}
            </Badge>
          ) : null}
          <div className="space-y-3">
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
            {description ? (
              <p className="max-w-3xl text-sm leading-7 text-muted-foreground sm:text-base">{description}</p>
            ) : null}
          </div>
          {meta ? <div className="flex flex-wrap gap-2">{meta}</div> : null}
          {actions ? <div className="cta-row">{actions}</div> : null}
        </CardContent>
      </Card>

      {asideContent ? (
        <Card>
          {asideTitle || asideDescription ? (
            <CardHeader>
              {asideTitle ? <CardTitle>{asideTitle}</CardTitle> : null}
              {asideDescription ? <CardDescription>{asideDescription}</CardDescription> : null}
            </CardHeader>
          ) : null}
          <CardContent className={cn("space-y-4", asideTitle || asideDescription ? undefined : "pt-6")}>
            {asideContent}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

export function WorkspaceMetricGrid({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={cn("grid gap-5 sm:grid-cols-2 xl:grid-cols-4", className)}>{children}</div>;
}

export function WorkspaceMetricCard({
  label,
  value,
  helper,
  footer,
}: {
  label: string;
  value: ReactNode;
  helper?: string;
  footer?: ReactNode;
}) {
  return (
    <Card>
      <CardContent className="space-y-3 p-6">
        <div className="text-sm text-muted-foreground">{label}</div>
        <div className="text-2xl font-semibold tracking-tight">{value}</div>
        {helper ? <p className="text-sm leading-6 text-muted-foreground">{helper}</p> : null}
        {footer ? <div className="flex flex-wrap gap-2">{footer}</div> : null}
      </CardContent>
    </Card>
  );
}

export function WorkspaceSectionHeading({
  title,
  description,
  actions,
  className,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3 md:flex-row md:items-end md:justify-between",
        className,
      )}
    >
      <div className="space-y-2">
        <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
        {description ? <p className="text-sm leading-6 text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="cta-row">{actions}</div> : null}
    </div>
  );
}
