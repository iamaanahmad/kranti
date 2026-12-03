import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json(
    {
      revision: process.env.KRANTI_BUILD_REVISION,
      revisionSource: process.env.KRANTI_BUILD_REVISION_SOURCE,
      deploymentId: process.env.KRANTI_BUILD_DEPLOYMENT_ID || null,
      builtAt: process.env.KRANTI_BUILD_TIME,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
