import { PersonaNoteForm } from "@/components/persona-note-form";
import { ShadowTrainingForm } from "@/components/studio-controls";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { WorkspaceHero, WorkspacePage } from "@/components/workspace-page";
import { requireCurrentUser } from "@/lib/auth";
import { getProfileByUserId } from "@/lib/store";

export default async function StudioPersonaPage() {
  const viewer = await requireCurrentUser();
  const profile = await getProfileByUserId(viewer.id);
  if (!profile) return null;

  return (
    <WorkspacePage>
      <WorkspaceHero
        eyebrow="个性化"
        title="个性化调整你的 Agent"
      />

      <Card>
        <CardHeader>
          <CardTitle>自我描述</CardTitle>
        </CardHeader>
        <CardContent>
          <PersonaNoteForm initialValue={profile.selfDescription} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Shadow Training</CardTitle>
        </CardHeader>
        <CardContent>
          <ShadowTrainingForm profile={profile} />
        </CardContent>
      </Card>
    </WorkspacePage>
  );
}
