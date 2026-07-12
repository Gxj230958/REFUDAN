import { redirect } from "next/navigation";

// Legacy route kept only as a redirect. Canonical page: /workspace/admin/audit-center.
export default function LegacyAdminAuditCenterPage() {
  redirect("/workspace/admin/audit-center");
}
