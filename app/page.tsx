"use client";

import Link from "next/link";
import { useState } from "react";
import { Arena } from "@/components/Arena";
import { LogList, Queue, StatusPill, Tables, TestBanner, TopBar } from "@/components/Board";
import { FichaIcon, FichaModal, FichasDrawer } from "@/components/Ficha";
import { TestBots } from "@/components/TestBots";
import { useAuction, useTestFlag } from "@/components/useAuction";

export default function PublicPage() {
  const flag = useTestFlag();
  const teste = !!flag?.teste;
  const { state, online, admin, post } = useAuction(flag ? flag.teste : null);
  const [ficha, setFicha] = useState<string | null>(null);
  const [drawer, setDrawer] = useState(false);
  return (
    <main className="page">
      <TopBar
        title="Leilão das facções"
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
            <Link className="btn btn-s" href={teste ? `/mesa?teste=1${state?.test?.human ? `&como=${state.test.human}` : ""}` : "/mesa"}>
              Sou líder
            </Link>
            <Link className="btn btn-s" href={teste ? "/admin?teste=1" : "/admin"}>
              {admin ? "Painel" : "Condutor"}
            </Link>
          </>
        }
      />
      {!state ? (
        <p className="muted">Carregando o leilão…</p>
      ) : (
        <>
          {teste && (
            <TestBanner>
              <Link className="btn btn-s" href="/admin?teste=1">Painel do teste</Link>
            </TestBanner>
          )}
          {teste && !state.test && <p className="muted">Nenhum teste rodando. Monte um na aba Testes do painel.</p>}
          {teste && admin && state.test && <TestBots s={state} post={post} />}
          <Arena s={state} onFicha={setFicha} />
          <div className="two-col">
            <Queue s={state} onFicha={setFicha} />
            <LogList s={state} />
          </div>
          <details>
            <summary className="section-title" style={{ cursor: "pointer" }}>Ver times em detalhe</summary>
            <Tables s={state} />
          </details>
          {drawer && <FichasDrawer s={state} onFicha={setFicha} onClose={() => setDrawer(false)} />}
          {ficha && <FichaModal s={state} playerId={ficha} onClose={() => setFicha(null)} />}
        </>
      )}
    </main>
  );
}
