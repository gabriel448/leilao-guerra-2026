"use client";

import { useEffect, useRef, useState } from "react";

const OUT = 600; // tamanho final da foto (quadrada)

/**
 * Janela pra ajustar a foto: arrastar pra posicionar, zoom e girar.
 * Devolve a foto recortada em quadrado (JPEG 600x600).
 */
export function PhotoCropper({
  src,
  title,
  onCancel,
  onDone,
}: {
  src: string;
  title: string;
  onCancel: () => void;
  onDone: (blob: Blob) => Promise<string | null>;
}) {
  const view = useRef<HTMLDivElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [V, setV] = useState(300);
  const [zoom, setZoom] = useState(1);
  const [rot, setRot] = useState(0); // 0..3 (vezes 90°)
  const [off, setOff] = useState({ x: 0, y: 0 });
  const [busy, setBusy] = useState(false);
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  useEffect(() => {
    const i = new Image();
    if (!src.startsWith("blob:")) i.crossOrigin = "anonymous";
    i.onload = () => setImg(i);
    i.onerror = () => setErr("Não consegui abrir essa foto. Envie de novo.");
    i.src = src;
  }, [src]);

  useEffect(() => {
    const measure = () => setV(view.current?.clientWidth ?? 300);
    measure();
    window.addEventListener("resize", measure);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("keydown", onKey);
    };
  }, [onCancel]);

  const w = img?.naturalWidth ?? 1;
  const h = img?.naturalHeight ?? 1;
  const rw = rot % 2 ? h : w; // largura depois de girar
  const rh = rot % 2 ? w : h;
  const base = Math.max(V / rw, V / rh); // cobre o quadrado
  const s = base * zoom;

  const clamp = (o: { x: number; y: number }, sc = s) => {
    const mx = Math.max(0, (rw * sc - V) / 2);
    const my = Math.max(0, (rh * sc - V) / 2);
    return { x: Math.min(mx, Math.max(-mx, o.x)), y: Math.min(my, Math.max(-my, o.y)) };
  };

  // Mantém dentro do quadrado quando muda zoom, giro ou tamanho.
  useEffect(() => {
    setOff((o) => clamp(o));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom, rot, V, img]);

  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, ox: off.x, oy: off.y };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    setOff(clamp({ x: d.ox + e.clientX - d.x, y: d.oy + e.clientY - d.y }));
  };
  const onPointerUp = () => (drag.current = null);
  const onWheel = (e: React.WheelEvent) => {
    setZoom((z) => Math.min(4, Math.max(1, z * (e.deltaY < 0 ? 1.08 : 1 / 1.08))));
  };

  const save = async () => {
    if (!img) return;
    setBusy(true);
    setErr(null);
    try {
      const c = document.createElement("canvas");
      c.width = OUT;
      c.height = OUT;
      const ctx = c.getContext("2d")!;
      const k = OUT / V;
      ctx.fillStyle = "#1b2018";
      ctx.fillRect(0, 0, OUT, OUT);
      ctx.translate(OUT / 2 + off.x * k, OUT / 2 + off.y * k);
      ctx.rotate((rot * Math.PI) / 2);
      ctx.scale(s * k, s * k);
      ctx.drawImage(img, -w / 2, -h / 2);
      const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error())), "image/jpeg", 0.88));
      const e = await onDone(blob);
      if (e) setErr(e);
    } catch {
      setErr("Não consegui salvar essa foto. Envie a imagem de novo.");
    }
    setBusy(false);
  };

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <div className="modal cropper" role="dialog" aria-modal="true" aria-label={`Ajustar foto de ${title}`} onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" onClick={onCancel} aria-label="Fechar">
          ×
        </button>
        <div>
          <span className="eyebrow gold">Ajustar foto</span>
          <h2 style={{ margin: "2px 0 0", fontFamily: "var(--display)" }}>{title}</h2>
        </div>
        <div
          ref={view}
          className="crop-view"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onWheel={onWheel}
        >
          {img && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={src}
              alt=""
              draggable={false}
              style={{
                width: w,
                height: h,
                transform: `translate(-50%, -50%) translate(${off.x}px, ${off.y}px) rotate(${rot * 90}deg) scale(${s})`,
              }}
            />
          )}
          {!img && !err && <span className="muted">Carregando…</span>}
          <div className="crop-guide" aria-hidden />
        </div>
        <p className="muted small" style={{ margin: 0 }}>
          Arraste pra posicionar. O círculo mostra como a foto aparece nos cantos da mesa.
        </p>
        <div className="row gap-m wrap">
          <label className="row gap-s grow soft small" htmlFor="crop-zoom">
            Zoom
            <input
              id="crop-zoom"
              className="grow"
              type="range"
              min={1}
              max={4}
              step={0.01}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
            />
          </label>
          <button className="btn btn-s" onClick={() => setRot((r) => (r + 3) % 4)} aria-label="Girar pra esquerda">
            ⟲ Girar
          </button>
          <button className="btn btn-s" onClick={() => setRot((r) => (r + 1) % 4)} aria-label="Girar pra direita">
            Girar ⟳
          </button>
          <button className="btn btn-s" onClick={() => { setZoom(1); setRot(0); setOff({ x: 0, y: 0 }); }}>
            Centralizar
          </button>
        </div>
        {err && <p className="error" style={{ margin: 0 }}>{err}</p>}
        <div className="row gap-s" style={{ justifyContent: "flex-end" }}>
          <button className="btn" onClick={onCancel}>
            Cancelar
          </button>
          <button className="btn btn-gold" disabled={!img || busy} onClick={save}>
            {busy ? "Salvando…" : "Salvar foto"}
          </button>
        </div>
      </div>
    </div>
  );
}
