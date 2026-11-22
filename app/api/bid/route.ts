import type { NextRequest } from "next/server";
import { AppError, placeBid } from "@/lib/auction";
import { leaderFromRequest } from "@/lib/auth";
import { errorResponse, readJson, stateResponse } from "@/lib/http";
import { mutate } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await readJson(req);
    const amount = Number(body.amount);
    let me: string | null = null;
    const s = await mutate((d) => {
      me = leaderFromRequest(req, d);
      if (!me) throw new AppError("Entre na sua mesa de novo.");
      placeBid(d, me, amount);
    });
    return stateResponse(req, s, { me });
  } catch (e) {
    return errorResponse(e);
  }
}
