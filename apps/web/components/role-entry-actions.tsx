import Link from "next/link";
import type { Role } from "@/lib/domain";
import { Button, type ButtonProps } from "@/components/ui/button";

export function RoleEntryActions({
  role,
  primaryHref,
  secondaryHref,
  primaryLabel,
  secondaryLabel,
  primaryVariant = "default",
  primaryClassName,
}: {
  role: Role;
  primaryHref: string;
  secondaryHref: string;
  primaryLabel: string;
  secondaryLabel: string;
  primaryVariant?: ButtonProps["variant"];
  primaryClassName?: string;
}) {
  void role;

  return (
    <div className="cta-row">
      <Button asChild className={primaryClassName} variant={primaryVariant}>
        <Link href={primaryHref}>{primaryLabel}</Link>
      </Button>
      <Button asChild variant="outline">
        <Link href={secondaryHref}>{secondaryLabel}</Link>
      </Button>
    </div>
  );
}
