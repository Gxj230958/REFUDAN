import { StudioBuildsPageClient } from "@/components/studio-builds-page-client";
import { Badge } from "@/components/ui/badge";
import { WorkspaceHero, WorkspacePage } from "@/components/workspace-page";
import { requireCurrentUser } from "@/lib/auth";
import { getBuildJobsForViewer, getProfileByUserId } from "@/lib/store";

export const metadata = {
  title: "REFUDAN｜提取结果",
};

export default async function StudioBuildsPage() {
  const viewer = await requireCurrentUser();
  const jobs = await getBuildJobsForViewer(viewer.id);
  const profile = await getProfileByUserId(viewer.id);

  return (
    <WorkspacePage>
      <WorkspaceHero
        eyebrow="开始提取任务"
        title="开始提取社媒信息，构建你的专属agent"
        description="构建任务会在后台执行，完成前请勿关闭页面"
        meta={
          <>
            <Badge variant="outline">异步 build job</Badge>
            <Badge variant="outline">最新结果优先</Badge>
            <Badge variant="outline">最近 3 次历史恢复</Badge>
          </>
        }
      />

      <StudioBuildsPageClient
        initialJobs={jobs}
        buildProfile={
          profile
            ? {
                school: profile.school,
                major: profile.major,
                goal: profile.goal,
                targetVision: profile.targetVision || profile.goal,
                authorizedSourceCount: profile.sourceAccounts.filter((item) => item.consentGranted && item.url.trim()).length,
              }
            : undefined
        }
        hasXhsAuthorizedSource={Boolean(
          profile?.sourceAccounts.some(
            (item) => item.platform === "xiaohongshu" && item.consentGranted && item.url.trim(),
          ),
        )}
      />
    </WorkspacePage>
  );
}
