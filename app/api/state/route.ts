import { NextResponse, type NextRequest } from "next/server";
import { isAdmin, leaderIdHint } from "@/lib/auth";
import { errorResponse, stateResponse } from "@/lib/http";
import { getState, getVersion } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const v = req.nextUrl.searchParams.get("v");
    if (v !== null) {
      const cur = await getVersion();
      if (Number(v) === cur) {
        return NextResponse.json(
          { same: true, version: cur, me: leaderIdHint(req), admin: isAdmin(req) },
          { headers: { "Cache-Control": "no-store" } },
        );
      }
    }
    return stateResponse(req, await getState());
  } catch (e) {
    return errorResponse(e);
  }
}
