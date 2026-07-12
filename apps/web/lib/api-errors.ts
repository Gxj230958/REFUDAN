import { sanitizeUserFacingMessage } from "./user-facing";

export function apiErrorMessage(error: unknown, fallback: string) {
  if (!(error instanceof Error)) return fallback;
  return sanitizeUserFacingMessage(error.message, fallback);
}
