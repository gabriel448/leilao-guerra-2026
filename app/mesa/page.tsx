"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Arena } from "@/components/Arena";
import { LogList, Photo, StatusPill, Tables, TestBanner, TopBar, asState } from "@/components/Board";
import { FichaIcon, FichaModal, FichasDrawer } from "@/components/Ficha";
import { TestBots } from "@/components/TestBots";
import { useAuction, useTestFlag } from "@/components/useAuction";
import { bidBlocker, highestBid, maxBid, minNextBid, slotsLeft } from "@/lib/auction";
import type { PublicState } from "@/lib/types";

export default function MesaPage() {
  const flag = useTestFlag();
  const teste = !!flag?.teste;
  const { state, me: realMe, admin, online, post, refresh } = useAuction(flag ? flag.teste : null);
  const [ficha, setFicha] = useState<string | null>(null);
  const [drawer, setDrawer] = useState(false);
  // No teste, o condutor escolhe por qual líder jogar (?como=<id>).
  const me = teste ? (admin ? (flag?.como ?? null) : null) : realMe;
  const leader = state?.leaders.find((l) => l.id === me) ?? null;

  return (
    <main className="page">
      <TopBar
        title={leader ? `Mesa de ${leader.name}` : "Mesa do líder"}
        right={
          <>
            {state && <StatusPill s={state} online={online} />}
            {state && (
              <button className="btn btn-s" onClick={() => setDrawer(true)}>
                <span className="row gap-s">
                  <FichaIcon size={14} /> Fichas
                </span>
              </button>
            )}
            {leader && !teste && (
              <button
                className="btn btn-s"
                onClick={async () => {
                  await fetch("/api/logout", { method: "POST", body: JSON.stringify({ role: "leader" }) });
                  refresh(true);
                }}
              >
                Sair
              </button>
            )}
            <Link className="btn btn-s" href={teste ? "/?teste=1" : "/"}>
              Ver público
            </Link>
          </>
        }
      />
      {state && teste && (
        <TestBanner>
          <Link className="btn btn-s" href="/admin?teste=1">Painel do teste</Link>
        </TestBanner>
      )}
      {state && teste && admin && state.test && <TestBots s={state} post={post} />}
      {!state ? (
        <p className="muted">Carregando…</p>
      ) : teste && !admin ? (
        <div className="notice">Entre no painel do condutor neste navegador pra jogar o teste.</div>
      ) : teste && !leader ? (
        <section className="card">
          <h2 style={{ margin: 0, fontFamily: "var(--display)" }}>Jogar o teste como qual líder?</h2>
          <div className="list">
            {state.leaders.map((l) => (
              <a key={l.id} className="list-row" href={`/mesa?teste=1&como=${l.id}`} style={{ color: "var(--text)", textDecoration: "none" }}>
                <Photo src={l.photo} name={l.name} size={36} />
                <b>{l.name}</b>
              </a>
            ))}
          </div>
        </section>
      ) : !leader ? (
        <Login s={state} post={post} />
      ) : (
        <>
          <Arena s={state} me={leader.id} onFicha={setFicha} />
          <BidPanel s={state} me={leader.id} post={post} asLeader={teste} />
          <div className="two-col">
            <LogList s={state} limit={10} />
          </div>
          <details>
            <summary className="section-title" style={{ cursor: "pointer" }}>Ver times em detalhe</summary>
            <Tables s={state} highlight={leader.id} />
          </details>
          {drawer && <FichasDrawer s={state} onFicha={setFicha} onClose={() => setDrawer(false)} />}
          {ficha && <FichaModal s={state} playerId={ficha} onClose={() => setFicha(null)} />}
        </>
      )}
    </main>
  );
}

function Login({ s, post }: { s: PublicState; post: (u: string, b: unknown) => Promise<string | null> }) {
  const [leaderId, setLeaderId] = useState("");
  const [pin, setPin] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!s.leaders.length) return <p className="muted">O condutor ainda não cadastrou os líderes.</p>;
  return (
    <form
      className="card"
      style={{ maxWidth: 420, width: "100%", margin: "0 auto" }}
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setErr(await post("/api/login", { role: "leader", leaderId, pin }));
        setBusy(false);
      }}
    >
      <h2 style={{ margin: 0, fontFamily: "var(--display)" }}>Entrar na sua mesa</h2>
      <p className="muted small" style={{ margin: 0 }}>
        Escolha seu nome e digite o PIN que o condutor te passou.
      </p>
      <div className="list">
        {s.leaders.map((l) => (
          <label key={l.id} className={`list-row ${leaderId === l.id ? "is-me" : ""}`} style={{ cursor: "pointer", borderColor: leaderId === l.id ? "var(--gold)" : undefined }}>
            <input type="radio" name="leader" id={`leader-${l.id}`} checked={leaderId === l.id} onChange={() => setLeaderId(l.id)} />
            <Photo src={l.photo} name={l.name} size={36} />
            <b>{l.name}</b>
          </label>
        ))}
      </div>
      <label className="field">
        PIN
        <input
          id="pin"
          className="input input-big"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={8}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
        />
      </label>
      {err && <p className="error">{err}</p>}
      <button className="btn btn-gold btn-big" disabled={!leaderId || pin.length < 4 || busy}>
        {busy ? "Entrando…" : "Entrar"}
      </button>
    </form>
  );
}

function BidPanel({ s: ps, me, post, asLeader = false }: { s: PublicState; me: string; post: (u: string, b: unknown) => Promise<string | null>; asLeader?: boolean }) {
  const s = asState(ps);
  const [value, setValue] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const curId = s.current?.playerId ?? null;
  const top = highestBid(s);
  const base = top ? top.amount : s.config.minBid - 1;
  const max = maxBid(s, me);
  const blocker = bidBlocker(s, me);
  const next = minNextBid(s);

  // Limpa o campo quando troca o jogador.
  useEffect(() => {
    setValue("");
    setMsg(null);
  }, [curId]);

  const bid = async (amount: number) => {
    setBusy(true);
    const err = await post("/api/bid", asLeader ? { amount, leaderId: me } : { amount });
    setBusy(false);
    setMsg(err ? { ok: false, text: err } : { ok: true, text: `Lance de ${amount} enviado.` });
    if (!err) setValue("");
  };

  const typed = Number(value);
  const topName = top ? (top.leaderId === me ? "você" : s.leaders.find((l) => l.id === top.leaderId)?.name) : null;
  return (
    <section className="card bidbox bidbox-sticky dock">
      <div className="dock-info" title={`Você precisa guardar ${s.config.reserve} pontos pra cada vaga que ainda vai faltar depois da compra.`}>
        <span><b className="gold tabular">{s.points[me] ?? s.config.initialPoints}</b> pontos</span>
        <span><b className="tabular">{slotsLeft(s, me)}</b> vagas</span>
        <span>máx <b className="tabular">{max}</b></span>
        <span className="grow" />
        <span className="ellipsis">
          {top ? (
            <>
              maior <b className="gold tabular">{top.amount}</b> · {topName}
            </>
          ) : (
            "sem lances"
          )}
        </span>
      </div>
      {blocker ? (
        <div className="notice">{blocker}</div>
      ) : (
        <div className="dock-bids">
          {[1, 5, 10].map((n) => {
            const amount = base + n;
            return (
              <button key={n} className="btn btn-gold dock-quick" disabled={busy || amount > max} onClick={() => bid(amount)}>
                <b>+{n}</b>
                <small>{amount}</small>
              </button>
            );
          })}
          <form
            className="dock-free"
            onSubmit={(e) => {
              e.preventDefault();
              if (typed) bid(typed);
            }}
          >
            <input
              id="bid-value"
              className="input"
              inputMode="numeric"
              placeholder={`${next}–${max}`}
              aria-label="Valor do lance"
              value={value}
              onChange={(e) => setValue(e.target.value.replace(/\D/g, ""))}
            />
            <button className="btn btn-good" disabled={busy || !typed || typed < next || typed > max}>
              Dar lance
            </button>
          </form>
        </div>
      )}
      {msg && !msg.ok && <p className="error dock-msg">{msg.text}</p>}
    </section>
  );
}
