"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PublicState, StateResponse } from "@/lib/types";

/** Busca o estado do leilão a cada segundo (a cada 5 com a aba escondida). */
export function useAuction() {
  const [state, setState] = useState<PublicState | null>(null);
  const [me, setMe] = useState<string | null>(null);
  const [admin, setAdmin] = useState(false);
  const [online, setOnline] = useState(true);
  const [memory, setMemory] = useState(false);
  const version = useRef<number | null>(null);

  const apply = useCallback((r: StateResponse) => {
    if (r.state) {
      version.current = r.version;
      setState(r.state);
      setMe(r.me);
    }
    setAdmin(r.admin);
    if (r.memory !== undefined) setMemory(r.memory);
  }, []);

  const refresh = useCallback(
    async (force = false) => {
      try {
        const q = !force && version.current !== null ? `?v=${version.current}` : "";
        const res = await fetch(`/api/state${q}`, { cache: "no-store" });
        if (!res.ok) throw new Error();
        apply((await res.json()) as StateResponse);
        setOnline(true);
      } catch {
        setOnline(false);
      }
    },
    [apply],
  );

  useEffect(() => {
    let alive = true;
    let t: ReturnType<typeof setTimeout>;
    const loop = async () => {
      await refresh();
      if (!alive) return;
      t = setTimeout(loop, document.hidden ? 5000 : 1000);
    };
    loop();
    const onVis = () => {
      if (!document.hidden) refresh();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      alive = false;
      clearTimeout(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [refresh]);

  /** POST numa rota da API; atualiza o estado com a resposta. Devolve a mensagem de erro, se houver. */
  const post = useCallback(
    async (url: string, body: unknown): Promise<string | null> => {
      try {
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        const data = await res.json();
        if (!res.ok) return data.error ?? "Algo deu errado.";
        if (data.state) apply(data as StateResponse);
        else await refresh(true);
        return null;
      } catch {
        return "Sem conexão com o servidor.";
      }
    },
    [apply, refresh],
  );

  return { state, me, admin, online, memory, refresh, post };
}
