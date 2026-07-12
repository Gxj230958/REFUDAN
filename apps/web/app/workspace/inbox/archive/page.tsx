import { redirect } from "next/navigation";

// The senior inbox was merged into the A2A center.
export default function WorkspaceInboxArchivePage() {
  redirect("/workspace/a2a");
}
