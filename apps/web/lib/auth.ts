import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Role, ViewerUser } from "./domain";
import {
  createAuthSession,
  deleteAuthSession,
  deleteExpiredAuthSessions,
  readAuthSession,
  readAuthUserByEmail,
  readAuthUserById,
  touchAuthSession,
  upsertAuthUser,
} from "./mysql";

export const AUTH_COOKIE_NAME = "refudan-session";
const SESSION_DAYS = 14;

export interface AuthSession {
  id: string;
  user: ViewerUser;
  expiresAt: string;
}

function now() {
  return new Date();
}

function addDays(base: Date, days: number) {
  const next = new Date(base);
  next.setDate(next.getDate() + days);
  return next;
}

function safeRole(value: string): Role {
  if (value === "admin") return "admin";
  if (value === "senior") return "senior";
  return "junior";
}

function toViewerUser(input: {
  id: string;
  role: string;
  displayName: string;
  email: string;
  school: string | null;
  major: string | null;
  graduationYear: number | null;
}): ViewerUser {
  return {
    id: input.id,
    role: safeRole(input.role),
    displayName: input.displayName,
    email: input.email,
    school: input.school ?? "",
    major: input.major ?? "",
    graduationYear: input.graduationYear ?? 0,
  };
}

export function hashPassword(password: string) {
  return bcrypt.hash(password, 10);
}

export function verifyPassword(password: string, passwordHash: string) {
  return bcrypt.compare(password, passwordHash);
}

export async function registerUser(input: {
  email: string;
  password: string;
  displayName: string;
  role: Role;
}) {
  const normalizedEmail = input.email.trim().toLowerCase();
  const displayName = input.displayName.trim();
  if (!normalizedEmail) throw new Error("邮箱不能为空。");
  if (input.password.length < 8) throw new Error("密码至少需要 8 位。");
  if (!displayName) throw new Error("请填写昵称。");

  const existing = await readAuthUserByEmail(normalizedEmail);
  if (existing) {
    throw new Error("该邮箱已经注册。");
  }

  const userId = `user-${crypto.randomUUID()}`;
  const passwordHash = await hashPassword(input.password);

  await upsertAuthUser({
    id: userId,
    role: input.role,
    displayName,
    email: normalizedEmail,
    passwordHash,
    school: null,
    major: null,
    graduationYear: null,
  });

  return toViewerUser({
    id: userId,
    role: input.role,
    displayName,
    email: normalizedEmail,
    school: null,
    major: null,
    graduationYear: null,
  });
}

export async function loginUser(input: { email: string; password: string }) {
  const normalizedEmail = input.email.trim().toLowerCase();
  const user = await readAuthUserByEmail(normalizedEmail);
  if (!user) throw new Error("邮箱或密码错误。");

  const valid = await verifyPassword(input.password, user.passwordHash);
  if (!valid) throw new Error("邮箱或密码错误。");

  return toViewerUser(user);
}

export async function createSessionForUser(user: ViewerUser) {
  await deleteExpiredAuthSessions();
  const sessionId = `sess-${crypto.randomUUID()}`;
  const expiresAt = addDays(now(), SESSION_DAYS).toISOString();
  await createAuthSession({
    id: sessionId,
    userId: user.id,
    expiresAt,
  });

  const cookieStore = await cookies();
  cookieStore.set(AUTH_COOKIE_NAME, sessionId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(expiresAt),
  });

  return {
    id: sessionId,
    user,
    expiresAt,
  } satisfies AuthSession;
}

export async function clearCurrentSession() {
  const cookieStore = await cookies();
  const sessionId = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  if (sessionId) {
    await deleteAuthSession(sessionId);
  }
  cookieStore.set(AUTH_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(0),
  });
}

export async function getCurrentSession(): Promise<AuthSession | null> {
  const cookieStore = await cookies();
  const sessionId = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  if (!sessionId) return null;

  const session = await readAuthSession(sessionId);
  if (!session) {
    await clearCurrentSession();
    return null;
  }

  const expiresAt = new Date(session.expiresAt);
  if (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= Date.now()) {
    await clearCurrentSession();
    return null;
  }

  const user = await readAuthUserById(session.userId);
  if (!user) {
    await clearCurrentSession();
    return null;
  }

  await touchAuthSession(sessionId);

  return {
    id: session.id,
    expiresAt: expiresAt.toISOString(),
    user: toViewerUser(user),
  };
}

export async function requireCurrentUser() {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/login");
  }
  return session.user;
}

export async function requireRole(role: Role) {
  const user = await requireCurrentUser();
  if (user.role !== role) {
    redirect(defaultWorkspacePathForRole(user.role));
  }
  return user;
}

export function profileNeedsCompletion(user: ViewerUser) {
  if (user.role === "admin") return false;
  return !user.school || !user.major || !user.graduationYear;
}

export function defaultWorkspacePathForRole(role: Role) {
  if (role === "admin") return "/workspace/admin/school-metrics";
  return "/workspace";
}
