"use client";

import { useEffect } from "react";
import { isSold, playerById } from "@/lib/auction";
import type { PublicState } from "@/lib/types";
import { CabecaTag, ClassBadge, Photo, asState } from "./Board";

const CLS_TITLE: Record<string, string> = { "S+": "Elite", S: "Veteranos", A: "Linha de Frente", B: "Recrutas" };

export function FichaIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="5" y="4" width="14" height="17" rx="2" />
      <path d="M9 4V3h6v1" />
      <path d="M9 10h6M9 14h6M9 18h3" />
    </svg>
  );
}

/** Ficha de um jogador em uma janela por cima da página. */
export function FichaModal({ s: ps, playerId, onClose }: { s: PublicState; playerId: string; onClose: () => void }) {
  const s = asState(ps);
  const p = playerById(s, playerId);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!p) return null;
  const sold = s.sales.find((x) => x.playerId === p.id);
  const owner = sold ? s.leaders.find((l) => l.id === sold.leaderId) : null;
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal ficha" role="dialog" aria-modal="true" aria-label={`Ficha de ${p.name}`} onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" onClick={onClose} aria-label="Fechar">
          ×
        </button>
        <div className="ficha-head">
          <Photo src={p.photo} name={p.name} cls={p.cls} size={96} />
          <div className="col gap-s" style={{ minWidth: 0 }}>
            <span className="eyebrow gold">Ficha do combatente</span>
            <h2 className="ficha-name">{p.name}</h2>
            <div className="row gap-s wrap">
              <ClassBadge cls={p.cls} />
              {p.cls && <span className="soft small">{CLS_TITLE[p.cls]}</span>}
              {p.cabeca && <CabecaTag />}
            </div>
          </div>
        </div>
        {owner && (
          <div className="notice">
            Já está na mesa de <b>{owner.name}</b>, vendido por <b>{sold!.price}</b>.
          </div>
        )}
        {s.current?.playerId === p.id && <div className="notice">Em leilão agora.</div>}
        {p.traits && p.traits.length > 0 && (
          <section>
            <h3 className="section-title">Características</h3>
            <ul className="ficha-traits">
              {p.traits.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ul>
          </section>
        )}
        {p.summary && (
          <section>
            <h3 className="section-title">Resumo</h3>
            <p className="ficha-summary">{p.summary}</p>
          </section>
        )}
        {!p.traits?.length && !p.summary && <p className="muted">Esse jogador ainda não tem ficha.</p>}
        <p className="muted small" style={{ margin: 0 }}>
          Ficha montada a partir do teste de habilidade.
        </p>
      </div>
    </div>
  );
}

/** Painel lateral com quem ainda não foi leiloado. */
export function FichasDrawer({ s: ps, onFicha, onClose }: { s: PublicState; onFicha: (id: string) => void; onClose: () => void }) {
  const s = asState(ps);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Sem revelar a ordem da fila: o da vez primeiro, o resto em ordem alfabética.
  const cur = s.current?.playerId ?? null;
  const rest = s.players
    .filter((p) => !isSold(s, p.id) && p.id !== cur)
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
    .map((p) => p.id);
  const ids = [...(cur ? [cur] : []), ...rest];
  const players = ids.map((id) => playerById(s, id)).filter(Boolean);

  return (
    <div className="modal-backdrop drawer-backdrop" onClick={onClose}>
      <aside className="drawer" role="dialog" aria-modal="true" aria-label="Jogadores ainda não leiloados" onClick={(e) => e.stopPropagation()}>
        <div className="row gap-s">
          <h2 className="grow" style={{ margin: 0, fontFamily: "var(--display)", fontSize: 20 }}>
            Ainda não leiloados ({players.length})
          </h2>
          <button className="modal-close static" onClick={onClose} aria-label="Fechar">
            ×
          </button>
        </div>
        <div className="list">
          {players.map((p) => (
            <div key={p!.id} className="list-row">
              <Photo src={p!.photo} name={p!.name} cls={p!.cls} size={40} />
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="ellipsis" style={{ fontWeight: 600 }}>
                  {p!.name} {p!.cabeca && <span className="star">★</span>}
                </div>
                <div className="row gap-s small muted">
                  <ClassBadge cls={p!.cls} />
                  {s.current?.playerId === p!.id && <span className="gold">em leilão</span>}
                </div>
              </div>
              <button className="btn btn-s" onClick={() => onFicha(p!.id)}>
                <span className="row gap-s">
                  <FichaIcon size={14} /> Ver ficha
                </span>
              </button>
            </div>
          ))}
          {!players.length && <p className="muted">Todo mundo já foi leiloado.</p>}
        </div>
      </aside>
    </div>
  );
}
