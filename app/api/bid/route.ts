import type { NextRequest } from "next/server";
import { AppError, placeBid } from "@/lib/auction";
import { isAdmin, leaderFromRequest } from "@/lib/auth";
import { errorResponse, nsOf, readJson, stateResponse } from "@/lib/http";
import { mutate } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const body = await readJson(req);
    const amount = Number(body.amount);
    const ns = nsOf(req);
    // Na mesa de testes, o condutor pode dar lance por qualquer líder (ele mesmo ou os bots).
    const asLeader = ns === "teste" && isAdmin(req) && body.leaderId ? String(body.leaderId) : null;
    let me: string | null = null;
    const s = await mutate(
      (d) => {
        me = asLeader ?? leaderFromRequest(req, d);
        if (!me || !d.leaders.some((l) => l.id === me)) throw new AppError("Entre na sua mesa de novo.");
        placeBid(d, me, amount);
      },
      {},
      ns,
    );
    return stateResponse(req, s, { me });
  } catch (e) {
    return errorResponse(e);
  }
}
