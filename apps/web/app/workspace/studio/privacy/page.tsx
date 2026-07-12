import { PublishConfirmForm } from "@/components/publish-confirm-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { WorkspaceHero, WorkspacePage } from "@/components/workspace-page";
import { requireCurrentUser } from "@/lib/auth";
import { getProfileByUserId } from "@/lib/store";

export default async function StudioPrivacyPage() {
  const viewer = await requireCurrentUser();
  const profile = await getProfileByUserId(viewer.id);
  if (!profile) return null;

  return (
    <WorkspacePage>
      <WorkspaceHero
        eyebrow="隐私发布"
        meta={<Badge variant="outline">当前层级 {profile.privacyTier}</Badge>}
        title="选择开放权限，确认生成你的 Agent"
      />

      <Card>
        <CardHeader>
          <CardTitle>选择开放层级</CardTitle>
        </CardHeader>
        <CardContent>
          <PublishConfirmForm initialTier={profile.privacyTier} />
        </CardContent>
      </Card>
    </WorkspacePage>
  );
}
