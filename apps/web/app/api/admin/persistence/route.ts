import { NextResponse } from "next/server";
import { getPersistenceSummary, importFileStoreToMysql } from "@/lib/persistence";
import { clearMysqlBusinessData, ensureMysqlSchema } from "@/lib/mysql";

export async function GET() {
  return NextResponse.json(getPersistenceSummary());
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as
    | { action?: "schema" | "import" | "reset" }
    | null;
  const action = body?.action || "schema";

  if (action === "import") {
    const schema = await ensureMysqlSchema();
    if (!schema.ok) return NextResponse.json(schema, { status: 400 });
    const result = await importFileStoreToMysql();
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  }

  if (action === "reset") {
    const result = await clearMysqlBusinessData();
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  }

  const result = await ensureMysqlSchema();
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
