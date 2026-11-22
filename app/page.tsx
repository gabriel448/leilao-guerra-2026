"use client";

import Link from "next/link";
import { useState } from "react";
import { Arena } from "@/components/Arena";
import { LogList, Queue, StatusPill, Tables, TopBar } from "@/components/Board";
import { FichaIcon, FichaModal, FichasDrawer } from "@/components/Ficha";
import { useAuction } from "@/components/useAuction";

export default function PublicPage() {
  const { state, online } = useAuction();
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
            <Link className="btn btn-s" href="/mesa">
              Sou líder
            </Link>
          </>
        }
      />
      {!state ? (
        <p className="muted">Carregando o leilão…</p>
      ) : (
        <>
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
