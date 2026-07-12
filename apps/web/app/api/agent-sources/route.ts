import { NextResponse } from "next/server";
import { getProfileByUserId, saveSourceAccounts } from "@/lib/store";
import { apiErrorMessage } from "@/lib/api-errors";
import { resolveViewerId } from "@/lib/viewer";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const viewerId = await resolveViewerId(url.searchParams.get("viewerId") || undefined);
  const profile = await getProfileByUserId(viewerId);
  if (!profile) {
    return NextResponse.json({ error: "Profile not found" }, { status: 404 });
  }
  return NextResponse.json({
    sourceAccounts: profile.sourceAccounts,
    privacyTier: profile.privacyTier,
  });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as
    | {
        viewerId?: string;
        githubUrl?: string;
        xhsUrl?: string;
        githubConsent?: boolean;
        xhsConsent?: boolean;
        consentVersion?: string;
        consentRecordedAt?: string;
      }
    | null;

  const githubUrl = body?.githubUrl?.trim() || "";
  const xhsUrl = body?.xhsUrl?.trim() || "";
  const githubConsent = Boolean(body?.githubConsent);
  const xhsConsent = Boolean(body?.xhsConsent);

  if ((githubUrl && !githubConsent) || (xhsUrl && !xhsConsent)) {
    return NextResponse.json(
      { error: "Each saved source URL must have an explicit matching authorization." },
      { status: 400 },
    );
  }

  try {
    const viewerId = await resolveViewerId(body?.viewerId);
    const sourceAccounts = await saveSourceAccounts({
      viewerId,
      githubUrl,
      xhsUrl,
      githubConsent,
      xhsConsent,
      consentVersion: body?.consentVersion,
      consentRecordedAt: body?.consentRecordedAt,
    });

    return NextResponse.json({
      ok: true,
      sourceAccounts,
    });
  } catch (error) {
    return NextResponse.json(
      { error: apiErrorMessage(error, "Failed to save source accounts.") },
      { status: 400 },
    );
  }
}
