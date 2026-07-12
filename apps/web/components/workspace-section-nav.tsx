"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { filterNavItemsByRole, isNavItemActive, type NavItem } from "@/lib/navigation";
import type { Role } from "@/lib/domain";

export function WorkspaceSectionNav({
  items,
  role,
}: {
  items: NavItem[];
  role: Role;
}) {
  const pathname = usePathname();
  const visibleItems = filterNavItemsByRole(items, role);

  return (
    <div className="page-section" style={{ paddingTop: 0 }}>
      <nav aria-label="Studio 分区导航" className="nav-row">
        {visibleItems.map((item) => (
          <Link
            className="nav-link"
            data-active={isNavItemActive(pathname, item)}
            href={item.href}
            key={item.href}
            prefetch={false}
          >
            {item.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
