import { NextRequest, NextResponse } from "next/server";
import { ConvexHttpClient } from "convex/browser";
import { api } from "../../../../../../convex/_generated/api";

export const dynamic = "force-dynamic";

function unauthorized() {
  return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}

function readApiToken(req: NextRequest) {
  return (
    req.headers.get("x-api-token") ||
    req.headers.get("x-sync-token") ||
    ""
  ).trim();
}

export async function GET(req: NextRequest) {
  const expected = process.env.EXTERNAL_API_SECRET;
  if (!expected) {
    return NextResponse.json(
      { error: "EXTERNAL_API_SECRET non configuré sur le serveur" },
      { status: 500 }
    );
  }

  const token = readApiToken(req);
  if (!token || token !== expected) {
    return unauthorized();
  }

  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;
  if (!convexUrl) {
    return NextResponse.json(
      { error: "NEXT_PUBLIC_CONVEX_URL manquant" },
      { status: 500 }
    );
  }

  const yearParam = req.nextUrl.searchParams.get("year");
  const year = yearParam ? Number(yearParam) : undefined;
  if (
    yearParam != null &&
    (!Number.isInteger(year) || (year as number) < 2000 || (year as number) > 2100)
  ) {
    return NextResponse.json({ error: "Année invalide" }, { status: 400 });
  }

  try {
    const client = new ConvexHttpClient(convexUrl);
    const data = await client.query(api.dashboard.externalPayrollSummary, {
      apiSecret: expected,
      year,
    });
    return NextResponse.json(data, {
      headers: {
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Export failed";
    const status = /unauthorized/i.test(message) ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
