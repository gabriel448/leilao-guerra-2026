import { Redis } from "@upstash/redis";
import { AppError, initialState } from "./auction";
import type { State } from "./types";

const KEY = "leilao:state";
const VKEY = "leilao:version";
const LOCK = "leilao:lock";
const HIST = "leilao:history";
const HIST_MAX = 60;

const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;

const redis = url && token ? new Redis({ url, token, automaticDeserialization: false }) : null;

export const usingMemory = !redis;

// Fallback em memória só para rodar no computador sem Redis.
type Mem = { state: string | null; version: number; history: string[]; lock: string | null };
const g = globalThis as unknown as { __leilaoMem?: Mem };
const mem: Mem = (g.__leilaoMem ??= { state: null, version: 0, history: [], lock: null });

export async function getVersion(): Promise<number> {
  if (!redis) return mem.version;
  const v = await redis.get<string>(VKEY);
  return v ? Number(v) : 0;
}

export async function getState(): Promise<State> {
  const raw = redis ? await redis.get<string>(KEY) : mem.state;
  if (!raw) return initialState();
  const s = JSON.parse(raw) as State;
  return { ...initialState(), ...s };
}

async function writeState(s: State) {
  const raw = JSON.stringify(s);
  if (!redis) {
    mem.state = raw;
    mem.version = s.version;
    return;
  }
  await redis.mset({ [KEY]: raw, [VKEY]: String(s.version) });
}

async function pushHistory(raw: string) {
  if (!redis) {
    mem.history.unshift(raw);
    mem.history.length = Math.min(mem.history.length, HIST_MAX);
    return;
  }
  await redis.lpush(HIST, raw);
  await redis.ltrim(HIST, 0, HIST_MAX - 1);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function withLock<T>(fn: () => Promise<T>): Promise<T> {
  const me = Math.random().toString(36).slice(2);
  for (let i = 0; i < 60; i++) {
    let ok: boolean;
    if (!redis) {
      ok = mem.lock === null;
      if (ok) mem.lock = me;
    } else {
      ok = (await redis.set(LOCK, me, { nx: true, px: 4000 })) === "OK";
    }
    if (ok) {
      try {
        return await fn();
      } finally {
        if (!redis) {
          if (mem.lock === me) mem.lock = null;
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
export async function mutate(fn: (s: State) => void, opts: { history?: boolean } = {}): Promise<State> {
  return withLock(async () => {
    const before = await getState();
    const raw = JSON.stringify(before);
    const draft = JSON.parse(raw) as State;
    fn(draft);
    draft.version = before.version + 1;
    if (opts.history) await pushHistory(raw);
    await writeState(draft);
    return draft;
  });
}

/** Volta o estado pra antes da última ação do condutor. */
export async function undoLast(): Promise<State> {
  return withLock(async () => {
    const cur = await getState();
    const raw = redis ? await redis.lpop<string>(HIST) : (mem.history.shift() ?? null);
    if (!raw) throw new AppError("Não tem nada pra desfazer.");
    const prev = { ...initialState(), ...(JSON.parse(raw) as State) };
    prev.version = cur.version + 1;
    prev.log.unshift({ at: Date.now(), text: "Condutor desfez a última ação." });
    await writeState(prev);
    return prev;
  });
}

/** Substitui tudo (importar backup ou zerar). */
export async function replaceState(next: State): Promise<State> {
  return withLock(async () => {
    const cur = await getState();
    await pushHistory(JSON.stringify(cur));
    const s = { ...initialState(), ...next, version: cur.version + 1 };
    await writeState(s);
    return s;
  });
}
