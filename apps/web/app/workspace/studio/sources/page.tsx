import { StudioSourcesPageClient } from "@/components/studio-sources-page-client";
import { Badge } from "@/components/ui/badge";
import { WorkspaceHero, WorkspacePage } from "@/components/workspace-page";
import { requireCurrentUser } from "@/lib/auth";
import { getProfileByUserId, getSourceVaultSnapshot } from "@/lib/store";

export const metadata = {
  title: "REFUDAN｜来源授权",
};

export default async function StudioSourcesPage() {
  const viewer = await requireCurrentUser();
  const profile = await getProfileByUserId(viewer.id);
  const snapshot = await getSourceVaultSnapshot(viewer.id);

  if (!profile) return null;

  return (
    <WorkspacePage>
      <WorkspaceHero
        eyebrow="来源授权"
        title="保存社媒信息，发起信息提取"
        meta={
          <>
            <Badge variant="outline">GitHub + 小红书</Badge>
            <Badge variant="outline">显式授权采集</Badge>
            <Badge variant="outline">真实 Chrome + CDP</Badge>
          </>
        }
      />

      <StudioSourcesPageClient sourceAccounts={profile.sourceAccounts} snapshot={snapshot} />
    </WorkspacePage>
  );
}
