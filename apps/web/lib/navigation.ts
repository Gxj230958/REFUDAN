import type { Role } from "./domain";

export type NavItem = {
  href: string;
  label: string;
  matchPrefixes?: string[];
  roles?: Role[];
  exactMatch?: boolean;
};

export const marketingNavItems: NavItem[] = [
  { href: "/", label: "首页", matchPrefixes: ["/"], exactMatch: true },
  { href: "/junior", label: "学弟入口", matchPrefixes: ["/junior"] },
  { href: "/senior", label: "学长入口", matchPrefixes: ["/senior"] },
];

export const workspacePrimaryNavItems: NavItem[] = [
  { href: "/workspace", label: "首页", matchPrefixes: ["/workspace"], exactMatch: true, roles: ["junior", "senior"] },
  { href: "/workspace/studio", label: "Agent Studio", matchPrefixes: ["/workspace/studio"], roles: ["junior", "senior"] },
  { href: "/workspace/plaza", label: "Agent广场", roles: ["junior"], matchPrefixes: ["/workspace/plaza"] },
  { href: "/workspace/a2a", label: "A2A 中心", roles: ["junior", "senior"], matchPrefixes: ["/workspace/a2a"] },
  { href: "/workspace/admin/school-metrics", label: "学校统计", roles: ["admin"], matchPrefixes: ["/workspace/admin/school-metrics"] },
  { href: "/workspace/admin/audit-center", label: "审计中心", roles: ["admin"], matchPrefixes: ["/workspace/admin/audit-center"] },
];

export const workspaceSecondaryNavItems: NavItem[] = [
  { href: "/workspace/admin/school-metrics", label: "学校统计", roles: ["admin"], matchPrefixes: ["/workspace/admin/school-metrics"] },
  { href: "/workspace/admin/audit-center", label: "审计中心", roles: ["admin"], matchPrefixes: ["/workspace/admin/audit-center"] },
];

export const studioSubNavItems: NavItem[] = [
  { href: "/workspace/studio", label: "总览", exactMatch: true, matchPrefixes: ["/workspace/studio"], roles: ["junior", "senior"] },
  { href: "/workspace/studio/profile", label: "基础档案", matchPrefixes: ["/workspace/studio/profile"], roles: ["junior", "senior"] },
  { href: "/workspace/studio/sources", label: "来源授权", matchPrefixes: ["/workspace/studio/sources"], roles: ["junior", "senior"] },
  { href: "/workspace/studio/builds", label: "开始提取", matchPrefixes: ["/workspace/studio/builds"], roles: ["junior", "senior"] },
  { href: "/workspace/studio/insights", label: "蒸馏内容", matchPrefixes: ["/workspace/studio/insights"], roles: ["junior", "senior"] },
  { href: "/workspace/studio/persona", label: "个性化", matchPrefixes: ["/workspace/studio/persona"], roles: ["junior", "senior"] },
  { href: "/workspace/studio/privacy", label: "隐私层级", matchPrefixes: ["/workspace/studio/privacy"], roles: ["junior", "senior"] },
  { href: "/workspace/studio/agent", label: "Agent管理", matchPrefixes: ["/workspace/studio/agent"], roles: ["junior", "senior"] },
];

export function filterNavItemsByRole(items: NavItem[], role: Role) {
  return items.filter((item) => !item.roles || item.roles.includes(role));
}

export function isNavItemActive(pathname: string, item: NavItem) {
  const prefixes = item.matchPrefixes ?? [item.href];
  return prefixes.some((prefix) => {
    if (item.exactMatch) return pathname === prefix;
    return pathname === prefix || pathname.startsWith(`${prefix}/`) || pathname.startsWith(`${prefix}?`);
  });
}
