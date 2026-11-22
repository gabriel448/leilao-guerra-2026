import { NextResponse, type NextRequest } from "next/server";
import { AppError, toPublic } from "./auction";
import { isAdmin, leaderFromRequest } from "./auth";
import { usingMemory, type Ns } from "./store";
import type { State, StateResponse } from "./types";

export function stateResponse(req: NextRequest, s: State, init?: { me?: string | null }) {
  const admin = isAdmin(req);
  const body: StateResponse = {
    version: s.version,
    state: toPublic(s, admin),
    me: init?.me !== undefined ? init.me : leaderFromRequest(req, s),
    admin,
    memory: admin ? usingMemory : undefined,
  };
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}

/** ?teste=1 na URL usa a mesa de testes em vez do leilão de verdade. */
export const nsOf = (req: NextRequest): Ns => (req.nextUrl.searchParams.get("teste") ? "teste" : "leilao");

export function errorResponse(e: unknown) {
  if (e instanceof AppError) return NextResponse.json({ error: e.message }, { status: 400 });
  console.error(e);
  return NextResponse.json({ error: "Erro no servidor. Tente de novo." }, { status: 500 });
}

export async function readJson(req: NextRequest): Promise<Record<string, unknown>> {
  try {
    return (await req.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}
