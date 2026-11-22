"use client";

import {
  hasCabeca,
  highestBid,
  leaderById,
  maxBid,
  playerById,
  rosterOf,
  slotsLeft,
} from "@/lib/auction";
import type { Cls, PublicState, State } from "@/lib/types";

export const asState = (s: PublicState) => s as unknown as State;

const CLS_LABEL: Record<string, string> = { "S+": "Elite", S: "Veteranos", A: "Linha de Frente", B: "Recrutas" };

export function ClassBadge({ cls }: { cls: Cls }) {
  if (!cls) return <span className="badge badge-none">sem classe</span>;
  return (
    <span className={`badge badge-${cls === "S+" ? "sp" : cls.toLowerCase()}`} title={CLS_LABEL[cls]}>
      {cls}
    </span>
  );
}

export function CabecaTag() {
  return <span className="tag-cabeca">★ Cabeça de chave</span>;
}

export function Photo({ src, name, cls, size = 56 }: { src?: string; name: string; cls?: Cls; size?: number }) {
  const initials = name
    .split(/[\s/]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  const c = cls === "S+" ? "sp" : cls ? cls.toLowerCase() : "none";
  return (
    <div className={`photo photo-${c}`} style={{ width: size, height: size, fontSize: size * 0.36 }}>
      {src ? <img src={src} alt={name} /> : <span>{initials || "?"}</span>}
    </div>
  );
}

export function StatusPill({ s, online }: { s: PublicState; online: boolean }) {
  if (!online) return <span className="pill pill-off">Reconectando…</span>;
  if (s.finished) return <span className="pill pill-end">Encerrado</span>;
  if (!s.started) return <span className="pill pill-wait">Aguardando início</span>;
  if (s.current?.paused) return <span className="pill pill-wait">Pausado</span>;
  return <span className="pill pill-live">● Ao vivo</span>;
}

export function CurrentLot({ s: ps, viewerId }: { s: PublicState; viewerId?: string | null }) {
  const s = asState(ps);
  if (!s.started) {
    return (
      <section className="lot lot-empty">
        <p className="eyebrow">Leilão</p>
        <h2>O leilão ainda não começou</h2>
        <p className="muted">Assim que o condutor começar, o primeiro jogador aparece aqui.</p>
      </section>
    );
  }
  if (s.finished) {
    return (
      <section className="lot lot-empty">
        <p className="eyebrow">Leilão</p>
        <h2>Leilão encerrado</h2>
        <p className="muted">Confira as facções montadas abaixo.</p>
      </section>
    );
  }
  if (!s.current) {
    const last = s.sales[s.sales.length - 1];
    return (
      <section className="lot lot-empty">
        <p className="eyebrow">Leilão</p>
        <h2>Esperando o próximo jogador</h2>
        {last && (
          <p className="muted">
            Último: <b>{playerById(s, last.playerId)?.name}</b> foi pra mesa de{" "}
            <b>{leaderById(s, last.leaderId)?.name}</b> por <b>{last.price}</b>.
          </p>
        )}
      </section>
    );
  }
  const p = playerById(s, s.current.playerId);
  if (!p) return null;
  const h = highestBid(s);
  const leader = h ? leaderById(s, h.leaderId) : null;
  return (
    <section className="lot">
      <p className="eyebrow">Em leilão agora</p>
      <div className="lot-main">
        <Photo src={p.photo} name={p.name} cls={p.cls} size={132} />
        <div className="lot-info">
          <h2 className="lot-name">{p.name}</h2>
          <div className="row gap-s wrap">
            <ClassBadge cls={p.cls} />
            {p.cabeca && <CabecaTag />}
          </div>
          {p.cabeca && <p className="muted small">No máximo 1 cabeça de chave por time.</p>}
        </div>
        <div className={`lot-bid ${h && h.leaderId === viewerId ? "lot-bid-mine" : ""}`}>
          <span className="eyebrow">Maior lance</span>
          <span className="lot-amount">{h ? h.amount : "—"}</span>
          <span className="lot-leader">{leader ? leader.name : "Ninguém deu lance ainda"}</span>
          {s.current.paused && <span className="pill pill-wait">Lances pausados</span>}
        </div>
      </div>
      {s.current.bids.length > 1 && (
        <ol className="bid-trail">
          {[...s.current.bids].reverse().slice(1, 6).map((b) => (
            <li key={b.at}>
              {leaderById(s, b.leaderId)?.name} <b>{b.amount}</b>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function Tables({ s: ps, highlight }: { s: PublicState; highlight?: string | null }) {
  const s = asState(ps);
  const slots = s.config.buySlots;
  return (
    <section>
      <h3 className="section-title">Mesas dos líderes</h3>
      <div className="tables">
        {s.leaders.map((l) => {
          const roster = rosterOf(s, l.id);
          const left = slotsLeft(s, l.id);
          const h = highestBid(s);
          const leading = h?.leaderId === l.id;
          return (
            <article key={l.id} className={`table-card ${highlight === l.id ? "is-me" : ""} ${leading ? "is-leading" : ""}`}>
              <header className="row gap-s">
                <Photo src={l.photo} name={l.name} size={44} />
                <div className="grow">
                  <div className="table-name">{l.name}</div>
                  <div className="muted small">
                    {left > 0 ? `${left} ${left === 1 ? "vaga" : "vagas"}` : "Time completo"}
                    {hasCabeca(s, l.id) && " · tem cabeça"}
                  </div>
                </div>
                <div className="table-points">
                  <span>{s.started ? (s.points[l.id] ?? 0) : s.config.initialPoints}</span>
                  <small>pontos</small>
                </div>
              </header>
              {s.bonus[l.id] ? <div className="bonus">+{s.bonus[l.id]} de bônus</div> : null}
              <ul className="roster">
                {Array.from({ length: slots }).map((_, i) => {
                  const sale = roster[i];
                  const p = sale ? playerById(s, sale.playerId) : null;
                  return (
                    <li key={i} className={p ? "" : "empty"}>
                      {p ? (
                        <>
                          <Photo src={p.photo} name={p.name} cls={p.cls} size={28} />
                          <span className="grow ellipsis">
                            {p.name} {p.cabeca && <span className="star">★</span>}
                          </span>
                          <b className="tabular">{sale.price}</b>
                        </>
                      ) : (
                        <span className="muted">Vaga livre</span>
                      )}
                    </li>
                  );
                })}
              </ul>
              {s.started && !s.finished && left > 0 && (
                <div className="muted small">Lance máximo agora: {maxBid(s, l.id)}</div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}

export function Queue({ s: ps, limit = 12, onFicha }: { s: PublicState; limit?: number; onFicha?: (id: string) => void }) {
  const s = asState(ps);
  if (!s.started || !s.queue.length) return null;
  return (
    <section>
      <h3 className="section-title">Próximos ({s.queue.length})</h3>
      <div className="queue">
        {s.queue.slice(0, limit).map((id, i) => {
          const p = playerById(s, id);
          if (!p) return null;
          return (
            <button key={id} className="queue-item" onClick={() => onFicha?.(id)} disabled={!onFicha} title={onFicha ? "Ver ficha" : undefined}>
              <span className="muted tabular">{i + 1}</span>
              <Photo src={p.photo} name={p.name} cls={p.cls} size={30} />
              <span className="ellipsis">{p.name}</span>
              <ClassBadge cls={p.cls} />
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function LogList({ s, limit = 15 }: { s: PublicState; limit?: number }) {
  if (!s.log.length) return null;
  return (
    <section>
      <h3 className="section-title">Histórico</h3>
      <ul className="log">
        {s.log.slice(0, limit).map((e, i) => (
          <li key={`${e.at}-${i}`}>
            <span className="muted tabular">
              {new Date(e.at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
            </span>{" "}
            {e.text}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function TopBar({ title, right }: { title: string; right?: React.ReactNode }) {
  return (
    <header className="topbar">
      <div>
        <div className="eyebrow gold">Minecraft Guerra 2026</div>
        <h1>{title}</h1>
      </div>
      <div className="row gap-s wrap">{right}</div>
    </header>
  );
}

export function TestBanner({ children }: { children?: React.ReactNode }) {
  return (
    <div className="test-banner" role="status">
      <b>MODO TESTE</b>
      <span>Mesa de testes com bots. Nada aqui mexe no leilão de verdade.</span>
      {children}
    </div>
  );
}

/** "Ver times em detalhe": ao abrir, rola a página até os times (senão abriam fora da tela). */
export function TeamsDetails({ s, highlight }: { s: PublicState; highlight?: string | null }) {
  return (
    <details
      className="teams-details"
      onToggle={(e) => {
        const el = e.currentTarget;
        if (el.open) requestAnimationFrame(() => el.scrollIntoView({ behavior: "smooth", block: "start" }));
      }}
    >
      <summary className="section-title" style={{ cursor: "pointer" }}>Ver times em detalhe</summary>
      <Tables s={s} highlight={highlight} />
    </details>
  );
}
