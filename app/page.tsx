"use client";

import Link from "next/link";
import { Arena } from "@/components/Arena";
import { LogList, Queue, StatusPill, Tables, TopBar } from "@/components/Board";
import { useAuction } from "@/components/useAuction";

export default function PublicPage() {
  const { state, online } = useAuction();
  return (
    <main className="page">
      <TopBar
        title="Leilão das facções"
        right={
          <>
            {state && <StatusPill s={state} online={online} />}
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
          <Arena s={state} />
          <div className="two-col">
            <Queue s={state} />
            <LogList s={state} />
          </div>
          <details>
            <summary className="section-title" style={{ cursor: "pointer" }}>Ver times em detalhe</summary>
            <Tables s={state} />
          </details>
        </>
      )}
    </main>
  );
}
