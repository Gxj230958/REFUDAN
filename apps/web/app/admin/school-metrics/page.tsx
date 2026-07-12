import { redirect } from "next/navigation";

// Legacy route kept only as a redirect. Canonical page: /workspace/admin/school-metrics.
export default function LegacyAdminSchoolMetricsPage() {
  redirect("/workspace/admin/school-metrics");
}
