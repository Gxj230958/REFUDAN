import { redirect } from "next/navigation";

// The senior inbox was merged into the A2A center.
export default function WorkspaceInboxApprovedPage() {
  redirect("/workspace/a2a");
}
