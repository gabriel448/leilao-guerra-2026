"use client";

import Link from "next/link";
import { useState } from "react";
import { ClassBadge, LogList, Photo, StatusPill, Tables, TestBanner, TopBar, asState } from "@/components/Board";
import { Arena } from "@/components/Arena";
import { FichaModal } from "@/components/Ficha";
import { PhotoCropper } from "@/components/PhotoCropper";
import { TestBots } from "@/components/TestBots";
import { useAuction, useTestFlag } from "@/components/useAuction";
import { highestBid, isSold, leaderById, maxBid, playerById, rosterOf, slotsLeft } from "@/lib/auction";
import { CLASSES, type Cls, type Leader, type Player, type PublicState } from "@/lib/types";

type Post = (url: string, body: unknown) => Promise<string | null>;
type Act = (body: Record<string, unknown>, okText?: string) => Promise<boolean>;

const TABS = ["Leilão", "Jogadores", "Líderes", "Times", "Ajustes", "Testes"] as const;
const TEST_TABS = ["Leilão", "Times", "Testes"] as const;
type TabName = (typeof TABS)[number];

export default function AdminPage() {
  const flag = useTestFlag();
  const teste = !!flag?.teste;
  const { state, admin, online, memory, post, refresh } = useAuction(flag ? flag.teste : null);
  const [tab, setTab] = useState<TabName>("Leilão");
  const tabs: readonly TabName[] = teste ? TEST_TABS : TABS;
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const act: Act = async (body, okText) => {
    const err = await post("/api/admin", body);
    setMsg(err ? { ok: false, text: err } : okText ? { ok: true, text: okText } : null);
    return !err;
  };

  return (
    <main className="page">
      <TopBar
        title={teste ? "Condutor · teste" : "Painel do condutor"}
        right={
          <>
            {state && <StatusPill s={state} online={online} />}
            <Link className="btn btn-s" href={teste ? "/?teste=1" : "/"}>
              Ver público
            </Link>
            {admin && !teste && (
              <button
                className="btn btn-s"
                onClick={async () => {
                  await fetch("/api/logout", { method: "POST", body: JSON.stringify({ role: "admin" }) });
                  refresh(true);
                }}
              >
                Sair
              </button>
            )}
          </>
        }
      />
      {!state ? (
        <p className="muted">Carregando…</p>
      ) : !admin ? (
        <AdminLogin post={post} refresh={refresh} />
      ) : (
        <>
          {teste && (
            <TestBanner>
              <a className="btn btn-s" href="/admin">Voltar pro leilão de verdade</a>
            </TestBanner>
          )}
          {teste && state.test && <TestBots s={state} post={post} />}
          {teste && !state.test ? (
            <p className="muted">Nenhum teste rodando. Monte um na aba Testes.</p>
          ) : null}
          <nav className="tabs" role="tablist">
            {tabs.map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} className="tab" onClick={() => { setTab(t); setMsg(null); }}>
                {t}
              </button>
            ))}
          </nav>
          {memory && (
            <div className="notice">
              O banco (Upstash Redis) não está conectado. O site funciona, mas nada fica salvo: some ao reiniciar. Conecte o Redis na Vercel antes do leilão.
            </div>
          )}
          {msg && <p className={msg.ok ? "ok" : "error"}>{msg.text}</p>}
          {tab === "Leilão" && <AuctionTab s={state} act={act} />}
          {tab === "Jogadores" && <PlayersTab s={state} act={act} setMsg={setMsg} />}
          {tab === "Líderes" && <LeadersTab s={state} act={act} setMsg={setMsg} />}
          {tab === "Times" && <TeamsTab s={state} act={act} />}
          {tab === "Ajustes" && <SettingsTab s={state} act={act} post={post} />}
          {tab === "Testes" && <TestsTab inTest={teste} />}
        </>
      )}
    </main>
  );
}

function AdminLogin({ post, refresh }: { post: Post; refresh: (f?: boolean) => Promise<void> }) {
  const [pw, setPw] = useState("");
  const [err, setErr] = useState<string | null>(null);
  return (
    <form
      className="card"
      style={{ maxWidth: 380, width: "100%", margin: "0 auto" }}
      onSubmit={async (e) => {
        e.preventDefault();
        const e2 = await post("/api/login", { role: "admin", password: pw });
        setErr(e2);
        if (!e2) refresh(true);
      }}
    >
      <h2 style={{ margin: 0, fontFamily: "var(--display)" }}>Entrar como condutor</h2>
      <label className="field">
        Senha
        <input id="admin-pw" className="input" type="password" value={pw} onChange={(e) => setPw(e.target.value)} />
      </label>
      {err && <p className="error">{err}</p>}
      <button className="btn btn-gold">Entrar</button>
    </form>
  );
}

/** Botão que pede confirmação na própria tela antes de agir. */
function Confirm({ label, question, onYes, danger = true, className = "" }: { label: string; question?: string; onYes: () => void; danger?: boolean; className?: string }) {
  const [ask, setAsk] = useState(false);
  if (!ask)
    return (
      <button className={`btn ${danger ? "btn-bad" : "btn-gold"} ${className}`} onClick={() => setAsk(true)}>
        {label}
      </button>
    );
  return (
    <div className="confirm">
      <span>{question ?? "Tem certeza?"}</span>
      <button className="btn btn-s btn-gold" onClick={() => { setAsk(false); onYes(); }}>
        Sim
      </button>
      <button className="btn btn-s" onClick={() => setAsk(false)}>
        Cancelar
      </button>
    </div>
  );
}

// ---------------- Leilão ----------------

function AuctionTab({ s: ps, act }: { s: PublicState; act: Act }) {
  const s = asState(ps);
  const [assignTo, setAssignTo] = useState("");
  const [assignPrice, setAssignPrice] = useState("");
  const [force, setForce] = useState(false);
  const [ficha, setFicha] = useState<string | null>(null);

  if (!s.started) {
    const noPin = s.leaders.filter((l) => !s.pins[l.id]);
    const cab = s.players.filter((p) => p.cabeca).length;
    const total = s.leaders.length * s.config.buySlots;
    return (
      <section className="card">
        <h2 style={{ margin: 0, fontFamily: "var(--display)" }}>Antes de começar</h2>
        <ul className="soft" style={{ margin: 0, paddingLeft: 18 }}>
          <li>{s.leaders.length} líderes cadastrados{noPin.length ? ` (sem PIN: ${noPin.map((l) => l.name).join(", ")})` : ""}</li>
          <li>
            {s.players.length} jogadores no leilão, {cab} cabeça(s) de chave. Vagas nas mesas: {total}.
          </li>
          <li>
            Cada líder começa com {s.config.initialPoints} pontos e guarda {s.config.reserve} por vaga.
          </li>
        </ul>
        {s.players.length !== total && (
          <div className="notice">
            Tem {s.players.length} jogadores para {total} vagas.{" "}
            {s.players.length > total ? "Vai sobrar gente sem time." : "Algum time vai ficar incompleto."}
          </div>
        )}
        <p className="muted small" style={{ margin: 0 }}>
          Ao iniciar, os pontos são zerados pro valor inicial e a fila é sorteada: cabeças de chave primeiro, depois o resto.
        </p>
        <Confirm label="Iniciar leilão" question="Iniciar o leilão agora?" danger={false} className="btn-big" onYes={() => act({ action: "start" }, "Leilão iniciado.")} />
      </section>
    );
  }

  const cur = s.current ? playerById(s, s.current.playerId) : null;
  const top = highestBid(s);
  const nextP = s.queue[0] ? playerById(s, s.queue[0]) : null;

  return (
    <>
      <Arena s={ps} onFicha={setFicha} />
      {ficha && <FichaModal s={ps} playerId={ficha} onClose={() => setFicha(null)} />}
      <section className="card bidbox bidbox-sticky dock dock-admin">
        {cur ? (
          <>
            <button className="btn btn-good dock-main" disabled={!top} onClick={() => act({ action: "sell" })}>
              {top ? `Vendido! ${leaderById(s, top.leaderId)?.name} · ${top.amount}` : "Esperando lance…"}
            </button>
            <div className="dock-tools">
              <button className="btn btn-s" disabled={!s.current!.bids.length} onClick={() => act({ action: "undoBid" })} title="Tirar o último lance">
                Tirar lance
              </button>
              <button className="btn btn-s" onClick={() => act({ action: "pause", paused: !s.current!.paused })}>
                {s.current!.paused ? "Liberar" : "Pausar"}
              </button>
              <button className="btn btn-s" onClick={() => act({ action: "skip" })} title="Vai pro fim da fila">
                Pular
              </button>
              <button className="btn btn-s" onClick={() => act({ action: "toFront" })} title="Fecha sem vender e volta pro começo da fila">
                Fechar
              </button>
            </div>
          </>
        ) : s.finished ? (
          <p className="ok" style={{ margin: 0 }}>Leilão encerrado. Pra corrigir algo, use a aba Times ou o Desfazer.</p>
        ) : (
          <button className="btn btn-gold dock-main" onClick={() => act({ action: "open" })}>
            {nextP ? `Abrir próximo: ${nextP.name}` : "Encerrar leilão"}
          </button>
        )}
      </section>
      <section className="card">
        {cur && (
            <details>
              <summary className="soft" style={{ cursor: "pointer" }}>
                Atribuir na mão (moeda, correção)
              </summary>
              <div className="row gap-s wrap" style={{ marginTop: 10 }}>
                <select id="assign-to" className="input" value={assignTo} onChange={(e) => setAssignTo(e.target.value)}>
                  <option value="">Escolha o líder</option>
                  {s.leaders.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name} (máx. {maxBid(s, l.id)}, {slotsLeft(s, l.id)} vagas)
                    </option>
                  ))}
                </select>
                <input id="assign-price" className="input" style={{ width: 110 }} inputMode="numeric" placeholder="Preço" value={assignPrice} onChange={(e) => setAssignPrice(e.target.value.replace(/\D/g, ""))} />
                <label className="row gap-s small soft">
                  <input id="assign-force" type="checkbox" checked={force} onChange={(e) => setForce(e.target.checked)} /> ignorar regras
                </label>
                <button
                  className="btn btn-gold"
                  disabled={!assignTo || assignPrice === ""}
                  onClick={async () => {
                    if (await act({ action: "assign", leaderId: assignTo, price: Number(assignPrice), force })) {
                      setAssignPrice("");
                      setForce(false);
                    }
                  }}
                >
                  Atribuir
                </button>
              </div>
            </details>
        )}
        <div className="row gap-s wrap">
          <Confirm label="Desfazer última ação" question="Voltar pra antes da última venda/ação?" onYes={() => act({ action: "undo" }, "Desfeito.")} />
        </div>
      </section>

      <section className="card">
        <div className="row gap-s">
          <h3 className="section-title grow" style={{ margin: 0 }}>
            Fila ({s.queue.length})
          </h3>
          <button className="btn btn-s" onClick={() => act({ action: "queueShuffle" })}>
            Sortear de novo
          </button>
        </div>
        <div className="list">
          {s.queue.map((id, i) => {
            const p = playerById(s, id);
            if (!p) return null;
            return (
              <div key={id} className="list-row">
                <span className="muted tabular" style={{ width: 22 }}>{i + 1}</span>
                <Photo src={p.photo} name={p.name} cls={p.cls} size={32} />
                <span className="grow ellipsis">
                  {p.name} {p.cabeca && <span className="star">★</span>}
                </span>
                <ClassBadge cls={p.cls} />
                <button className="btn btn-s" disabled={i === 0} onClick={() => act({ action: "queueMove", playerId: id, dir: -1 })} aria-label="Subir">↑</button>
                <button className="btn btn-s" disabled={i === s.queue.length - 1} onClick={() => act({ action: "queueMove", playerId: id, dir: 1 })} aria-label="Descer">↓</button>
                <button className="btn btn-s" disabled={!!s.current} onClick={() => act({ action: "open", playerId: id })}>
                  Abrir agora
                </button>
              </div>
            );
          })}
        </div>
      </section>
      <Tables s={ps} />
      <LogList s={ps} limit={40} />
    </>
  );
}

// ---------------- foto ----------------

async function uploadBlob(blob: Blob): Promise<{ url?: string; error?: string }> {
  try {
    const fd = new FormData();
    fd.append("file", new File([blob], "foto.jpg", { type: "image/jpeg" }));
    const res = await fetch("/api/upload", { method: "POST", body: fd });
    const data = await res.json();
    return res.ok ? { url: data.url } : { error: data.error ?? "Falha no envio." };
  } catch {
    return { error: "Sem conexão com o servidor." };
  }
}

/** Escolher foto abre o editor (posição, zoom, giro) antes de enviar. "Ajustar" reabre a foto atual. */
function PhotoButton({ title, current, onUrl }: { title: string; current?: string; onUrl: (url: string) => void }) {
  const [src, setSrc] = useState<string | null>(null);
  const close = () => {
    if (src?.startsWith("blob:")) URL.revokeObjectURL(src);
    setSrc(null);
  };
  return (
    <>
      <span className="btn btn-s file-btn">
        {current ? "Trocar foto" : "Foto"}
        <input
          type="file"
          accept="image/*"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) setSrc(URL.createObjectURL(f));
          }}
        />
      </span>
      {current && (
        <button className="btn btn-s" onClick={() => setSrc(current)}>
          Ajustar
        </button>
      )}
      {src && (
        <PhotoCropper
          src={src}
          title={title}
          onCancel={close}
          onDone={async (blob) => {
            const r = await uploadBlob(blob);
            if (!r.url) return r.error ?? "Falha no envio.";
            onUrl(r.url);
            close();
            return null;
          }}
        />
      )}
    </>
  );
}

// ---------------- Jogadores ----------------

function PlayersTab({ s: ps, act, setMsg }: { s: PublicState; act: Act; setMsg: (m: { ok: boolean; text: string } | null) => void }) {
  const s = asState(ps);
  const [name, setName] = useState("");
  const [cls, setCls] = useState<Cls>("");
  const [cab, setCab] = useState(false);
  const [bulk, setBulk] = useState("");
  return (
    <>
      <form
        className="card"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await act({ action: "player", player: { name, cls, cabeca: cab } }, `${name} adicionado.`)) {
            setName("");
            setCab(false);
          }
        }}
      >
        <h3 className="section-title" style={{ margin: 0 }}>Adicionar jogador</h3>
        <div className="row gap-s wrap">
          <input id="new-player-name" className="input grow" placeholder="Nome / nick" value={name} onChange={(e) => setName(e.target.value)} />
          <select id="new-player-cls" className="input" value={cls} onChange={(e) => setCls(e.target.value as Cls)}>
            {CLASSES.map((c) => (
              <option key={c} value={c}>{c || "Sem classe"}</option>
            ))}
          </select>
          <label className="row gap-s small soft">
            <input id="new-player-cab" type="checkbox" checked={cab} onChange={(e) => setCab(e.target.checked)} /> cabeça de chave
          </label>
          <button className="btn btn-gold" disabled={!name.trim()}>Adicionar</button>
        </div>
      </form>

      <section className="card">
        <h3 className="section-title" style={{ margin: 0 }}>Jogadores do leilão ({s.players.length})</h3>
        <p className="muted small" style={{ margin: 0 }}>Os líderes não entram aqui: eles são cadastrados na aba Líderes.</p>
        <div className="list">
          {s.players.map((p) => (
            <PlayerRow key={p.id} p={p} s={ps} act={act} setMsg={setMsg} />
          ))}
          {!s.players.length && <p className="muted">Nenhum jogador ainda.</p>}
        </div>
      </section>

      <section className="card">
        <h3 className="section-title" style={{ margin: 0 }}>Colar uma lista</h3>
        <p className="muted small" style={{ margin: 0 }}>
          Um por linha: <code>Nome;Classe;cabeça</code>. Ex.: <code>Sousa;S+;sim</code> ou só <code>Kevin;S</code>.
        </p>
        <textarea id="bulk" className="input" value={bulk} onChange={(e) => setBulk(e.target.value)} />
        <div className="row gap-s wrap">
          <button className="btn btn-gold" disabled={!bulk.trim()} onClick={async () => { if (await act({ action: "bulkPlayers", text: bulk }, "Lista adicionada.")) setBulk(""); }}>
            Adicionar lista
          </button>
          {!s.started && (
            <Confirm label="Carregar lista da Guerra 2026" question="Isso substitui os jogadores cadastrados. Continuar?" onYes={() => act({ action: "preset" }, "Lista carregada.")} />
          )}
        </div>
      </section>
    </>
  );
}

function PlayerRow({ p, s: ps, act, setMsg }: { p: Player; s: PublicState; act: Act; setMsg: (m: { ok: boolean; text: string } | null) => void }) {
  const s = asState(ps);
  const [name, setName] = useState(p.name);
  const status = s.current?.playerId === p.id ? "em leilão" : isSold(s, p.id) ? `vendido` : s.started ? "na fila" : "";
  const save = (patch: Partial<Player>) => act({ action: "player", player: { id: p.id, name, cls: p.cls, cabeca: p.cabeca, ...patch } });
  return (
    <div className="list-row">
      <Photo src={p.photo} name={p.name} cls={p.cls} size={44} />
      <input id={`pname-${p.id}`} className="input grow" style={{ minWidth: 140 }} value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name !== p.name && save({ name })} />
      <select id={`pcls-${p.id}`} className="input" value={p.cls} onChange={(e) => save({ cls: e.target.value as Cls })}>
        {CLASSES.map((c) => (
          <option key={c} value={c}>{c || "Sem classe"}</option>
        ))}
      </select>
      <label className="row gap-s small soft">
        <input id={`pcab-${p.id}`} type="checkbox" checked={p.cabeca} onChange={(e) => save({ cabeca: e.target.checked })} /> cabeça
      </label>
      <PhotoButton title={p.name} current={p.photo} onUrl={(url) => save({ photo: url })} />
      {p.photo && <button className="btn btn-s" onClick={() => save({ photo: "" })}>Tirar foto</button>}
      {status && <span className="muted small">{status}</span>}
      <Confirm label="Apagar" question={`Apagar ${p.name}?`} onYes={() => act({ action: "deletePlayer", id: p.id })} className="btn-s" />
      <FichaEditor p={p} save={save} />
    </div>
  );
}

/** Editor da ficha: características (uma por linha) e resumo. */
function FichaEditor({ p, save }: { p: Player; save: (patch: Partial<Player>) => Promise<boolean> }) {
  const [traits, setTraits] = useState((p.traits ?? []).join("\n"));
  const [summary, setSummary] = useState(p.summary ?? "");
  const [saved, setSaved] = useState(false);
  const dirty = traits !== (p.traits ?? []).join("\n") || summary !== (p.summary ?? "");
  return (
    <details className="ficha-editor" style={{ width: "100%" }}>
      <summary className="soft small" style={{ cursor: "pointer" }}>
        Ficha {p.traits?.length || p.summary ? `(${p.traits?.length ?? 0} características)` : "(vazia)"}
      </summary>
      <div className="col gap-s" style={{ marginTop: 8 }}>
        <label className="field">
          Características (uma por linha, até 6)
          <textarea id={`ptraits-${p.id}`} className="input" style={{ minHeight: 80, fontFamily: "var(--body)" }} value={traits} onChange={(e) => { setTraits(e.target.value); setSaved(false); }} />
        </label>
        <label className="field">
          Resumo
          <textarea id={`psum-${p.id}`} className="input" style={{ minHeight: 70, fontFamily: "var(--body)" }} value={summary} onChange={(e) => { setSummary(e.target.value); setSaved(false); }} />
        </label>
        <div className="row gap-s">
          <button
            className="btn btn-s btn-gold"
            disabled={!dirty}
            onClick={async () => {
              const ok = await save({ traits: traits.split("\n").map((t) => t.trim()).filter(Boolean), summary });
              setSaved(ok);
            }}
          >
            Salvar ficha
          </button>
          {saved && !dirty && <span className="ok small">Ficha salva.</span>}
        </div>
      </div>
    </details>
  );
}

// ---------------- Líderes ----------------

function LeadersTab({ s: ps, act, setMsg }: { s: PublicState; act: Act; setMsg: (m: { ok: boolean; text: string } | null) => void }) {
  const s = asState(ps);
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  return (
    <>
      <form
        className="card"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await act({ action: "leader", leader: { name, pin } }, `${name} adicionado.`)) {
            setName("");
            setPin("");
          }
        }}
      >
        <h3 className="section-title" style={{ margin: 0 }}>Adicionar líder</h3>
        <div className="row gap-s wrap">
          <input id="new-leader-name" className="input grow" placeholder="Nome" value={name} onChange={(e) => setName(e.target.value)} />
          <input id="new-leader-pin" className="input" style={{ width: 130 }} inputMode="numeric" placeholder="PIN (4 a 8 números)" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
          <button className="btn btn-gold" disabled={!name.trim() || pin.length < 4}>Adicionar</button>
        </div>
      </form>
      <section className="card">
        <h3 className="section-title" style={{ margin: 0 }}>Líderes ({s.leaders.length})</h3>
        <p className="muted small" style={{ margin: 0 }}>
          Passe o PIN pra cada líder no privado. Trocar o PIN desconecta quem estava usando o antigo.
        </p>
        <div className="list">
          {s.leaders.map((l) => (
            <LeaderRow key={l.id} l={l} pin={s.pins[l.id] ?? ""} act={act} setMsg={setMsg} />
          ))}
        </div>
      </section>
    </>
  );
}

function LeaderRow({ l, pin: savedPin, act, setMsg }: { l: Leader; pin: string; act: Act; setMsg: (m: { ok: boolean; text: string } | null) => void }) {
  const [name, setName] = useState(l.name);
  const [pin, setPin] = useState(savedPin);
  const dirty = name !== l.name || pin !== savedPin;
  return (
    <div className="list-row">
      <Photo src={l.photo} name={l.name} size={44} />
      <input id={`lname-${l.id}`} className="input grow" style={{ minWidth: 140 }} value={name} onChange={(e) => setName(e.target.value)} />
      <label className="row gap-s small soft">
        PIN
        <input id={`lpin-${l.id}`} className="input" style={{ width: 110 }} inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
      </label>
      {!savedPin && <span className="error small">sem PIN</span>}
      <button className="btn btn-s btn-gold" disabled={!dirty} onClick={() => act({ action: "leader", leader: { id: l.id, name, pin } }, "Líder salvo.")}>
        Salvar
      </button>
      <PhotoButton title={l.name} current={l.photo} onUrl={(url) => act({ action: "leader", leader: { id: l.id, name: l.name, photo: url } })} />
      <Confirm label="Apagar" question={`Apagar ${l.name}?`} onYes={() => act({ action: "deleteLeader", id: l.id })} className="btn-s" />
    </div>
  );
}

// ---------------- Times ----------------

function TeamsTab({ s: ps, act }: { s: PublicState; act: Act }) {
  const s = asState(ps);
  return (
    <div className="tables">
      {s.leaders.map((l) => (
        <TeamCard key={`${l.id}-${s.points[l.id] ?? 0}`} s={ps} leaderId={l.id} act={act} />
      ))}
      {!s.started && <p className="muted">Os times aparecem aqui depois que o leilão começa.</p>}
    </div>
  );
}

function TeamCard({ s: ps, leaderId, act }: { s: PublicState; leaderId: string; act: Act }) {
  const s = asState(ps);
  const l = leaderById(s, leaderId)!;
  const [pts, setPts] = useState(String(s.points[leaderId] ?? ""));
  return (
    <article className="table-card">
      <header className="row gap-s">
        <Photo src={l.photo} name={l.name} size={40} />
        <b className="grow table-name">{l.name}</b>
        <span className="gold tabular" style={{ fontFamily: "var(--display)", fontSize: 24 }}>{s.points[leaderId] ?? 0}</span>
      </header>
      <div className="row gap-s">
        <input id={`pts-${leaderId}`} className="input grow" inputMode="numeric" value={pts} onChange={(e) => setPts(e.target.value.replace(/[^\d-]/g, ""))} />
        <button className="btn btn-s btn-gold" disabled={pts === "" || Number(pts) === s.points[leaderId]} onClick={() => act({ action: "setPoints", leaderId, points: Number(pts) }, "Pontos ajustados.")}>
          Salvar pontos
        </button>
      </div>
      {s.bonus[leaderId] ? <div className="bonus">Recebeu {s.bonus[leaderId]} de bônus</div> : null}
      <ul className="roster">
        {rosterOf(s, leaderId).map((sale) => {
          const p = playerById(s, sale.playerId);
          return (
            <li key={sale.playerId} style={{ flexWrap: "wrap" }}>
              <span className="grow ellipsis">
                {p?.name} {p?.cabeca && <span className="star">★</span>} · <b>{sale.price}</b>
              </span>
              <Confirm label="Tirar" question={`Devolver ${sale.price} pontos?`} danger onYes={() => act({ action: "removeSale", playerId: sale.playerId, refund: true }, "Jogador voltou pra fila.")} className="btn-s" />
            </li>
          );
        })}
        {!rosterOf(s, leaderId).length && <li className="empty muted">Sem jogadores</li>}
      </ul>
      <p className="muted small" style={{ margin: 0 }}>
        "Tirar" devolve os pontos e põe o jogador no começo da fila. Pra tirar sem devolver, ajuste os pontos depois.
      </p>
    </article>
  );
}

// ---------------- Ajustes ----------------

function SettingsTab({ s: ps, act, post }: { s: PublicState; act: Act; post: Post }) {
  const s = asState(ps);
  const [cfg, setCfg] = useState({ ...s.config });
  const [backup, setBackup] = useState("");
  const [imp, setImp] = useState("");
  const field = (k: keyof typeof cfg, label: string) => (
    <label className="field">
      {label}
      <input id={`cfg-${k}`} className="input" inputMode="numeric" value={String(cfg[k])} onChange={(e) => setCfg({ ...cfg, [k]: Number(e.target.value.replace(/\D/g, "")) || 0 })} />
    </label>
  );
  return (
    <div className="two-col">
      <section className="card">
        <h3 className="section-title" style={{ margin: 0 }}>Regras</h3>
        {field("initialPoints", "Pontos iniciais de cada líder")}
        {field("reserve", "Pontos a guardar por vaga que vai faltar")}
        {field("buySlots", "Jogadores que cada líder compra")}
        {field("minBid", "Lance mínimo")}
        {s.started && <div className="notice">O leilão já começou. Mudar os pontos iniciais só vale se você zerar o leilão.</div>}
        <button className="btn btn-gold" onClick={() => act({ action: "config", config: cfg }, "Regras salvas.")}>Salvar regras</button>
      </section>
      <section className="card">
        <h3 className="section-title" style={{ margin: 0 }}>Backup</h3>
        <p className="muted small" style={{ margin: 0 }}>Gere um backup antes de começar e guarde o texto. Dá pra colar de volta se algo der muito errado.</p>
        <button
          className="btn"
          onClick={async () => {
            const res = await fetch("/api/state", { cache: "no-store" });
            const data = await res.json();
            setBackup(JSON.stringify(data.state, null, 1));
          }}
        >
          Gerar backup
        </button>
        {backup && <textarea id="backup-out" className="input" readOnly value={backup} onFocus={(e) => e.target.select()} />}
        <label className="field">
          Restaurar backup
          <textarea id="backup-in" className="input" value={imp} onChange={(e) => setImp(e.target.value)} placeholder="Cole aqui o texto do backup" />
        </label>
        <Confirm
          label="Restaurar"
          question="Substituir tudo pelo backup?"
          onYes={async () => {
            try {
              const parsed = JSON.parse(imp);
              const err = await post("/api/admin", { action: "import", state: parsed });
              if (!err) setImp("");
            } catch {
              /* texto inválido: o botão só confirma */
            }
          }}
        />
        <h3 className="section-title" style={{ margin: "8px 0 0" }}>Zerar</h3>
        <Confirm label="Zerar leilão (mantém cadastro)" question="Apagar vendas, pontos e fila?" onYes={() => act({ action: "resetAuction" }, "Leilão zerado.")} />
        <Confirm label="Apagar tudo" question="Apagar jogadores, líderes e leilão?" onYes={() => act({ action: "wipe" }, "Tudo apagado.")} />
      </section>
    </div>
  );
}

const SPEEDS = [
  { v: 0.5, label: "Devagar" },
  { v: 1, label: "Normal" },
  { v: 2, label: "Rápido" },
  { v: 3, label: "Turbo" },
];

/** Aba de testes: monta um leilão à parte, com bots nos outros líderes. */
function TestsTab({ inTest }: { inTest: boolean }) {
  const real = useAuction(false);
  const sb = useAuction(true);
  const [role, setRole] = useState<"condutor" | "lider">("condutor");
  const [human, setHuman] = useState<string>("");
  const [autoConduct, setAutoConduct] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const leaders = real.state?.leaders ?? [];
  const t = sb.state ? asState(sb.state) : null;
  const cfg = t?.test ?? null;

  const run = async (body: Record<string, unknown>, okText: string) => {
    setBusy(true);
    const err = await sb.post("/api/admin", body);
    setBusy(false);
    setMsg(err ? { ok: false, text: err } : { ok: true, text: okText });
    return !err;
  };

  const start = async () => {
    const h = role === "lider" ? human || leaders[0]?.id || null : null;
    const ok = await run({ action: "testSetup", test: { human: h, autoConduct: role === "lider" ? true : autoConduct, speed } }, "Mesa de testes montada.");
    if (ok) window.location.href = h ? `/mesa?teste=1&como=${h}` : "/admin?teste=1";
  };

  const sold = t ? t.sales.length : 0;
  const total = t ? t.players.length : 0;
  const humanName = cfg?.human ? t?.leaders.find((l) => l.id === cfg.human)?.name : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {msg && <p className={msg.ok ? "ok" : "error"}>{msg.text}</p>}

      {t && cfg && (
        <section className="card">
          <h2 style={{ margin: 0, fontFamily: "var(--display)" }}>Teste rodando</h2>
          <p className="muted" style={{ margin: "6px 0 12px" }}>
            Você é {humanName ? <b>{humanName}</b> : <b>o condutor</b>}
            {!humanName && (cfg.autoConduct ? " (bots abrem e fecham sozinhos)" : " (você abre e fecha os lotes)")}.{" "}
            {t.finished ? "Leilão terminou." : `${sold} de ${total} jogadores vendidos.`}
          </p>
          <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
            {humanName ? (
              <a className="btn btn-gold" href={`/mesa?teste=1&como=${cfg.human}`}>Jogar como {humanName}</a>
            ) : (
              !inTest && <a className="btn btn-gold" href="/admin?teste=1">Conduzir o teste</a>
            )}
            <a className="btn" href="/?teste=1">Ver como público</a>
            {humanName && !inTest && <a className="btn" href="/admin?teste=1">Ver painel do teste</a>}
          </div>
          <div className="row" style={{ flexWrap: "wrap", gap: 8, marginTop: 12, alignItems: "center" }}>
            <span className="muted">Velocidade dos bots:</span>
            {SPEEDS.map((x) => (
              <button key={x.v} className={`btn btn-s ${cfg.speed === x.v ? "btn-gold" : ""}`} disabled={busy} onClick={() => run({ action: "testConfig", test: { speed: x.v } }, `Velocidade: ${x.label}.`)}>
                {x.label}
              </button>
            ))}
          </div>
          {!humanName && (
            <label className="row" style={{ gap: 8, marginTop: 12, alignItems: "center" }}>
              <input type="checkbox" checked={cfg.autoConduct} disabled={busy} onChange={(e) => run({ action: "testConfig", test: { autoConduct: e.target.checked } }, e.target.checked ? "Bots conduzindo." : "Você conduz agora.")} />
              Bots abrem e fecham os lotes por mim
            </label>
          )}
          <div className="row" style={{ flexWrap: "wrap", gap: 8, marginTop: 14 }}>
            <button className="btn" disabled={busy} onClick={() => run({ action: "testSetup", test: cfg }, "Teste recomeçado do zero.")}>Recomeçar</button>
            <Confirm label="Encerrar teste" question="Apagar a mesa de testes?" onYes={() => run({ action: "testStop" }, "Teste encerrado.")} />
          </div>
          {!inTest && <TestBots s={sb.state!} post={sb.post} />}
        </section>
      )}

      <section className="card">
        <h2 style={{ margin: 0, fontFamily: "var(--display)" }}>{cfg ? "Montar outro teste" : "Montar um teste"}</h2>
        <p className="muted" style={{ margin: "6px 0 12px" }}>
          Copia os jogadores e líderes cadastrados e roda um leilão inteiro à parte, com bots nos outros lugares. O leilão de verdade não muda.
        </p>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
            <button className={`btn ${role === "condutor" ? "btn-gold" : ""}`} onClick={() => setRole("condutor")}>Ser o condutor</button>
            <button className={`btn ${role === "lider" ? "btn-gold" : ""}`} onClick={() => setRole("lider")}>Ser um líder</button>
          </div>
          {role === "condutor" ? (
            <label className="row" style={{ gap: 8, alignItems: "center" }}>
              <input type="checkbox" checked={autoConduct} onChange={(e) => setAutoConduct(e.target.checked)} />
              Bots abrem e fecham os lotes (só assistir)
            </label>
          ) : (
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              {leaders.map((l) => (
                <button key={l.id} className={`btn btn-s ${(human || leaders[0]?.id) === l.id ? "btn-gold" : ""}`} onClick={() => setHuman(l.id)}>
                  {l.name}
                </button>
              ))}
            </div>
          )}
          <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <span className="muted">Velocidade:</span>
            {SPEEDS.map((x) => (
              <button key={x.v} className={`btn btn-s ${speed === x.v ? "btn-gold" : ""}`} onClick={() => setSpeed(x.v)}>
                {x.label}
              </button>
            ))}
          </div>
          <div>
            <button className="btn btn-gold" disabled={busy || leaders.length < 2} onClick={start}>Começar teste</button>
          </div>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            Os bots jogam enquanto uma tela do teste estiver aberta e visível neste navegador. No modo líder, a mesa já entra direto, sem PIN.
          </p>
        </div>
      </section>
    </div>
  );
}
