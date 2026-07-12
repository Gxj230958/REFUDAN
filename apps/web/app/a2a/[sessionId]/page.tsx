import { redirect } from "next/navigation";

// Legacy route kept only as a redirect. Canonical page: /workspace/a2a/[sessionId].
export default async function LegacyA2ASessionPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = await params;
  redirect(`/workspace/a2a/${sessionId}`);
}
