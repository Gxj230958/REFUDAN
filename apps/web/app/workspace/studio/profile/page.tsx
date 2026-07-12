import { ProfileBasicsForm } from "@/components/workspace-forms";
import { WorkspaceHero, WorkspacePage } from "@/components/workspace-page";
import { requireCurrentUser } from "@/lib/auth";
import { getProfileByUserId } from "@/lib/store";

export const metadata = {
  title: "REFUDAN｜基础档案",
};

export default async function StudioProfilePage() {
  const viewer = await requireCurrentUser();
  const profile = await getProfileByUserId(viewer.id);

  return (
    <WorkspacePage>
      <WorkspaceHero
        description="学校、专业、毕业年份与目标愿景的补全"
        eyebrow="基础档案"
        title="补全你的基础身份信息"
      />
      <ProfileBasicsForm
        initialDisplayName={viewer.displayName}
        initialEmail={viewer.email}
        initialGraduationYear={viewer.graduationYear}
        initialMajor={viewer.major}
        initialRole={viewer.role}
        initialSchool={viewer.school}
        initialTargetVision={profile?.targetVision ?? ""}
      />
    </WorkspacePage>
  );
}
