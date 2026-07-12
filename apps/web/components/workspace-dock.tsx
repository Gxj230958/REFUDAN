"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Bot,
  Home,
  ShieldCheck,
  Sparkles,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Dock, DockIcon, DockItem, DockLabel } from "@/components/ui/dock";
import { isNavItemActive, type NavItem } from "@/lib/navigation";
import type { Role } from "@/lib/domain";

type DockNavItem = NavItem & { icon: LucideIcon };

const dockNavItems: DockNavItem[] = [
  {
    href: "/workspace",
    label: "首页",
    icon: Home,
    exactMatch: true,
    matchPrefixes: ["/workspace"],
    roles: ["junior", "senior"],
  },
  {
    href: "/workspace/studio",
    label: "Agent Studio",
    icon: Bot,
    matchPrefixes: ["/workspace/studio"],
    roles: ["junior", "senior"],
  },
  {
    href: "/workspace/plaza",
    label: "Agent 广场",
    icon: Sparkles,
    matchPrefixes: ["/workspace/plaza"],
    roles: ["junior"],
  },
  {
    href: "/workspace/a2a",
    label: "A2A 中心",
    icon: Users,
    matchPrefixes: ["/workspace/a2a"],
    roles: ["junior", "senior"],
  },
  {
    href: "/workspace/admin/school-metrics",
    label: "学校统计",
    icon: BarChart3,
    matchPrefixes: ["/workspace/admin/school-metrics"],
    roles: ["admin"],
  },
  {
    href: "/workspace/admin/audit-center",
    label: "审计中心",
    icon: ShieldCheck,
    matchPrefixes: ["/workspace/admin/audit-center"],
    roles: ["admin"],
  },
];

export function WorkspaceDock({ role }: { role: Role }) {
  const pathname = usePathname();
  const items = dockNavItems.filter((item) => !item.roles || item.roles.includes(role));

  return (
    <div className="dock-viewport">
      <Dock>
        {items.map((item) => {
          const Icon = item.icon;
          const active = isNavItemActive(pathname, item);
          return (
            <Link aria-label={item.label} href={item.href} key={item.href} prefetch={false}>
              <DockItem active={active} ariaLabel={item.label}>
                <DockLabel>{item.label}</DockLabel>
                <DockIcon>
                  <Icon className="h-full w-full" strokeWidth={2} />
                </DockIcon>
                {active ? <span className="dock-dot animate-pop" /> : null}
              </DockItem>
            </Link>
          );
        })}
      </Dock>
    </div>
  );
}
