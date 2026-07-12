import Link from "next/link";
import type { Role } from "@/lib/domain";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export function RoleGateCard({
  targetRole,
  title,
  description,
  ctaLabel,
}: {
  targetRole: Role;
  title: string;
  description: string;
  ctaLabel: string;
}) {
  const href = targetRole === "senior" ? "/register?role=senior" : "/register?role=junior";

  return (
    <section className="page-section">
      <Card>
        <CardHeader className="space-y-3">
          <Badge className="w-fit" variant="outline">
            角色限制
          </Badge>
          <div className="space-y-2">
            <CardTitle>{title}</CardTitle>
            <CardDescription>{description}</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="cta-row">
          <Button asChild>
            <Link href={href}>{ctaLabel}</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/login">已有账号，去登录</Link>
          </Button>
        </CardContent>
      </Card>
    </section>
  );
}
