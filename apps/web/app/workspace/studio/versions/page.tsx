import { redirect } from "next/navigation";

// Version history was replaced by the Agent management page.
export default function StudioVersionsPage() {
  redirect("/workspace/studio/agent");
}
