// A new panel arrives as a mosaic of characters, then a ragged edge sweeps
// across and leaves the finished panel behind. Rooms use their own picture.
import { useEffect, useRef } from 'react';

const GLYPHS = '··::+x*%#▪◆';
const TONES = [[127, 184, 164], [243, 181, 98], [217, 116, 79], [233, 201, 143], [58, 104, 94]];
const CW = 10;
const CH = 14;
const FILL = 520;
const SWEEP = 760;

export function Reveal({ image, seed, onDone }: { image?: string | null; seed: number; onDone: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const canvas = ref.current;
    const g = canvas?.getContext('2d');
    if (!canvas || !g || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { done.current(); return; }
    // Layout size, not the on-screen one: the pad may be zoomed.
    const w = (canvas.width = canvas.offsetWidth);
    const h = (canvas.height = canvas.offsetHeight);
    const cols = Math.ceil(w / CW);
    const rows = Math.ceil(h / CH);
    const wave = (x: number, y: number) =>
      (Math.sin(x * 0.11 + seed) + Math.sin(y * 0.19 - seed * 1.7) + Math.sin((x + y) * 0.07 + seed * 0.6) + 3) / 6;
    let photo: Uint8ClampedArray | null = null;
    if (image) {
      const img = new Image();
      img.onload = () => {
        const small = document.createElement('canvas');
        small.width = cols; small.height = rows;
        const s = small.getContext('2d', { willReadFrequently: true });
        if (!s) return;
        try { s.drawImage(img, 0, 0, cols, rows); photo = s.getImageData(0, 0, cols, rows).data; } catch { /* picture from another host: keep the waves */ }
      };
      img.src = image;
    }
    g.font = `500 12px "DM Mono", ui-monospace, monospace`;
    g.textBaseline = 'top';
    let raf = 0;
    const t0 = performance.now();
    const draw = (now: number) => {
      const t = now - t0;
      const k = Math.min(1, Math.max(0, (t - FILL) / SWEEP));
      const edge = (1 - (1 - k) ** 2.2) * (w + 90) - 30;
      g.clearRect(0, 0, w, h);
      const tick = Math.floor(t / 70);
      for (let y = 0; y < rows; y += 1) {
        // Each line of characters gives way at its own moment.
        const rag = k > 0 ? Math.sin(y * 12.9 + tick * 1.3 + seed) * 26 : -w;
        const from = k > 0 ? edge + rag : 0;
        g.fillStyle = '#12110f';
        if (from < w) g.fillRect(Math.max(0, from), y * CH, w, CH);
        for (let x = Math.max(0, Math.floor(from / CW)); x < cols; x += 1) {
          const n = wave(x, y);
          const hash = Math.abs(Math.sin(x * 78.2 + y * 37.7 + seed) * 43758.5) % 1;
          if (hash > t / FILL + 0.12) continue;
          let c = TONES[Math.floor(n * TONES.length * 1.6 + hash * 0.9) % TONES.length];
          let lum = n;
          if (photo) {
            const i = (y * cols + x) * 4;
            c = [photo[i], photo[i + 1], photo[i + 2]];
            lum = (c[0] + c[1] + c[2]) / 765;
          }
          const flick = (Math.floor(hash * 7) + tick) % 9 === 0 ? 2 : 0;
          g.globalAlpha = 0.35 + 0.65 * lum;
          g.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
          g.fillText(GLYPHS[Math.min(GLYPHS.length - 1, Math.floor(lum * GLYPHS.length) + flick)], x * CW, y * CH);
        }
        g.globalAlpha = 1;
        if (k > 0 && k < 1 && (y * 7 + tick) % 5 === 0) {
          g.fillStyle = y % 2 ? '#f3b562' : '#7fb8a4';
          g.fillRect(from - 14, y * CH + 4, 12 + ((y * 31 + tick * 17) % 34), 4);
        }
      }
      if (k < 1) raf = requestAnimationFrame(draw);
      else done.current();
    };
    raf = requestAnimationFrame(draw);
    // A hidden tab stops animation frames; the panel must still appear.
    const stop = window.setTimeout(() => done.current(), FILL + SWEEP + 900);
    return () => { cancelAnimationFrame(raf); window.clearTimeout(stop); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <canvas ref={ref} className="reveal" aria-hidden="true" />;
}
