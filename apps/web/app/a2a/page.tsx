import { redirect } from "next/navigation";

// Legacy route kept only as a redirect. Canonical page: /workspace/a2a.
export default function LegacyA2APage() {
  redirect("/workspace/a2a");
}
