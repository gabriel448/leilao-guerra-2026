import type { NextRequest } from "next/server";
import {
  AppError,
  assignCurrent,
  deleteLeader,
  deletePlayer,
  initialState,
  log,
  openNext,
  presetGuerra2026,
  removeSale,
  returnCurrentToFront,
  sellCurrent,
  skipCurrent,
  startAuction,
  undoBid,
  upsertLeader,
  upsertPlayer,
} from "@/lib/auction";
import { isAdmin } from "@/lib/auth";
import { errorResponse, nsOf, readJson, stateResponse } from "@/lib/http";
import { getState, mutate, replaceState, undoLast } from "@/lib/store";
import type { Config, Leader, Player, State, TestConfig } from "@/lib/types";

export const dynamic = "force-dynamic";

const int = (v: unknown, name: string, min = 0) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min) throw new AppError(`${name} inválido.`);
  return n;
};

/** Ações que mexem no andamento e entram no Desfazer. */
const WITH_HISTORY = new Set([
  "start", "open", "sell", "assign", "skip", "toFront", "removeSale", "setPoints", "resetAuction", "preset",
  "deletePlayer", "deleteLeader", "queueMove", "queueShuffle", "config",
]);

export async function POST(req: NextRequest) {
  try {
    if (!isAdmin(req)) throw new AppError("Entre no painel do condutor de novo.");
    const b = await readJson(req);
    const action = String(b.action ?? "");

    const ns = nsOf(req);

    // Mesa de testes: copia o cadastro do leilão de verdade e começa um leilão à parte.
    if (action === "testSetup") {
      const real = await getState("leilao");
      if (real.leaders.length < 2) throw new AppError("Cadastre pelo menos 2 líderes no leilão de verdade.");
      if (!real.players.length) throw new AppError("Cadastre os jogadores no leilão de verdade.");
      const t = (b.test ?? {}) as Partial<TestConfig>;
      const human = t.human && real.leaders.some((l) => l.id === t.human) ? String(t.human) : null;
      const sandbox: State = {
        ...initialState(),
        config: { ...real.config },
        players: real.players.map((p) => ({ ...p })),
        leaders: real.leaders.map((l) => ({ ...l })),
        pins: Object.fromEntries(real.leaders.map((l) => [l.id, "0000"])),
        test: { human, autoConduct: human ? true : !!t.autoConduct, speed: Math.min(3, Math.max(0.25, Number(t.speed) || 1)) },
      };
      startAuction(sandbox);
      log(sandbox, "Mesa de testes montada. Nada aqui mexe no leilão de verdade.");
      return stateResponse(req, await replaceState(sandbox, "teste", false));
    }
    if (action === "testStop") return stateResponse(req, await replaceState(initialState(), "teste", false));
    if (action === "testConfig") {
      const t = (b.test ?? {}) as Partial<TestConfig>;
      return stateResponse(
        req,
        await mutate((d) => {
          if (!d.test) throw new AppError("Monte a mesa de testes primeiro.");
          if (t.speed !== undefined) d.test.speed = Math.min(3, Math.max(0.25, Number(t.speed) || 1));
          if (t.autoConduct !== undefined) d.test.autoConduct = d.test.human ? true : !!t.autoConduct;
        }, {}, "teste"),
      );
    }

    if (action === "undo") return stateResponse(req, await undoLast(ns));
    if (action === "export") return stateResponse(req, await getState(ns));
    if (action === "wipe") return stateResponse(req, await replaceState(initialState(), ns));
    if (action === "import") {
      const imported = b.state as State | undefined;
      if (!imported || !Array.isArray(imported.players) || !Array.isArray(imported.leaders))
        throw new AppError("Backup inválido.");
      return stateResponse(req, await replaceState(imported, ns));
    }

    const s = await mutate(
      (d) => {
        switch (action) {
          case "start":
            return startAuction(d);
          case "open":
            return openNext(d, b.playerId ? String(b.playerId) : undefined);
          case "sell":
            return sellCurrent(d);
          case "assign":
            return assignCurrent(d, String(b.leaderId), int(b.price, "Preço"), !!b.force);
          case "skip":
            return skipCurrent(d);
          case "toFront":
            return returnCurrentToFront(d);
          case "undoBid":
            return undoBid(d);
          case "pause":
            if (!d.current) throw new AppError("Nenhum jogador em leilão.");
            d.current.paused = !!b.paused;
            log(d, d.current.paused ? "Lances pausados." : "Lances liberados.");
            return;
          case "removeSale":
            return removeSale(d, String(b.playerId), !!b.refund);
          case "setPoints": {
            const id = String(b.leaderId);
            if (!d.leaders.some((l) => l.id === id)) throw new AppError("Líder não encontrado.");
            const n = Number(b.points);
            if (!Number.isInteger(n)) throw new AppError("Pontos inválidos.");
            log(d, `Condutor ajustou os pontos de ${d.leaders.find((l) => l.id === id)!.name}: ${d.points[id] ?? 0} → ${n}.`);
            d.points[id] = n;
            return;
          }
          case "config": {
            const c = (b.config ?? {}) as Partial<Config>;
            d.config = {
              initialPoints: int(c.initialPoints ?? d.config.initialPoints, "Pontos iniciais", 1),
              reserve: int(c.reserve ?? d.config.reserve, "Reserva"),
              buySlots: int(c.buySlots ?? d.config.buySlots, "Vagas", 1),
              minBid: int(c.minBid ?? d.config.minBid, "Lance mínimo", 1),
            };
            return;
          }
          case "player":
            upsertPlayer(d, (b.player ?? {}) as Partial<Player>);
            return;
          case "deletePlayer":
            return deletePlayer(d, String(b.id));
          case "leader":
            upsertLeader(d, (b.leader ?? {}) as Partial<Leader> & { pin?: string });
            return;
          case "deleteLeader":
            return deleteLeader(d, String(b.id));
          case "preset":
            return presetGuerra2026(d);
          case "bulkPlayers": {
            const lines = String(b.text ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
            for (const line of lines) {
              const [name, cls, cab] = line.split(/[;,\t]/).map((x) => x.trim());
              upsertPlayer(d, { name, cls: (cls ?? "") as Player["cls"], cabeca: /^(s|sim|x|1|cabe)/i.test(cab ?? "") });
            }
            return;
          }
          case "queueMove": {
            const id = String(b.playerId);
            const i = d.queue.indexOf(id);
            const j = i + (Number(b.dir) < 0 ? -1 : 1);
            if (i < 0 || j < 0 || j >= d.queue.length) return;
            [d.queue[i], d.queue[j]] = [d.queue[j], d.queue[i]];
            return;
          }
          case "queueShuffle": {
            const cab = d.queue.filter((id) => d.players.find((p) => p.id === id)?.cabeca);
            const rest = d.queue.filter((id) => !cab.includes(id));
            const sh = (a: string[]) => a.map((x) => [Math.random(), x] as const).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
            d.queue = [...sh(cab), ...sh(rest)];
            log(d, "Fila sorteada de novo.");
            return;
          }
          case "resetAuction":
            d.started = false;
            d.finished = false;
            d.current = null;
            d.sales = [];
            d.queue = [];
            d.points = {};
            d.bonus = {};
            d.bonusApplied = false;
            log(d, "Leilão zerado pelo condutor (cadastro mantido).");
            return;
          default:
            throw new AppError("Ação desconhecida.");
        }
      },
      { history: WITH_HISTORY.has(action) },
      ns,
    );
    return stateResponse(req, s);
  } catch (e) {
    return errorResponse(e);
  }
}
