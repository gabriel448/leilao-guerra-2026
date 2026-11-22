"use client";

import { useEffect, useRef, useState } from "react";
import { hasCabeca, highestBid, leaderById, playerById, rosterOf } from "@/lib/auction";
import type { Bid, Player, PublicState } from "@/lib/types";
import { ClassBadge, Photo, asState } from "./Board";
import { FichaIcon } from "./Ficha";
import { bindUnlock, isMuted, setMuted, sfxBid, sfxChip, sfxOpen, sfxSold } from "./sfx";

type Pt = { x: number; y: number };
type Chip = { id: string; amount: number; leaderId: string; from: Pt; d: Pt };
type Flyer = { id: string; player: Player; from: Pt; d: Pt };
type Flash = { playerId: string; leaderId: string; price: number };

const SEAT_POS = ["tl", "tr", "bl", "br", "ml", "mr", "tc", "bc"];

function useReducedMotion() {
  const [r, setR] = useState(false);
  useEffect(() => {
    const m = window.matchMedia("(prefers-reduced-motion: reduce)");
    setR(m.matches);
    const on = () => setR(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return r;
}

/** Mesa de jogo: líderes nos cantos, jogador da vez no meio, telão embaixo. */
export function Arena({ s: ps, me, onFicha }: { s: PublicState; me?: string | null; onFicha?: (playerId: string) => void }) {
  const s = asState(ps);
  const stage = useRef<HTMLDivElement>(null);
  const arena = useRef<HTMLDivElement>(null);
  const nextChip = useRef(0);
  const [maxW, setMaxW] = useState<number | null>(null);
  const [mute, setMute] = useState(false);
  const screen = useRef<HTMLDivElement>(null);
  const center = useRef<HTMLDivElement>(null);
  const seats = useRef<Record<string, HTMLDivElement | null>>({});
  const prev = useRef<PublicState | null>(null);
  const latest = useRef<PublicState>(ps);
  const reduced = useReducedMotion();

  const [shown, setShown] = useState<{ playerId: string | null; bid: Bid | null }>({ playerId: null, bid: null });
  const [chips, setChips] = useState<Chip[]>([]);
  const [flyers, setFlyers] = useState<Flyer[]>([]);
  const [flash, setFlash] = useState<Flash | null>(null);
  const [bidding, setBidding] = useState<Record<string, number>>({});

  latest.current = ps;

  const pointOf = (el: Element | null | undefined, where: "center" | "top" = "center"): Pt | null => {
    if (!el || !stage.current) return null;
    const a = stage.current.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2 - a.left, y: (where === "top" ? r.top + 16 : r.top + r.height / 2) - a.top };
  };

  // Som: liga no primeiro clique.
  useEffect(() => {
    bindUnlock();
    setMute(isMuted());
  }, []);

  // A mesa inteira (com o telão) cabe na tela junto com o painel fixo de baixo.
  useEffect(() => {
    const calc = () => {
      const ar = arena.current;
      const sc = screen.current;
      if (!ar || !sc) return;
      const dock = document.querySelector<HTMLElement>(".bidbox-sticky");
      const dockH = dock ? dock.offsetHeight + 20 : 0;
      const k = ar.offsetHeight / Math.max(1, ar.offsetWidth);
      const sh = sc.offsetHeight + 14;
      const w = Math.floor((window.innerHeight - dockH - 16 - sh) / k);
      setMaxW(Math.max(280, w));
    };
    calc();
    const ro = new ResizeObserver(calc);
    ro.observe(document.body);
    window.addEventListener("resize", calc);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", calc);
    };
  }, []);

  useEffect(() => {
    const before = prev.current ? asState(prev.current) : null;
    prev.current = ps;
    const cur = s.current;
    const top = highestBid(s);
    const timers: ReturnType<typeof setTimeout>[] = [];

    // Sons (também com animação reduzida).
    if (before) {
      const sold = s.sales.length > before.sales.length && before.current?.playerId === s.sales[s.sales.length - 1].playerId;
      if (sold) sfxSold(s.sales[s.sales.length - 1].price);
      else if (cur && cur.playerId !== before.current?.playerId) sfxOpen();
      if (reduced && cur && before.current?.playerId === cur.playerId && cur.bids.length > before.current.bids.length) {
        sfxChip(cur.bids[cur.bids.length - 1].amount);
        sfxBid(cur.bids[cur.bids.length - 1].amount);
      }
    }

    if (!before || reduced) {
      setShown({ playerId: cur?.playerId ?? null, bid: top });
      return;
    }

    // Venda: carimbo + a carta voa pra mesa de quem comprou.
    if (s.sales.length > before.sales.length) {
      const last = s.sales[s.sales.length - 1];
      if (before.current?.playerId === last.playerId) {
        setFlash({ playerId: last.playerId, leaderId: last.leaderId, price: last.price });
        const p = playerById(s, last.playerId);
        const from = pointOf(center.current);
        const to = pointOf(seats.current[last.leaderId]);
        if (p && from && to) {
          const id = `f${Date.now()}`;
          timers.push(setTimeout(() => setFlyers((f) => [...f, { id, player: p, from, d: { x: to.x - from.x, y: to.y - from.y } }]), 1300));
          timers.push(setTimeout(() => setFlyers((f) => f.filter((x) => x.id !== id)), 2500));
        }
        timers.push(setTimeout(() => setFlash(null), 2400));
      }
    }

    // Lance novo no mesmo jogador: ficha sai do lugar do líder e voa pro telão.
    if (cur && before.current?.playerId === cur.playerId && cur.bids.length > before.current.bids.length) {
      const fresh = cur.bids.slice(before.current.bids.length);
      fresh.forEach((b, i) => {
        const from = pointOf(seats.current[b.leaderId], "top");
        const to = pointOf(screen.current);
        const id = `c${b.at}-${i}`;
        // Uma ficha por vez: cada lance espera a anterior sair, mesmo vindo em atualizações diferentes.
        const nowMs = Date.now();
        const launch = Math.max(nowMs, nextChip.current);
        nextChip.current = launch + 420;
        const delay = launch - nowMs;
        timers.push(
          setTimeout(() => {
            sfxChip(b.amount);
            setBidding((x) => ({ ...x, [b.leaderId]: Date.now() }));
            if (from && to) setChips((c) => [...c, { id, amount: b.amount, leaderId: b.leaderId, from, d: { x: to.x - from.x, y: to.y - from.y } }]);
          }, delay),
        );
        // O número do telão só muda quando a ficha chega nele.
        timers.push(
          setTimeout(() => {
            sfxBid(b.amount);
            if (latest.current.current?.playerId !== cur.playerId) return;
            setShown((sh) => (sh.playerId === cur.playerId && sh.bid && sh.bid.amount >= b.amount ? sh : { playerId: cur.playerId, bid: b }));
          }, delay + 1050),
        );
        timers.push(setTimeout(() => setChips((c) => c.filter((x) => x.id !== id)), delay + 1350));
      });
      // Os timers não são cancelados de propósito: as animações terminam mesmo se chegar outro estado.
      return;
    }

    setShown({ playerId: cur?.playerId ?? null, bid: top });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ps, reduced]);

  const curPlayer = s.current ? playerById(s, s.current.playerId) : null;
  const flashPlayer = flash ? playerById(s, flash.playerId) : null;
  const centerPlayer = flashPlayer ?? curPlayer;
  const shownBid = shown.playerId === s.current?.playerId ? shown.bid : null;
  const shownLeader = shownBid ? leaderById(s, shownBid.leaderId) : null;
  const lot = s.sales.length + (s.current ? 1 : 0);
  const total = s.sales.length + s.queue.length + (s.current ? 1 : 0);

  return (
    <div className="stage" ref={stage} style={maxW ? { maxWidth: Math.min(1040, maxW) } : undefined}>
      <button
        className="sound-btn"
        onClick={() => {
          setMuted(!mute);
          setMute(!mute);
        }}
        aria-label={mute ? "Ligar som" : "Desligar som"}
        title={mute ? "Ligar som" : "Desligar som"}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M11 5 6 9H3v6h3l5 4z" fill="currentColor" />
          {mute ? <path d="m16 9 5 6m0-6-5 6" /> : <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />}
        </svg>
      </button>
      <div className="arena" ref={arena}>
        <div className="felt" aria-hidden />

        <div className="arena-center" ref={center}>
          {!s.started ? (
            <div className="lot-card lot-idle">
              <div className="crest" aria-hidden>★</div>
              <div className="lot-card-name">O leilão vai começar</div>
              <div className="muted small">Fique de olho na mesa</div>
            </div>
          ) : s.finished && !flash ? (
            <div className="lot-card lot-idle">
              <div className="crest" aria-hidden>★</div>
              <div className="lot-card-name">Facções formadas</div>
              <div className="muted small">Leilão encerrado</div>
            </div>
          ) : centerPlayer ? (
            <div key={centerPlayer.id} className={`lot-card cls-${clsKey(centerPlayer.cls)} ${flash ? "is-sold" : ""}`}>
              <div className="lot-card-top">
                <span className="eyebrow">{`Lote ${flash ? s.sales.length : lot} de ${total}`}</span>
                <div className="row gap-s">
                  <ClassBadge cls={centerPlayer.cls} />
                  {onFicha && (
                    <button className="icon-btn" onClick={() => onFicha(centerPlayer.id)} aria-label={`Ver ficha de ${centerPlayer.name}`} title="Ver ficha">
                      <FichaIcon size={15} />
                    </button>
                  )}
                </div>
              </div>
              <Photo src={centerPlayer.photo} name={centerPlayer.name} cls={centerPlayer.cls} size={112} />
              <div className="lot-card-name">{centerPlayer.name}</div>
              {centerPlayer.cabeca && <span className="tag-cabeca">★ Cabeça de chave</span>}
              {flash && (
                <div className="stamp" aria-live="polite">
                  <span>Vendido</span>
                  <small>
                    {leaderById(s, flash.leaderId)?.name} · {flash.price}
                  </small>
                </div>
              )}
            </div>
          ) : (
            <div className="lot-card lot-idle">
              <div className="crest" aria-hidden>?</div>
              <div className="lot-card-name">Próximo jogador</div>
              <div className="muted small">O condutor vai abrir já já</div>
            </div>
          )}
        </div>

        {s.leaders.map((l, i) => {
          const roster = rosterOf(s, l.id);
          const top = highestBid(s);
          const leading = !!s.current && top?.leaderId === l.id;
          const isBidding = bidding[l.id] && Date.now() - bidding[l.id] < 900;
          return (
            <div
              key={l.id}
              ref={(el) => {
                seats.current[l.id] = el;
              }}
              className={`seat seat-${SEAT_POS[i] ?? "bc"} ${leading ? "is-leading" : ""} ${me === l.id ? "is-me" : ""} ${isBidding ? "is-bidding" : ""}`}
            >
              <div className="seat-avatar">
                <Photo src={l.photo} name={l.name} size={64} />
                {me === l.id && <span className="seat-you">Você</span>}
              </div>
              <div className="seat-card">
                <div className="seat-name ellipsis">
                  {l.name} {hasCabeca(s, l.id) && <span className="star">★</span>}
                </div>
                <div className="seat-points tabular">{s.started ? (s.points[l.id] ?? 0) : s.config.initialPoints}</div>
                <div className="seat-roster">
                  {Array.from({ length: s.config.buySlots }).map((_, k) => {
                    const p = roster[k] ? playerById(s, roster[k].playerId) : null;
                    return p ? (
                      <span key={k} title={`${p.name} (${roster[k].price})`}>
                        <Photo src={p.photo} name={p.name} cls={p.cls} size={24} />
                      </span>
                    ) : (
                      <span key={k} className="slot-empty" />
                    );
                  })}
                </div>
                {s.bonus[l.id] ? <div className="seat-bonus">+{s.bonus[l.id]} bônus</div> : null}
                {leading && <div className="seat-ribbon">Liderando</div>}
              </div>
            </div>
          );
        })}

        {chips.map((c) => (
          <div
            key={c.id}
            className="chip"
            style={{ left: c.from.x, top: c.from.y, ["--dx" as string]: `${c.d.x}px`, ["--dy" as string]: `${c.d.y}px` }}
          >
            {c.amount}
          </div>
        ))}
        {flyers.map((f) => (
          <div
            key={f.id}
            className="flyer"
            style={{ left: f.from.x, top: f.from.y, ["--dx" as string]: `${f.d.x}px`, ["--dy" as string]: `${f.d.y}px` }}
          >
            <Photo src={f.player.photo} name={f.player.name} cls={f.player.cls} size={56} />
          </div>
        ))}
      </div>

      <div className="screen" ref={screen}>
        <div className="screen-label">
          <span className="eyebrow">{flash ? "Vendido para" : "Maior lance"}</span>
          <span className="screen-who">
            {flash ? leaderById(s, flash.leaderId)?.name : shownLeader ? shownLeader.name : s.current ? "Sem lances" : "—"}
          </span>
        </div>
        <div key={flash ? `sold-${flash.playerId}` : (shownBid?.at ?? "none")} className={`screen-amount tabular ${shownBid || flash ? "pop" : ""}`}>
          {flash ? flash.price : shownBid ? shownBid.amount : "--"}
        </div>
        <div className="screen-side">
          {s.current?.paused ? (
            <span className="pill pill-wait">Pausado</span>
          ) : s.current ? (
            <span className="pill pill-live">● Ao vivo</span>
          ) : null}
          {(() => {
            const l = flash ? leaderById(s, flash.leaderId) : shownLeader;
            return l ? <Photo src={l.photo} name={l.name} size={44} /> : null;
          })()}
        </div>
      </div>
    </div>
  );
}

const clsKey = (c: string) => (c === "S+" ? "sp" : c ? c.toLowerCase() : "none");
