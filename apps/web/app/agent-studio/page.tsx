import { redirect } from "next/navigation";

// Legacy route kept only as a redirect. Canonical page: /workspace/studio.
export default function LegacyAgentStudioPage() {
  redirect("/workspace/studio");
}
