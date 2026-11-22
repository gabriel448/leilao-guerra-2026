import { createHmac, timingSafeEqual } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import type { State } from "./types";

const isProd = process.env.NODE_ENV === "production";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || (isProd ? "" : "admin");
const SECRET = process.env.SESSION_SECRET || process.env.ADMIN_PASSWORD || "dev-secret";

export const LEADER_COOKIE = "leilao_lider";
export const ADMIN_COOKIE = "leilao_adm";

const sign = (text: string) => createHmac("sha256", SECRET).update(text).digest("base64url");

function same(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export const adminConfigured = () => ADMIN_PASSWORD.length > 0;
export const checkAdminPassword = (pw: string) => adminConfigured() && same(pw, ADMIN_PASSWORD);
export const adminToken = () => sign(`admin:${ADMIN_PASSWORD}`);

export function isAdmin(req: NextRequest) {
  const c = req.cookies.get(ADMIN_COOKIE)?.value;
  return !!c && adminConfigured() && same(c, adminToken());
}

/** O PIN entra na assinatura: trocar o PIN derruba o login antigo. */
export const leaderToken = (leaderId: string, pin: string) => `${leaderId}.${sign(`leader:${leaderId}:${pin}`)}`;

export function leaderFromRequest(req: NextRequest, s: State): string | null {
  const c = req.cookies.get(LEADER_COOKIE)?.value;
  if (!c) return null;
  const id = c.split(".")[0];
  const pin = s.pins[id];
  if (!pin || !s.leaders.some((l) => l.id === id)) return null;
  return same(c, leaderToken(id, pin)) ? id : null;
}

/** Só o id do cookie, sem conferir assinatura (pra não ler o banco em toda consulta). */
export const leaderIdHint = (req: NextRequest) => req.cookies.get(LEADER_COOKIE)?.value.split(".")[0] ?? null;

export function setCookie(res: NextResponse, name: string, value: string) {
  res.cookies.set(name, value, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    path: "/",
    maxAge: 60 * 60 * 12,
  });
}

export const clearCookie = (res: NextResponse, name: string) =>
  res.cookies.set(name, "", { path: "/", maxAge: 0 });
