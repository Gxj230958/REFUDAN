import { redirect } from "next/navigation";

// Legacy route kept only as a redirect. The canonical page now lives under
// /workspace/plaza. See Phase C de-duplication.
export default function LegacyAgentPlazaPage() {
  redirect("/workspace/plaza");
}
