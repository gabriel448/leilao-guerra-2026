import type { Cls, Leader, Player, State } from "./types";

/** Erro mostrado pro usuário (mensagem em português). */
export class AppError extends Error {}

export const uid = () => Math.random().toString(36).slice(2, 9);

export function initialState(): State {
  return {
    version: 0,
    config: { initialPoints: 100, reserve: 10, buySlots: 3, minBid: 1 },
    players: [],
    leaders: [],
    pins: {},
    points: {},
    bonus: {},
    sales: [],
    queue: [],
    current: null,
    started: false,
    finished: false,
    bonusApplied: false,
    log: [],
  };
}

export function log(s: State, text: string) {
  s.log.unshift({ at: Date.now(), text });
  if (s.log.length > 200) s.log.length = 200;
}

export const playerById = (s: State, id: string) => s.players.find((p) => p.id === id);
export const leaderById = (s: State, id: string) => s.leaders.find((l) => l.id === id);
export const rosterOf = (s: State, leaderId: string) => s.sales.filter((x) => x.leaderId === leaderId);
export const isSold = (s: State, playerId: string) => s.sales.some((x) => x.playerId === playerId);
export const slotsLeft = (s: State, leaderId: string) => s.config.buySlots - rosterOf(s, leaderId).length;
export const hasCabeca = (s: State, leaderId: string) =>
  rosterOf(s, leaderId).some((x) => playerById(s, x.playerId)?.cabeca);

/** Maior lance que o líder pode dar agora, respeitando a reserva por vaga. */
export function maxBid(s: State, leaderId: string) {
  const left = slotsLeft(s, leaderId);
  if (left <= 0) return 0;
  return Math.max(0, (s.points[leaderId] ?? 0) - s.config.reserve * (left - 1));
}

export const highestBid = (s: State) => {
  const b = s.current?.bids;
  return b && b.length ? b[b.length - 1] : null;
};

export const minNextBid = (s: State) => {
  const h = highestBid(s);
  return h ? h.amount + 1 : s.config.minBid;
};

/** Motivo pelo qual o líder não pode dar esse lance, ou null se pode. */
export function bidBlocker(s: State, leaderId: string, amount?: number): string | null {
  if (!s.started) return "O leilão ainda não começou.";
  if (!s.current) return "Nenhum jogador em leilão agora.";
  if (s.current.paused) return "Lances pausados pelo condutor.";
  const p = playerById(s, s.current.playerId);
  if (!p) return "Jogador não encontrado.";
  if (slotsLeft(s, leaderId) <= 0) return "Seu time já está completo.";
  if (p.cabeca && hasCabeca(s, leaderId)) return "Seu time já tem um cabeça de chave.";
  const h = highestBid(s);
  if (h && h.leaderId === leaderId) return "Você já tem o maior lance.";
  const max = maxBid(s, leaderId);
  if (max < minNextBid(s)) return `Seu lance máximo agora é ${max}.`;
  if (amount !== undefined) {
    if (!Number.isInteger(amount) || amount <= 0) return "Lance inválido.";
    if (amount < minNextBid(s)) return `O lance precisa ser pelo menos ${minNextBid(s)}.`;
    if (amount > max)
      return `Lance acima do seu máximo (${max}). Você precisa guardar ${s.config.reserve} por vaga que vai faltar.`;
  }
  return null;
}

export function placeBid(s: State, leaderId: string, amount: number) {
  const why = bidBlocker(s, leaderId, amount);
  if (why) throw new AppError(why);
  s.current!.bids.push({ leaderId, amount, at: Date.now() });
  const p = playerById(s, s.current!.playerId)!;
  log(s, `${leaderById(s, leaderId)?.name} deu ${amount} em ${p.name}`);
}

function shuffle<T>(a: T[]) {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}

export function startAuction(s: State) {
  if (s.leaders.length < 2) throw new AppError("Cadastre pelo menos 2 líderes.");
  if (s.players.length === 0) throw new AppError("Cadastre os jogadores.");
  for (const l of s.leaders) if (!s.pins[l.id]) throw new AppError(`O líder ${l.name} está sem PIN.`);
  s.points = Object.fromEntries(s.leaders.map((l) => [l.id, s.config.initialPoints]));
  s.bonus = {};
  s.sales = [];
  s.current = null;
  s.finished = false;
  s.bonusApplied = false;
  const cab = s.players.filter((p) => p.cabeca).map((p) => p.id);
  const rest = s.players.filter((p) => !p.cabeca).map((p) => p.id);
  s.queue = [...shuffle(cab), ...shuffle(rest)];
  s.started = true;
  log(s, `Leilão iniciado: ${s.leaders.length} líderes com ${s.config.initialPoints} pontos cada.`);
}

/** Times que ainda podem receber jogador. */
const openTeams = (s: State) => s.leaders.filter((l) => slotsLeft(s, l.id) > 0);

export function openNext(s: State, playerId?: string) {
  if (!s.started) throw new AppError("Inicie o leilão primeiro.");
  if (s.current) throw new AppError("Feche o jogador atual antes de abrir outro.");
  if (autoAssignLeftovers(s)) return;
  const id = playerId ?? s.queue[0];
  if (!id) {
    s.finished = true;
    throw new AppError("Não tem mais ninguém na fila.");
  }
  if (!s.queue.includes(id)) throw new AppError("Esse jogador não está na fila.");
  s.queue = s.queue.filter((x) => x !== id);
  s.current = { playerId: id, bids: [], paused: false };
  log(s, `Em leilão: ${playerById(s, id)?.name}`);
}

/** Quando só um time ainda tem vaga, ele leva quem sobrou por 1 ponto cada. */
function autoAssignLeftovers(s: State) {
  const open = openTeams(s);
  if (s.queue.length === 0) {
    s.finished = true;
    log(s, "Leilão encerrado.");
    return true;
  }
  if (open.length !== 1) {
    if (open.length === 0) {
      s.finished = true;
      log(s, "Todos os times estão completos. Leilão encerrado.");
      return true;
    }
    return false;
  }
  const team = open[0];
  while (slotsLeft(s, team.id) > 0 && s.queue.length) {
    const pid = s.queue.shift()!;
    const price = Math.min(1, s.points[team.id] ?? 0);
    s.sales.push({ playerId: pid, leaderId: team.id, price, at: Date.now(), auto: true });
    s.points[team.id] = (s.points[team.id] ?? 0) - price;
    log(s, `Sobrou só a mesa de ${team.name}: ${playerById(s, pid)?.name} vai por ${price}.`);
  }
  s.finished = true;
  log(s, "Leilão encerrado.");
  return true;
}

function finishSale(s: State, leaderId: string, price: number) {
  const pid = s.current!.playerId;
  s.sales.push({ playerId: pid, leaderId, price, at: Date.now() });
  s.points[leaderId] = (s.points[leaderId] ?? 0) - price;
  s.current = null;
  log(s, `VENDIDO: ${playerById(s, pid)?.name} para ${leaderById(s, leaderId)?.name} por ${price}.`);
  applyBonusIfReady(s);
  if (openTeams(s).length === 0 || s.queue.length === 0) {
    s.finished = true;
    log(s, "Leilão encerrado.");
  }
}

export function sellCurrent(s: State) {
  if (!s.current) throw new AppError("Nenhum jogador em leilão.");
  const h = highestBid(s);
  if (!h) throw new AppError("Ninguém deu lance. Use Pular ou Atribuir.");
  finishSale(s, h.leaderId, h.amount);
}

/** Atribuição manual (moeda, correção). Respeita vagas e cabeça de chave, a não ser com force. */
export function assignCurrent(s: State, leaderId: string, price: number, force = false) {
  if (!s.current) throw new AppError("Nenhum jogador em leilão.");
  if (!leaderById(s, leaderId)) throw new AppError("Líder não encontrado.");
  if (!Number.isInteger(price) || price < 0) throw new AppError("Preço inválido.");
  const p = playerById(s, s.current.playerId)!;
  if (!force) {
    if (slotsLeft(s, leaderId) <= 0) throw new AppError("Esse time já está completo.");
    if (p.cabeca && hasCabeca(s, leaderId)) throw new AppError("Esse time já tem cabeça de chave.");
    if (price > maxBid(s, leaderId)) throw new AppError(`Acima do máximo desse líder (${maxBid(s, leaderId)}).`);
  }
  finishSale(s, leaderId, price);
}

export function skipCurrent(s: State) {
  if (!s.current) throw new AppError("Nenhum jogador em leilão.");
  const p = playerById(s, s.current.playerId);
  s.queue.push(s.current.playerId);
  s.current = null;
  log(s, `${p?.name} voltou pro fim da fila.`);
}

export function returnCurrentToFront(s: State) {
  if (!s.current) throw new AppError("Nenhum jogador em leilão.");
  s.queue.unshift(s.current.playerId);
  s.current = null;
}

export function undoBid(s: State) {
  const b = s.current?.bids.pop();
  if (!b) throw new AppError("Não tem lance pra remover.");
  log(s, `Lance de ${b.amount} de ${leaderById(s, b.leaderId)?.name} removido pelo condutor.`);
}

/**
 * Quando todos os cabeças de chave foram vendidos, o time sem cabeça ganha
 * metade da média do que os outros pagaram, arredondada pra cima.
 */
export function applyBonusIfReady(s: State) {
  if (s.bonusApplied) return;
  const cabIds = s.players.filter((p) => p.cabeca).map((p) => p.id);
  if (!cabIds.length) return;
  const cabSales = s.sales.filter((x) => cabIds.includes(x.playerId));
  if (cabSales.length < cabIds.length) return;
  const avg = cabSales.reduce((a, x) => a + x.price, 0) / cabSales.length;
  const bonus = Math.ceil(avg / 2);
  s.bonusApplied = true;
  const without = s.leaders.filter((l) => !hasCabeca(s, l.id));
  for (const l of without) {
    s.points[l.id] = (s.points[l.id] ?? 0) + bonus;
    s.bonus[l.id] = (s.bonus[l.id] ?? 0) + bonus;
    log(s, `Bônus: ${l.name} ficou sem cabeça de chave e ganhou ${bonus} pontos (metade da média ${avg.toFixed(1)}).`);
  }
}

export function removeSale(s: State, playerId: string, refund: boolean) {
  const sale = s.sales.find((x) => x.playerId === playerId);
  if (!sale) throw new AppError("Esse jogador não foi vendido.");
  s.sales = s.sales.filter((x) => x !== sale);
  if (refund) s.points[sale.leaderId] = (s.points[sale.leaderId] ?? 0) + sale.price;
  s.queue.unshift(playerId);
  s.finished = false;
  log(
    s,
    `${playerById(s, playerId)?.name} saiu da mesa de ${leaderById(s, sale.leaderId)?.name}` +
      (refund ? ` (${sale.price} pontos devolvidos)` : "") +
      " e voltou pro começo da fila.",
  );
}

// ---------- cadastro ----------

const cleanName = (n: unknown) => String(n ?? "").trim().slice(0, 40);
const cleanCls = (c: unknown): Cls => (["S+", "S", "A", "B"].includes(String(c)) ? (String(c) as Cls) : "");

export function upsertPlayer(s: State, p: Partial<Player>) {
  const name = cleanName(p.name);
  if (!name) throw new AppError("O jogador precisa de nome.");
  const existing = p.id ? playerById(s, p.id) : undefined;
  if (existing) {
    existing.name = name;
    if (p.cls !== undefined) existing.cls = cleanCls(p.cls);
    if (p.cabeca !== undefined) existing.cabeca = !!p.cabeca;
    if (p.photo !== undefined) existing.photo = p.photo || undefined;
    return existing;
  }
  const np: Player = { id: uid(), name, cls: cleanCls(p.cls), cabeca: !!p.cabeca, photo: p.photo || undefined };
  s.players.push(np);
  if (s.started && !isSold(s, np.id)) s.queue.push(np.id);
  return np;
}

export function deletePlayer(s: State, id: string) {
  if (s.current?.playerId === id) throw new AppError("Esse jogador está em leilão agora.");
  if (isSold(s, id)) throw new AppError("Tire o jogador da mesa antes de apagar.");
  s.players = s.players.filter((p) => p.id !== id);
  s.queue = s.queue.filter((x) => x !== id);
}

export function upsertLeader(s: State, l: Partial<Leader> & { pin?: string }) {
  const name = cleanName(l.name);
  if (!name) throw new AppError("O líder precisa de nome.");
  const pin = l.pin !== undefined ? String(l.pin).trim() : undefined;
  if (pin !== undefined && pin !== "" && !/^\d{4,8}$/.test(pin)) throw new AppError("O PIN precisa ter de 4 a 8 números.");
  const existing = l.id ? leaderById(s, l.id) : undefined;
  if (existing) {
    existing.name = name;
    if (l.photo !== undefined) existing.photo = l.photo || undefined;
    if (pin) s.pins[existing.id] = pin;
    return existing;
  }
  const nl: Leader = { id: uid(), name, photo: l.photo || undefined };
  s.leaders.push(nl);
  if (pin) s.pins[nl.id] = pin;
  if (s.started) s.points[nl.id] = s.config.initialPoints;
  return nl;
}

export function deleteLeader(s: State, id: string) {
  if (rosterOf(s, id).length) throw new AppError("Esse líder já tem jogadores. Tire eles da mesa antes.");
  s.leaders = s.leaders.filter((l) => l.id !== id);
  delete s.pins[id];
  delete s.points[id];
  delete s.bonus[id];
}

/** Lista padrão da Guerra 2026 (classes vindas do teste). Pode editar tudo depois. */
export function presetGuerra2026(s: State) {
  const list: [string, Cls, boolean][] = [
    ["Fudo/Rafael", "S+", true],
    ["Sousa", "S+", true],
    ["Julio/Bastirao", "S", true],
    ["Kevin", "S", false],
    ["Theo Barros", "S", false],
    ["Andre", "A", false],
    ["Falk/Bombeirin", "A", false],
    ["Yuri/Terror", "A", false],
    ["Davi/Zkhai", "B", false],
    ["Iguatemy", "B", false],
    ["Monovo/Guts", "B", false],
    ["Romero", "", false],
    ["Minimessi", "", false],
    ["Breno/Mumu", "", false],
    ["Joao", "", false],
  ];
  if (s.started) throw new AppError("Não dá pra carregar a lista com o leilão em andamento.");
  s.players = list.map(([name, cls, cabeca]) => ({ id: uid(), name, cls, cabeca }));
  if (!s.leaders.length) {
    for (const name of ["DG", "Pindair", "Líder 3", "Líder 4"]) upsertLeader(s, { name });
  }
  log(s, "Lista da Guerra 2026 carregada.");
}

export function toPublic(s: State, admin: boolean) {
  if (admin) return s;
  const { pins: _pins, ...rest } = s;
  return rest;
}
