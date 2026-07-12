import { redirect } from "next/navigation";
import { WorkspaceHomeContent, WorkspaceHomeSections } from "@/components/workspace-home";
import { requireCurrentUser } from "@/lib/auth";

export default async function WorkspacePage() {
  const viewer = await requireCurrentUser();
  if (viewer.role === "admin") {
    redirect("/workspace/admin/school-metrics");
  }
  const data = await WorkspaceHomeContent();

  return <WorkspaceHomeSections {...data} />;
}
