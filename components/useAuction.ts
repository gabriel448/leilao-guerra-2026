"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { PublicState, StateResponse } from "@/lib/types";

/** Lê ?teste=1 e ?como=<líder> da URL depois de montar (null até lá). */
export function useTestFlag(): { teste: boolean; como: string | null } | null {
  const [flag, setFlag] = useState<{ teste: boolean; como: string | null } | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setFlag({ teste: !!q.get("teste"), como: q.get("como") });
  }, []);
  return flag;
}

/**
 * Busca o estado do leilão a cada segundo (a cada 5 com a aba escondida).
 * teste = true usa a mesa de testes; null espera até saber qual usar.
 */
export function useAuction(teste: boolean | null = false) {
  const [state, setState] = useState<PublicState | null>(null);
  const [me, setMe] = useState<string | null>(null);
  const [admin, setAdmin] = useState(false);
  const [online, setOnline] = useState(true);
  const [memory, setMemory] = useState(false);
  const version = useRef<number | null>(null);

  const withNs = useCallback((url: string) => (teste ? `${url}${url.includes("?") ? "&" : "?"}teste=1` : url), [teste]);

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
      if (teste === null) return;
      try {
        const q = !force && version.current !== null ? `?v=${version.current}` : "";
        const res = await fetch(withNs(`/api/state${q}`), { cache: "no-store" });
        if (!res.ok) throw new Error();
        apply((await res.json()) as StateResponse);
        setOnline(true);
      } catch {
        setOnline(false);
      }
    },
    [apply, teste, withNs],
  );

  useEffect(() => {
    if (teste === null) return;
    version.current = null;
    setState(null);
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
  }, [refresh, teste]);

  /** POST numa rota da API; atualiza o estado com a resposta. Devolve a mensagem de erro, se houver. */
  const post = useCallback(
    async (url: string, body: unknown): Promise<string | null> => {
      try {
        const res = await fetch(withNs(url), {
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
    [apply, refresh, withNs],
  );

  return { state, me, admin, online, memory, refresh, post };
}
