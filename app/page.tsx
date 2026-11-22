"use client";

import Link from "next/link";
import { CurrentLot, LogList, Queue, StatusPill, Tables, TopBar } from "@/components/Board";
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
          <CurrentLot s={state} />
          <Tables s={state} />
          <div className="two-col">
            <Queue s={state} />
            <LogList s={state} />
          </div>
        </>
      )}
    </main>
  );
}
