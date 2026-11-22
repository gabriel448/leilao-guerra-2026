import { Redis } from "@upstash/redis";
import { AppError, initialState } from "./auction";
import type { State } from "./types";

/** "leilao" é o leilão de verdade; "teste" é a mesa de testes do condutor. */
export type Ns = "leilao" | "teste";

const HIST_MAX = 60;
const keys = (ns: Ns) => ({
  state: `${ns}:state`,
  version: `${ns}:version`,
  lock: `${ns}:lock`,
  history: `${ns}:history`,
});

const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;

const redis = url && token ? new Redis({ url, token, automaticDeserialization: false }) : null;

export const usingMemory = !redis;

// Fallback em memória só para rodar no computador sem Redis.
type Mem = { state: string | null; version: number; history: string[]; lock: string | null };
const g = globalThis as unknown as { __leilaoMem2?: Record<string, Mem> };
const memAll = (g.__leilaoMem2 ??= {});
const mem = (ns: Ns): Mem => (memAll[ns] ??= { state: null, version: 0, history: [], lock: null });

export async function getVersion(ns: Ns = "leilao"): Promise<number> {
  if (!redis) return mem(ns).version;
  const v = await redis.get<string>(keys(ns).version);
  return v ? Number(v) : 0;
}

export async function getState(ns: Ns = "leilao"): Promise<State> {
  const raw = redis ? await redis.get<string>(keys(ns).state) : mem(ns).state;
  if (!raw) return initialState();
  const s = JSON.parse(raw) as State;
  return { ...initialState(), ...s };
}

async function writeState(ns: Ns, s: State) {
  const raw = JSON.stringify(s);
  if (!redis) {
    mem(ns).state = raw;
    mem(ns).version = s.version;
    return;
  }
  const k = keys(ns);
  await redis.mset({ [k.state]: raw, [k.version]: String(s.version) });
}

async function pushHistory(ns: Ns, raw: string) {
  if (!redis) {
    const m = mem(ns);
    m.history.unshift(raw);
    m.history.length = Math.min(m.history.length, HIST_MAX);
    return;
  }
  await redis.lpush(keys(ns).history, raw);
  await redis.ltrim(keys(ns).history, 0, HIST_MAX - 1);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function withLock<T>(ns: Ns, fn: () => Promise<T>): Promise<T> {
  const me = Math.random().toString(36).slice(2);
  const LOCK = keys(ns).lock;
  for (let i = 0; i < 60; i++) {
    let ok: boolean;
    if (!redis) {
      ok = mem(ns).lock === null;
      if (ok) mem(ns).lock = me;
    } else {
      ok = (await redis.set(LOCK, me, { nx: true, px: 4000 })) === "OK";
    }
    if (ok) {
      try {
        return await fn();
      } finally {
        if (!redis) {
          if (mem(ns).lock === me) mem(ns).lock = null;
        } else if ((await redis.get<string>(LOCK)) === me) {
          await redis.del(LOCK);
        }
      }
    }
    await sleep(60);
  }
  throw new AppError("O servidor está ocupado. Tente de novo.");
}

/**
 * Lê o estado, aplica a mudança e grava, com trava pra dois lances ao mesmo
 * tempo não se atropelarem. Com history, guarda a versão anterior pro Desfazer.
 */
export async function mutate(fn: (s: State) => void, opts: { history?: boolean } = {}, ns: Ns = "leilao"): Promise<State> {
  return withLock(ns, async () => {
    const before = await getState(ns);
    const raw = JSON.stringify(before);
    const draft = JSON.parse(raw) as State;
    fn(draft);
    draft.version = before.version + 1;
    if (opts.history) await pushHistory(ns, raw);
    await writeState(ns, draft);
    return draft;
  });
}

/** Volta o estado pra antes da última ação do condutor. */
export async function undoLast(ns: Ns = "leilao"): Promise<State> {
  return withLock(ns, async () => {
    const cur = await getState(ns);
    const raw = redis ? await redis.lpop<string>(keys(ns).history) : (mem(ns).history.shift() ?? null);
    if (!raw) throw new AppError("Não tem nada pra desfazer.");
    const prev = { ...initialState(), ...(JSON.parse(raw) as State) };
    prev.version = cur.version + 1;
    prev.log.unshift({ at: Date.now(), text: "Condutor desfez a última ação." });
    await writeState(ns, prev);
    return prev;
  });
}

/** Substitui tudo (importar backup, zerar ou montar a mesa de testes). */
export async function replaceState(next: State, ns: Ns = "leilao", history = true): Promise<State> {
  return withLock(ns, async () => {
    const cur = await getState(ns);
    if (history) await pushHistory(ns, JSON.stringify(cur));
    const s = { ...initialState(), ...next, version: cur.version + 1 };
    await writeState(ns, s);
    return s;
  });
}
