import { WorkspaceSectionNav } from "@/components/workspace-section-nav";
import { requireCurrentUser } from "@/lib/auth";
import { studioSubNavItems } from "@/lib/navigation";

export default async function StudioLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const viewer = await requireCurrentUser();

  return (
    <>
      <WorkspaceSectionNav items={studioSubNavItems} role={viewer.role} />
      {children}
    </>
  );
}
