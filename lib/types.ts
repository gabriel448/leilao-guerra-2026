export type Cls = "S+" | "S" | "A" | "B" | "";

export const CLASSES: Cls[] = ["S+", "S", "A", "B", ""];

export interface Player {
  id: string;
  name: string;
  cls: Cls;
  cabeca: boolean;
  photo?: string;
  /** Características curtas da ficha (uma por item). */
  traits?: string[];
  /** Resumo da ficha. */
  summary?: string;
}

export interface Leader {
  id: string;
  name: string;
  photo?: string;
}

export interface Bid {
  leaderId: string;
  amount: number;
  at: number;
}

export interface Sale {
  playerId: string;
  leaderId: string;
  price: number;
  at: number;
  auto?: boolean;
}

export interface Config {
  initialPoints: number;
  /** Pontos que o líder precisa guardar por vaga que ainda vai faltar. */
  reserve: number;
  /** Quantos jogadores cada líder compra. */
  buySlots: number;
  minBid: number;
}

export interface LogEntry {
  at: number;
  text: string;
}

export interface Current {
  playerId: string;
  bids: Bid[];
  paused: boolean;
}

export interface State {
  version: number;
  config: Config;
  players: Player[];
  leaders: Leader[];
  /** PIN de cada líder. Nunca sai pra quem não é admin. */
  pins: Record<string, string>;
  points: Record<string, number>;
  bonus: Record<string, number>;
  sales: Sale[];
  queue: string[];
  current: Current | null;
  started: boolean;
  finished: boolean;
  bonusApplied: boolean;
  log: LogEntry[];
  /** Só na mesa de testes: quem é humano e como os bots se comportam. */
  test?: TestConfig;
}

export interface TestConfig {
  /** Líder controlado pelo condutor, ou null se ele só conduz. */
  human: string | null;
  /** Bot abre e fecha os jogadores sozinho. */
  autoConduct: boolean;
  /** 0.5 = devagar, 1 = normal, 2 = rápido. */
  speed: number;
}

export type PublicState = Omit<State, "pins"> & { pins?: Record<string, string> };

export interface StateResponse {
  same?: boolean;
  version: number;
  state?: PublicState;
  me: string | null;
  admin: boolean;
  /** Só pro admin: true quando está sem Redis (nada fica salvo de verdade). */
  memory?: boolean;
}
