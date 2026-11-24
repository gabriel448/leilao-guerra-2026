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
const cleanTraits = (t: unknown): string[] =>
  (Array.isArray(t) ? t : [])
    .map((x) => String(x ?? "").trim().slice(0, 120))
    .filter(Boolean)
    .slice(0, 6);
const cleanSummary = (t: unknown) => String(t ?? "").trim().slice(0, 600);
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
    if (p.traits !== undefined) existing.traits = cleanTraits(p.traits);
    if (p.summary !== undefined) existing.summary = cleanSummary(p.summary);
    return existing;
  }
  const np: Player = {
    id: uid(),
    name,
    cls: cleanCls(p.cls),
    cabeca: !!p.cabeca,
    photo: p.photo || undefined,
    traits: cleanTraits(p.traits),
    summary: cleanSummary(p.summary),
  };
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

/** Lista padrão da Guerra 2026, com classes e fichas tiradas do teste. Tudo pode ser editado depois. */
export function presetGuerra2026(s: State) {
  const DEV = "Um dos desenvolvedores do evento: conhece o mapa e os mods.";
  const list: [string, Cls, boolean, string[], string][] = [
    ["Fudo/Rafael", "S+", true,
      ["Ataca tanque pelo flanco, fora do ângulo da torre", "Já organiza o time por classe (fuzileiro e jugg no ponto)", "Mais experiente em guerras (3 a 5 eventos)"],
      `Melhor nota do teste. Pensa como estrategista: isola confrontos, usa o terreno e divide funções. ${DEV}`],
    ["Sousa", "S+", true,
      ["Respostas mais completas do teste", "Usa fumaça e cover pra resgatar aliado sob sniper", "Divide funções: vigia, comunicação, armamento pesado"],
      `Joga muito em equipe e pensa no time inteiro antes de agir. ${DEV}`],
    ["Julio/Bastirao", "S", true,
      ["Acha rotas alternativas (ponte entre prédios, entrada pela janela)", "Combina classes: jugg no ponto, sniper no alto", "Joga muito FPS, inclusive mobile"],
      `Muito criativo na parte tática. Perdeu pontos nas perguntas de veículos e quase não joga PvP no Minecraft. ${DEV}`],
    ["Kevin", "S", false,
      ["Furtivo: pega informação antes de fazer barulho", "Lê o cenário antes de decidir", "Resgata aliado com cobertura de blocos"],
      "Jogador paciente e inteligente, que prefere surpreender a trocar tiro de frente. Bom pra missões de infiltração."],
    ["Theo Barros", "S", false,
      ["Criativo: invisibilidade, fumaça, túnel", "Deixa parte do time fora do ponto pra emboscar", "Muito FPS (R6, Battlefield)"],
      "Ideias táticas criativas e bastante experiência em FPS. Nunca jogou PvP no Minecraft, então pode precisar de um tempo pra se adaptar."],
    ["Andre", "A", false,
      ["Pensa a defesa pelo terreno e por estruturas", "Sabe a hora de recuar, saquear e fugir", "Bastante FPS (Overwatch, CoD)"],
      "Bom nome pra segurar posição e construir defesa. Tem pouca experiência de PvP no Minecraft."],
    ["Falk/Bombeirin", "A", false,
      ["Comunicativo: passa coordenadas pro time", "Pensa em papéis (médico, sniper)", "Primeira guerra"],
      "Jogador de equipe, que se preocupa com a comunicação. Como é a primeira guerra, rende mais com alguém experiente por perto."],
    ["Yuri/Terror", "A", false,
      ["Espera a posição boa pra trocar tiro", "Tem experiência em FPS (Valorant)", "Pouca experiência de PvP no Minecraft"],
      "Joga com calma e escolhe a hora de agir. As respostas do teste foram curtas, então pode render mais do que a nota mostrou."],
    ["Davi/Zkhai", "B", false,
      ["Joga pro time: avisa e ajuda", "Resgata aliado com parede de blocos", "Menos tempo de Minecraft (1 a 3 anos)"],
      "Disposto a ajudar o time e a seguir o plano. Tem menos experiência que a média do grupo."],
    ["Iguatemy", "B", false,
      ["Respondeu o teste na zoeira", "Tende a fugir e se esconder"],
      "A nota provavelmente não mostra o nível real dele, porque as respostas foram de brincadeira. Vale perguntar pra quem já jogou com ele."],
    ["Monovo/Guts", "B", false,
      ["Joga furtivo: cava pra fugir e esconde os itens", "Sabe se cobrir com blocos pra resgatar aliado", "Prefere seguir o plano a organizar o time"],
      "Bom soldado pra quem tem um plano claro. Muito FPS, mas pouca experiência de PvP no Minecraft."],
    ["Minimessi", "A", false,
      ["Tira o sniper antes de reanimar o aliado", "Invade por várias entradas ao mesmo tempo", "Pensa em barricadas e em cobrir todos os ângulos"],
      "Respostas curtas, mas certeiras: conhece arma antitanque e neutraliza a ameaça antes do resgate. Muito FPS (Valorant, CS), pouca experiência de PvP no Minecraft."],
    ["Breno/Mumu", "S", false,
      ["Planeja invasão grande: helicóptero e time dividido", "Usa veículo como cobertura no resgate", "Gosta de juntar informação antes de agir"],
      "Pensa grande e gosta de jogadas coordenadas com o time todo. Muito FPS (Valorant, R6) e já participou de guerras."],
    ["Joao", "A", false,
      ["Gosta de túneis e de entrar furtivo", "Pensa em flanco, armadilhas e rota de fuga", "Cauteloso contra veículos"],
      "Bom pra preparar o terreno: armadilhas, coberturas e rotas de fuga. Prefere se esconder quando aparece veículo."],
  ];
  if (s.started) throw new AppError("Não dá pra carregar a lista com o leilão em andamento.");
  s.players = list.map(([name, cls, cabeca, traits, summary]) => ({ id: uid(), name, cls, cabeca, traits, summary }));
  if (!s.leaders.length) {
    for (const name of ["DG", "Pindair", "Líder 3", "Líder 4"]) upsertLeader(s, { name });
  }
  log(s, "Lista da Guerra 2026 carregada.");
}

export function toPublic(s: State, admin: boolean) {
  if (admin) return s;
  const { pins: _pins, ...rest } = s;
  // Líderes e público não podem saber quem vem depois: a fila vai embaralhada.
  const queue = [...s.queue].sort(() => Math.random() - 0.5);
  // Foto só vai pra quem já entrou em leilão ou foi vendido (sem spoiler).
  const shown = new Set([...(s.current ? [s.current.playerId] : []), ...s.sales.map((x) => x.playerId)]);
  const players = s.players.map((p) => (shown.has(p.id) ? p : { ...p, photo: undefined }));
  return { ...rest, queue, players };
}
