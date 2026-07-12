"use client";

import { useCallback, useSyncExternalStore } from "react";
import type { ReactNode } from "react";

/**
 * Client-side avatar catalogue and preference hook.
 *
 * The domain model has no avatar field, so the selected avatar is purely a
 * display preference persisted in localStorage (per browser). This keeps the
 * backend schema untouched while letting users personalise their workspace.
 */

export interface AvatarOption {
  id: string;
  label: string;
  svg: ReactNode;
}

const AVATAR_STORAGE_KEY = "refudan.avatarId";
const AVATAR_EVENT = "refudan:avatar-change";

export const avatarOptions: AvatarOption[] = [
  {
    id: "aurora",
    label: "极光",
    svg: (
      <svg viewBox="0 0 36 36" fill="none" role="img" xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" aria-hidden="true">
        <mask id="rf-a-aurora" maskUnits="userSpaceOnUse" x="0" y="0" width="36" height="36">
          <rect width="36" height="36" rx="72" fill="#FFFFFF" />
        </mask>
        <g mask="url(#rf-a-aurora)">
          <rect width="36" height="36" fill="#5483B3" />
          <rect x="0" y="0" width="36" height="36" transform="translate(9 -5) rotate(219 18 18) scale(1)" fill="#C1E8FF" rx="6" />
          <g transform="translate(4.5 -4) rotate(9 18 18)">
            <path d="M15 19c2 1 4 1 6 0" stroke="#052659" fill="none" strokeLinecap="round" />
            <rect x="10" y="14" width="1.5" height="2" rx="1" fill="#052659" />
            <rect x="24" y="14" width="1.5" height="2" rx="1" fill="#052659" />
          </g>
        </g>
      </svg>
    ),
  },
  {
    id: "harbor",
    label: "港湾",
    svg: (
      <svg viewBox="0 0 36 36" fill="none" role="img" xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" aria-hidden="true">
        <mask id="rf-a-harbor" maskUnits="userSpaceOnUse" x="0" y="0" width="36" height="36">
          <rect width="36" height="36" rx="72" fill="#FFFFFF" />
        </mask>
        <g mask="url(#rf-a-harbor)">
          <rect width="36" height="36" fill="#021024" />
          <rect x="0" y="0" width="36" height="36" transform="translate(5 -1) rotate(55 18 18) scale(1.1)" fill="#5483B3" rx="6" />
          <g transform="translate(7 -6) rotate(-5 18 18)">
            <path d="M15 20c2 1 4 1 6 0" stroke="#C1E8FF" fill="none" strokeLinecap="round" />
            <rect x="14" y="14" width="1.5" height="2" rx="1" fill="#C1E8FF" />
            <rect x="20" y="14" width="1.5" height="2" rx="1" fill="#C1E8FF" />
          </g>
        </g>
      </svg>
    ),
  },
  {
    id: "tide",
    label: "潮汐",
    svg: (
      <svg viewBox="0 0 36 36" fill="none" role="img" xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" aria-hidden="true">
        <mask id="rf-a-tide" maskUnits="userSpaceOnUse" x="0" y="0" width="36" height="36">
          <rect width="36" height="36" rx="72" fill="#FFFFFF" />
        </mask>
        <g mask="url(#rf-a-tide)">
          <rect width="36" height="36" fill="#052659" />
          <rect x="0" y="0" width="36" height="36" transform="translate(-3 7) rotate(227 18 18) scale(1.2)" fill="#7DA0CA" rx="36" />
          <g transform="translate(-3 3.5) rotate(7 18 18)">
            <path d="M13,21 a1,0.75 0 0,0 10,0" fill="#C1E8FF" />
            <rect x="12" y="14" width="1.5" height="2" rx="1" fill="#C1E8FF" />
            <rect x="22" y="14" width="1.5" height="2" rx="1" fill="#C1E8FF" />
          </g>
        </g>
      </svg>
    ),
  },
  {
    id: "meadow",
    label: "青野",
    svg: (
      <svg viewBox="0 0 36 36" fill="none" role="img" xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" aria-hidden="true">
        <mask id="rf-a-meadow" maskUnits="userSpaceOnUse" x="0" y="0" width="36" height="36">
          <rect width="36" height="36" rx="72" fill="#FFFFFF" />
        </mask>
        <g mask="url(#rf-a-meadow)">
          <rect width="36" height="36" fill="#7DA0CA" />
          <rect x="0" y="0" width="36" height="36" transform="translate(9 -5) rotate(219 18 18) scale(1)" fill="#d8fcb3" rx="6" />
          <g transform="translate(4.5 -4) rotate(9 18 18)">
            <path d="M15 19c2 1 4 1 6 0" stroke="#052659" fill="none" strokeLinecap="round" />
            <rect x="10" y="14" width="1.5" height="2" rx="1" fill="#052659" />
            <rect x="24" y="14" width="1.5" height="2" rx="1" fill="#052659" />
          </g>
        </g>
      </svg>
    ),
  },
  {
    id: "ember",
    label: "暖阳",
    svg: (
      <svg viewBox="0 0 36 36" fill="none" role="img" xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" aria-hidden="true">
        <mask id="rf-a-ember" maskUnits="userSpaceOnUse" x="0" y="0" width="36" height="36">
          <rect width="36" height="36" rx="72" fill="#FFFFFF" />
        </mask>
        <g mask="url(#rf-a-ember)">
          <rect width="36" height="36" fill="#ffb238" />
          <rect x="0" y="0" width="36" height="36" transform="translate(9 -5) rotate(219 18 18) scale(1)" fill="#ff7d10" rx="6" />
          <g transform="translate(4.5 -4) rotate(9 18 18)">
            <path d="M15 19c2 1 4 1 6 0" stroke="#052659" fill="none" strokeLinecap="round" />
            <rect x="10" y="14" width="1.5" height="2" rx="1" fill="#052659" />
            <rect x="24" y="14" width="1.5" height="2" rx="1" fill="#052659" />
          </g>
        </g>
      </svg>
    ),
  },
  {
    id: "orchid",
    label: "兰紫",
    svg: (
      <svg viewBox="0 0 36 36" fill="none" role="img" xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" aria-hidden="true">
        <mask id="rf-a-orchid" maskUnits="userSpaceOnUse" x="0" y="0" width="36" height="36">
          <rect width="36" height="36" rx="72" fill="#FFFFFF" />
        </mask>
        <g mask="url(#rf-a-orchid)">
          <rect width="36" height="36" fill="#6c5ce7" />
          <rect x="0" y="0" width="36" height="36" transform="translate(-3 7) rotate(200 18 18) scale(1.15)" fill="#a29bfe" rx="36" />
          <g transform="translate(-1 2.5) rotate(-6 18 18)">
            <path d="M15 20c2 1 4 1 6 0" stroke="#FFFFFF" fill="none" strokeLinecap="round" />
            <rect x="12" y="14" width="1.5" height="2" rx="1" fill="#FFFFFF" />
            <rect x="22" y="14" width="1.5" height="2" rx="1" fill="#FFFFFF" />
          </g>
        </g>
      </svg>
    ),
  },
];

export const defaultAvatarId = avatarOptions[0].id;

export function getAvatarById(id: string | null | undefined): AvatarOption {
  return avatarOptions.find((option) => option.id === id) ?? avatarOptions[0];
}

function readStoredAvatarId(): string {
  if (typeof window === "undefined") return defaultAvatarId;
  try {
    return window.localStorage.getItem(AVATAR_STORAGE_KEY) ?? defaultAvatarId;
  } catch {
    return defaultAvatarId;
  }
}

function subscribeAvatar(callback: () => void) {
  window.addEventListener(AVATAR_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(AVATAR_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

/**
 * Read + persist the selected avatar id. Uses useSyncExternalStore so every
 * mounted consumer (top-bar chip, picker, etc.) stays in sync within the same
 * tab (custom event) and across tabs (native `storage` event), without the
 * cascading-render pitfalls of a setState-in-effect subscription.
 */
export function useAvatar() {
  const avatarId = useSyncExternalStore(
    subscribeAvatar,
    readStoredAvatarId,
    () => defaultAvatarId,
  );

  const selectAvatar = useCallback((id: string) => {
    try {
      window.localStorage.setItem(AVATAR_STORAGE_KEY, id);
      window.dispatchEvent(new Event(AVATAR_EVENT));
    } catch {
      /* ignore storage failures (private mode, quota) */
    }
  }, []);

  return { avatarId, avatar: getAvatarById(avatarId), selectAvatar };
}
