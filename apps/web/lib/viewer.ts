import type { Role, ViewerUser } from "./domain";
import { getCurrentSession, requireCurrentUser } from "./auth";
import { listUsers } from "./store";

export const VIEWER_COOKIE_NAME = "refudan-session";

export async function resolveViewerId(preferredViewerId?: string) {
  void preferredViewerId;
  const session = await getCurrentSession();
  if (!session) {
    throw new Error("Authentication required.");
  }
  return session.user.id;
}

export async function currentViewer() {
  return requireCurrentUser();
}

export async function listViewerOptions(): Promise<ViewerUser[]> {
  const viewer = await requireCurrentUser();
  return [viewer];
}

export async function firstViewerByRole(role: Role) {
  const users = await listUsers();
  return users.find((user) => user.role === role) ?? null;
}
