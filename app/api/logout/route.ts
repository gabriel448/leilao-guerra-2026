import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_COOKIE, LEADER_COOKIE, clearCookie } from "@/lib/auth";
import { readJson } from "@/lib/http";

export async function POST(req: NextRequest) {
  const body = await readJson(req);
  const res = NextResponse.json({ ok: true });
  if (body.role !== "leader") clearCookie(res, ADMIN_COOKIE);
  if (body.role !== "admin") clearCookie(res, LEADER_COOKIE);
  return res;
}
