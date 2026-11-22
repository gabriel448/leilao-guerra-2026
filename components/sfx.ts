"use client";

/**
 * Sons de cassino feitos na hora com Web Audio (sem arquivos).
 * O navegador só libera som depois de um clique/toque na página.
 */

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;
let unlockBound = false;

const KEY = "leilao-som";

try {
  muted = typeof window !== "undefined" && window.localStorage.getItem(KEY) === "off";
} catch {
  /* sem storage */
}

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.55;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp).connect(ctx.destination);
  }
  return ctx;
}

/** Liga o áudio no primeiro clique/toque/tecla (regra dos navegadores). */
export function bindUnlock() {
  if (unlockBound || typeof window === "undefined") return;
  unlockBound = true;
  const go = () => {
    const a = audio();
    if (a && a.state === "suspended") a.resume().catch(() => {});
  };
  for (const ev of ["pointerdown", "keydown", "touchstart"]) window.addEventListener(ev, go, { passive: true });
}

export const isMuted = () => muted;
export function setMuted(m: boolean) {
  muted = m;
  try {
    window.localStorage.setItem(KEY, m ? "off" : "on");
  } catch {
    /* sem storage */
  }
  if (!m) {
    const a = audio();
    if (a && a.state === "suspended") a.resume().catch(() => {});
  }
}

function ready() {
  if (muted) return null;
  const a = audio();
  if (!a || a.state !== "running" || !master) return null;
  return a;
}

/** Uma nota com timbre de sino/vibrafone. */
function bell(a: AudioContext, freq: number, at: number, dur = 0.6, vol = 0.32) {
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(vol, at + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  g.connect(master!);
  const partials: [number, number, OscillatorType][] = [
    [1, 1, "sine"],
    [2, 0.35, "sine"],
    [3.01, 0.12, "triangle"],
    [4.2, 0.06, "sine"],
  ];
  for (const [mult, amp, type] of partials) {
    const o = a.createOscillator();
    const og = a.createGain();
    o.type = type;
    o.frequency.value = freq * mult;
    og.gain.value = amp;
    o.connect(og).connect(g);
    o.start(at);
    o.stop(at + dur + 0.05);
  }
}

function noise(a: AudioContext, at: number, dur: number, vol: number, from: number, to: number, q = 1.2) {
  const len = Math.max(1, Math.floor(a.sampleRate * dur));
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = "bandpass";
  f.Q.value = q;
  f.frequency.setValueAtTime(from, at);
  f.frequency.exponentialRampToValueAtTime(to, at + dur);
  const g = a.createGain();
  g.gain.setValueAtTime(vol, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(f).connect(g).connect(master!);
  src.start(at);
  src.stop(at + dur);
}

/** Estalo de ficha de cassino batendo na mesa. */
export function sfxChip() {
  const a = ready();
  if (!a) return;
  const t = a.currentTime;
  noise(a, t, 0.05, 0.5, 4200, 2600, 2.5);
  noise(a, t + 0.045, 0.04, 0.3, 3600, 2400, 2.5);
  noise(a, t + 0.08, 0.03, 0.15, 3000, 2200, 2.5);
}

// Escala pentatônica: soa sempre "bonita", seja qual for o valor.
const PENTA = [0, 2, 4, 7, 9];
function pitchFor(amount: number) {
  const step = Math.max(0, Math.round(amount / 6));
  const semis = Math.floor(step / 5) * 12 + PENTA[step % 5];
  return 220 * Math.pow(2, Math.min(semis, 40) / 12);
}

/** Nota do lance: quanto maior o valor, mais aguda. */
export function sfxBid(amount: number) {
  const a = ready();
  if (!a) return;
  const t = a.currentTime;
  const f = pitchFor(amount);
  bell(a, f, t, 0.7, 0.3);
  bell(a, f * 2, t + 0.07, 0.4, 0.08);
}

/** Abre um jogador novo: carta deslizando + sininho. */
export function sfxOpen() {
  const a = ready();
  if (!a) return;
  const t = a.currentTime;
  noise(a, t, 0.28, 0.25, 700, 5000, 0.9);
  bell(a, 880, t + 0.22, 0.5, 0.14);
  bell(a, 1320, t + 0.3, 0.6, 0.1);
}

/** Vendido: arpejo de jackpot + chuva de moedas (mais longa quanto maior o preço). */
export function sfxSold(price: number) {
  const a = ready();
  if (!a) return;
  const t = a.currentTime;
  const base = 261.63;
  const arp = [0, 4, 7, 12, 16, 19, 24];
  arp.forEach((s, i) => bell(a, base * Math.pow(2, s / 12), t + i * 0.07, 0.5, 0.22));
  const chordAt = t + arp.length * 0.07 + 0.05;
  for (const s of [12, 16, 19, 24]) bell(a, base * Math.pow(2, s / 12), chordAt, 1.6, 0.16);
  const coins = Math.min(28, 6 + Math.round(price / 3));
  for (let i = 0; i < coins; i++) {
    const at = chordAt + 0.05 + i * 0.045 + Math.random() * 0.03;
    bell(a, 2000 + Math.random() * 1800, at, 0.18, 0.05);
  }
}
