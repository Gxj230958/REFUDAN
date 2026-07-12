import { NextResponse } from "next/server";
import type { SeedSeniorDraft } from "@/lib/domain";
import { importSeedSeniors } from "@/lib/store";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as
    | {
        drafts?: SeedSeniorDraft[];
      }
    | null;

  if (!body?.drafts?.length) {
    return NextResponse.json({ error: "drafts are required" }, { status: 400 });
  }

  const invalidIndex = body.drafts.findIndex(
    (draft) =>
      !draft.displayName ||
      !draft.email ||
      !draft.school ||
      !draft.major ||
      !draft.goal ||
      !draft.targetVision ||
      !draft.summary ||
      !draft.githubUrl ||
      !draft.xhsUrl ||
      !draft.skillLabels?.length ||
      !draft.evidence?.length,
  );

  if (invalidIndex >= 0) {
    return NextResponse.json(
      { error: `draft at index ${invalidIndex} is missing required fields` },
      { status: 400 },
    );
  }

  const result = await importSeedSeniors(body.drafts);
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
