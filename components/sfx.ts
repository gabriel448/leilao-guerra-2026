"use client";

/**
 * Sons de cassino sintetizados na hora (Web Audio, sem arquivos).
 * Tudo passa por uma "sala" com reverb, que é o que tira a cara de bip.
 * O navegador só libera som depois de um clique/toque na página.
 */

type Ctx = BaseAudioContext;
type Out = { dry: AudioNode; wet: AudioNode };

let ctx: AudioContext | null = null;
let bus: Out | null = null;
let muted = false;
let unlockBound = false;

const KEY = "leilao-som";

try {
  muted = typeof window !== "undefined" && window.localStorage.getItem(KEY) === "off";
} catch {
  /* sem storage */
}

/** Resposta de sala sintética (cassino: salão grande, tapete, pouco eco). */
function roomIR(a: Ctx, seconds = 1.9) {
  const len = Math.floor(a.sampleRate * seconds);
  const ir = a.createBuffer(2, len, a.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 3.2) * (i < a.sampleRate * 0.012 ? 0.3 : 1);
    }
  }
  return ir;
}

/** Monta saída com mistura seca + reverb. */
export function makeBus(a: Ctx, dest: AudioNode, volume = 0.7): Out {
  const master = a.createGain();
  master.gain.value = volume;
  const comp = a.createDynamicsCompressor();
  comp.threshold.value = -16;
  comp.ratio.value = 4;
  master.connect(comp).connect(dest);
  const dry = a.createGain();
  dry.gain.value = 1;
  dry.connect(master);
  const conv = a.createConvolver();
  conv.buffer = roomIR(a);
  const wet = a.createGain();
  wet.gain.value = 0.32;
  const pre = a.createBiquadFilter();
  pre.type = "highpass";
  pre.frequency.value = 250;
  wet.connect(pre).connect(conv).connect(master);
  return { dry, wet };
}

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    bus = makeBus(ctx, ctx.destination);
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

function ready(): [AudioContext, Out] | null {
  if (muted) return null;
  const a = audio();
  if (!a || a.state !== "running" || !bus) return null;
  return [a, bus];
}

// ---------- peças básicas ----------

/** Liga um nó na saída, com panorâmica e quanto vai pro reverb. */
function route(a: Ctx, o: Out, node: AudioNode, pan = 0, send = 1) {
  const p = a.createStereoPanner();
  p.pan.value = Math.max(-1, Math.min(1, pan));
  node.connect(p);
  p.connect(o.dry);
  if (send > 0) {
    const s = a.createGain();
    s.gain.value = send;
    p.connect(s).connect(o.wet);
  }
}

let noiseBuf: AudioBuffer | null = null;
let noiseOwner: Ctx | null = null;
function whiteNoise(a: Ctx) {
  if (!noiseBuf || noiseOwner !== a) {
    noiseOwner = a;
    noiseBuf = a.createBuffer(1, a.sampleRate * 2, a.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}

/** Rajada de ruído filtrado (estalo, raspão, papel). */
function burst(a: Ctx, o: Out, t: number, dur: number, vol: number, type: BiquadFilterType, f0: number, f1 = f0, q = 1, pan = 0, send = 0.6) {
  const src = a.createBufferSource();
  src.buffer = whiteNoise(a);
  const f = a.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.004, dur / 4));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g);
  route(a, o, g, pan, send);
  src.start(t, Math.random() * 1.5);
  src.stop(t + dur + 0.02);
}

/** Objeto que vibra em vários modos (metal, cerâmica): soma de senoides com decaimentos diferentes. */
function modal(a: Ctx, o: Out, t: number, f: number, modes: [number, number, number][], vol: number, pan = 0, send = 0.7) {
  const g = a.createGain();
  g.gain.value = vol;
  route(a, o, g, pan, send);
  for (const [ratio, amp, decay] of modes) {
    const osc = a.createOscillator();
    osc.frequency.value = f * ratio;
    const e = a.createGain();
    e.gain.setValueAtTime(0.0001, t);
    e.gain.exponentialRampToValueAtTime(amp, t + 0.002);
    e.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    osc.connect(e).connect(g);
    osc.start(t);
    osc.stop(t + decay + 0.02);
  }
}

// ---------- sons ----------

/** Ficha de argila batendo em outra ficha. */
function chipClack(a: Ctx, o: Out, t: number, pan = 0, vol = 1) {
  const f = 2600 + Math.random() * 900;
  burst(a, o, t, 0.012, 0.9 * vol, "highpass", 1800, 1800, 0.7, pan, 0.3);
  modal(a, o, t, f, [[1, 0.5, 0.05], [1.53, 0.35, 0.035], [2.37, 0.2, 0.025]], 0.35 * vol, pan, 0.35);
}

/** Pilha de fichas sendo jogada na mesa: vários estalos rápidos. */
function chipStack(a: Ctx, o: Out, t: number, count: number, pan = 0) {
  let at = t;
  for (let i = 0; i < count; i++) {
    chipClack(a, o, at, pan + (Math.random() - 0.5) * 0.2, i === 0 ? 1 : 0.75 - i * 0.05);
    at += 0.028 + Math.random() * 0.045;
  }
  // feltro abafando
  burst(a, o, t, 0.09, 0.12, "lowpass", 900, 400, 0.7, pan, 0.2);
}

/** Vibrafone/celesta com FM, cara de máquina de cassino. */
function vibe(a: Ctx, o: Out, t: number, freq: number, dur: number, vol: number, pan = 0, send = 0.9) {
  const car = a.createOscillator();
  car.frequency.value = freq;
  const mod = a.createOscillator();
  mod.frequency.value = freq * 3.5;
  const idx = a.createGain();
  idx.gain.setValueAtTime(freq * 1.4, t);
  idx.gain.exponentialRampToValueAtTime(freq * 0.05, t + dur * 0.5);
  mod.connect(idx).connect(car.frequency);
  // tremolo de vibrafone
  const trem = a.createOscillator();
  trem.frequency.value = 5.5;
  const tg = a.createGain();
  tg.gain.value = 0.18;
  const amp = a.createGain();
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.exponentialRampToValueAtTime(vol, t + 0.004);
  amp.gain.exponentialRampToValueAtTime(vol * 0.35, t + 0.12);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const tremBus = a.createGain();
  tremBus.gain.value = 1;
  trem.connect(tg).connect(tremBus.gain);
  car.connect(amp).connect(tremBus);
  route(a, o, tremBus, pan, send);
  for (const n of [car, mod, trem]) {
    n.start(t);
    n.stop(t + dur + 0.05);
  }
}

/** Moeda caindo na bandeja de metal. */
function coin(a: Ctx, o: Out, t: number, vol: number, pan: number) {
  const f = 3200 + Math.random() * 2600;
  burst(a, o, t, 0.006, 0.55 * vol, "highpass", 4500, 4500, 0.7, pan, 0.4);
  burst(a, o, t + 0.004, 0.05, 0.12 * vol, "bandpass", f * 1.2, f, 3, pan, 0.4);
  modal(a, o, t, f, [[1, 0.4, 0.16], [1.47, 0.3, 0.11], [2.09, 0.25, 0.08], [2.56, 0.15, 0.06], [3.3, 0.1, 0.04]], 0.11 * vol, pan, 0.55);
}

/** Martelo de leiloeiro batendo na madeira. */
function gavel(a: Ctx, o: Out, t: number, vol = 1) {
  const osc = a.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(190, t);
  osc.frequency.exponentialRampToValueAtTime(85, t + 0.12);
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.9 * vol, t + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
  osc.connect(g);
  route(a, o, g, 0, 0.5);
  osc.start(t);
  osc.stop(t + 0.2);
  burst(a, o, t, 0.035, 0.7 * vol, "bandpass", 1400, 900, 1.4, 0, 0.6);
  modal(a, o, t, 420, [[1, 0.5, 0.09], [2.6, 0.3, 0.05], [4.1, 0.15, 0.03]], 0.3 * vol, 0, 0.5);
}

/** Acorde de "metais" (fanfarra de vitória) com leve ataque. */
function brass(a: Ctx, o: Out, t: number, freqs: number[], dur: number, vol: number) {
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.03, dur / 4));
  g.gain.setValueAtTime(vol, t + dur * 0.55);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const lp = a.createBiquadFilter();
  lp.type = "lowpass";
  lp.Q.value = 0.8;
  lp.frequency.setValueAtTime(600, t);
  lp.frequency.exponentialRampToValueAtTime(3200, t + 0.08);
  lp.frequency.exponentialRampToValueAtTime(1500, t + dur);
  lp.connect(g);
  route(a, o, g, 0, 0.8);
  const vib = a.createOscillator();
  vib.frequency.value = 5;
  const vg = a.createGain();
  vg.gain.value = 4;
  vib.connect(vg);
  vib.start(t + 0.15);
  vib.stop(t + dur);
  for (const f of freqs) {
    for (const det of [-6, 5]) {
      const osc = a.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.value = f;
      osc.detune.value = det;
      vg.connect(osc.detune);
      const og = a.createGain();
      og.gain.value = 0.5 / freqs.length;
      osc.connect(og).connect(lp);
      osc.start(t);
      osc.stop(t + dur + 0.05);
    }
  }
}

// Escala pentatônica (Lá maior): soa bem seja qual for o valor.
const PENTA = [0, 2, 4, 7, 9];
function pitchFor(amount: number) {
  const step = Math.max(0, Math.round(amount / 5));
  const semis = Math.floor(step / 5) * 12 + PENTA[step % 5];
  return 220 * Math.pow(2, Math.min(semis, 36) / 12);
}

// ---------- o que a mesa toca ----------

export function playChip(a: Ctx, o: Out, t: number, amount = 5) {
  chipStack(a, o, t, Math.min(6, 2 + Math.floor(amount / 15)), (Math.random() - 0.5) * 0.6);
}

export function playBid(a: Ctx, o: Out, t: number, amount: number) {
  const f = pitchFor(amount);
  vibe(a, o, t, f, 1.3, 0.32, 0.1);
  vibe(a, o, t + 0.09, f * 1.5, 0.9, 0.12, -0.15);
}

export function playOpen(a: Ctx, o: Out, t: number) {
  // carta saindo do baralho e deslizando no feltro
  burst(a, o, t, 0.03, 0.35, "highpass", 3500, 3500, 0.8, -0.2, 0.3);
  burst(a, o, t + 0.03, 0.22, 0.22, "bandpass", 2600, 900, 0.9, 0.1, 0.4);
  burst(a, o, t + 0.24, 0.04, 0.25, "lowpass", 1200, 500, 0.8, 0.2, 0.3);
  // sininho de "nova rodada"
  vibe(a, o, t + 0.26, 659.25, 1.2, 0.14, 0);
  vibe(a, o, t + 0.36, 987.77, 1.2, 0.1, 0);
}

export function playSold(a: Ctx, o: Out, t: number, price: number) {
  // 1) martelada do leiloeiro
  gavel(a, o, t, 1);
  // 2) fanfarra de vitória: "tan-tan-taaaan" (Dó maior)
  const C = 261.63;
  const tri = (r: number) => [C * r, C * r * 1.26, C * r * 1.498];
  const t1 = t + 0.22;
  brass(a, o, t1, tri(1), 0.15, 0.42);
  brass(a, o, t1 + 0.17, tri(1), 0.15, 0.42);
  brass(a, o, t1 + 0.34, [...tri(1), C * 2], 1.7, 0.45);
  // brilho de vibrafone subindo
  [0, 4, 7, 12, 16, 19].forEach((s, i) => vibe(a, o, t1 + 0.34 + i * 0.05, C * 2 * Math.pow(2, s / 12), 1.4, 0.07, (i % 2 ? 1 : -1) * 0.3));
  // 3) chuva de moedas: começa forte e vai rareando
  const n = Math.min(32, 10 + Math.round(price * 0.4));
  let at = t1 + 0.42;
  for (let i = 0; i < n; i++) {
    coin(a, o, at, (0.8 + Math.random() * 0.4) * (1 - i / (n * 1.4)), (Math.random() - 0.5) * 1.4);
    at += 0.018 + Math.random() * 0.035 + (i / n) * 0.04;
  }
}

// ---------- chamadas da página ----------

export function sfxChip(amount = 5) {
  const r = ready();
  if (r) playChip(r[0], r[1], r[0].currentTime, amount);
}
export function sfxBid(amount: number) {
  const r = ready();
  if (r) playBid(r[0], r[1], r[0].currentTime, amount);
}
export function sfxOpen() {
  const r = ready();
  if (r) playOpen(r[0], r[1], r[0].currentTime);
}
export function sfxSold(price: number) {
  const r = ready();
  if (r) playSold(r[0], r[1], r[0].currentTime, price);
}
