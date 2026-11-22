"use client";

import { useEffect, useRef } from "react";
import { bidBlocker, hasCabeca, highestBid, maxBid, playerById, slotsLeft } from "@/lib/auction";
import type { PublicState, State } from "@/lib/types";

type Post = (url: string, body: unknown) => Promise<string | null>;

const BASE: Record<string, number> = { "S+": 48, S: 32, A: 20, B: 9, "": 14 };

/** Número estável entre 0 e 1 a partir de um texto (cada bot tem seu "jeito"). */
function hash01(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10000) / 10000;
}

/** Quanto o bot topa pagar nesse jogador. */
function willingness(s: State, botId: string, playerId: string) {
  const p = playerById(s, playerId);
  if (!p) return 0;
  const style = 0.75 + hash01(`style-${botId}`) * 0.6; // 0.75 cauteloso … 1.35 agressivo
  const taste = 0.75 + hash01(`${botId}-${playerId}`) * 0.5; // gosto pessoal ±25%
  const fair = s.config.initialPoints / Math.max(1, s.config.buySlots);
  const left = Math.max(1, slotsLeft(s, botId));
  const budget = Math.min(2.2, Math.max(0.5, (s.points[botId] ?? 0) / (left * fair)));
  const value = (x: { cls: string; cabeca?: boolean }) => (BASE[x.cls] ?? 14) + (x.cabeca ? 12 : 0);
  const v = value(p);
  // Com muito ponto sobrando, o bot guarda pra os melhores que ainda vão aparecer.
  const rest = s.queue.map((id) => playerById(s, id)).filter(Boolean) as { cls: string; cabeca?: boolean }[];
  const best = rest.length ? Math.max(...rest.map(value)) : 0;
  const picky = budget > 1.2 && rest.length >= left && best > v * 1.5 ? 0.55 : 1;
  return Math.max(3, Math.round(v * style * taste * budget * picky));
}

/**
 * Roda os bots da mesa de testes neste navegador: dão lances e, se ligado,
 * abrem e fecham os jogadores. Só age com a aba visível, pra duas abas não
 * jogarem ao mesmo tempo.
 */
export function TestBots({ s: ps, post }: { s: PublicState; post: Post }) {
  const latest = useRef(ps);
  latest.current = ps;
  const seen = useRef({ key: "", at: Date.now() });
  const nextAt = useRef<Record<string, number>>({});
  const busy = useRef(false);

  useEffect(() => {
    const tick = async () => {
      if (document.hidden || busy.current) return;
      const s = latest.current as unknown as State;
      const cfg = s.test;
      if (!cfg || !s.started || s.finished) return;
      const speed = cfg.speed || 1;
      const now = Date.now();

      // Quando o jogador ou os lances mudam, marca o horário (relógio deste navegador).
      const key = `${s.current?.playerId ?? "-"}:${s.current?.bids.length ?? 0}:${s.sales.length}`;
      if (key !== seen.current.key) seen.current = { key, at: now };
      const quiet = now - seen.current.at;

      busy.current = true;
      try {
        // Condutor bot
        if (cfg.autoConduct) {
          if (!s.current) {
            if (quiet > 2500 / speed) await post("/api/admin", { action: "open" });
            return;
          }
          const top = highestBid(s);
          if (top && quiet > 4000 / speed) {
            await post("/api/admin", { action: "sell" });
            return;
          }
          if (!top && quiet > 8000 / speed) {
            const p = playerById(s, s.current.playerId);
            const ok = s.leaders.filter((l) => slotsLeft(s, l.id) > 0 && !(p?.cabeca && hasCabeca(s, l.id)));
            const pick = ok[Math.floor(Math.random() * ok.length)];
            await post("/api/admin", pick ? { action: "assign", leaderId: pick.id, price: s.config.minBid } : { action: "skip" });
            return;
          }
        }

        // Bots dão lance (um por vez)
        if (!s.current || s.current.paused) return;
        const bots = s.leaders.filter((l) => l.id !== cfg.human).sort(() => Math.random() - 0.5);
        for (const b of bots) {
          if ((nextAt.current[b.id] ?? 0) > now) continue;
          if (bidBlocker(s, b.id)) continue;
          const top = highestBid(s);
          const want = Math.min(willingness(s, b.id, s.current.playerId), maxBid(s, b.id));
          const style = hash01(`style-${b.id}`);
          const step = style > 0.66 ? [2, 3, 5][Math.floor(Math.random() * 3)] : style > 0.33 ? [1, 2, 3][Math.floor(Math.random() * 3)] : 1;
          const amount = top ? top.amount + step : Math.max(s.config.minBid, Math.round(want * (0.25 + Math.random() * 0.25)));
          // Pensa um pouco antes do próximo lance.
          nextAt.current[b.id] = now + (700 + Math.random() * 1800) / speed;
          if (amount > want) continue;
          await post("/api/bid", { amount, leaderId: b.id });
          return;
        }
      } finally {
        busy.current = false;
      }
    };
    const t = setInterval(tick, 350);
    return () => clearInterval(t);
  }, [post]);

  return null;
}
