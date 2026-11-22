import { NextResponse, type NextRequest } from "next/server";
import { AppError } from "@/lib/auction";
import {
  ADMIN_COOKIE,
  LEADER_COOKIE,
  adminConfigured,
  adminToken,
  checkAdminPassword,
  leaderToken,
  setCookie,
} from "@/lib/auth";
import { errorResponse, readJson, stateResponse } from "@/lib/http";
import { getState } from "@/lib/store";

export const dynamic = "force-dynamic";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function POST(req: NextRequest) {
  try {
    const body = await readJson(req);
    if (body.role === "admin") {
      if (!adminConfigured()) throw new AppError("ADMIN_PASSWORD não foi configurada na Vercel.");
      if (!checkAdminPassword(String(body.password ?? ""))) {
        await sleep(600);
        throw new AppError("Senha errada.");
      }
      const res = NextResponse.json({ ok: true });
      setCookie(res, ADMIN_COOKIE, adminToken());
      return res;
    }
    const s = await getState();
    const id = String(body.leaderId ?? "");
    const pin = String(body.pin ?? "");
    if (!s.leaders.some((l) => l.id === id)) throw new AppError("Escolha sua mesa.");
    if (!s.pins[id] || s.pins[id] !== pin) {
      await sleep(600);
      throw new AppError("PIN errado.");
    }
    const res = stateResponse(req, s, { me: id });
    setCookie(res, LEADER_COOKIE, leaderToken(id, pin));
    return res;
  } catch (e) {
    return errorResponse(e);
  }
}
