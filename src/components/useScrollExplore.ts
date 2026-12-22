import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { clampProgress } from '../lib/journey';

/** Own canvas gestures only; panels, links, pinch zoom and browser shortcuts remain native. */
export function useScrollExplore(root: RefObject<HTMLElement>, enabled: boolean, onProgress: (p: number) => void) {
  const [progress, setProgress] = useState(0);
  const value = useRef(0);
  const callback = useRef(onProgress);
  callback.current = onProgress;
  const frame = useRef(0);
  const set = useCallback((p: number, seek = true) => {
    value.current = clampProgress(p);
    setProgress(value.current);
    cancelAnimationFrame(frame.current);
    if (seek) frame.current = requestAnimationFrame(() => callback.current(value.current));
  }, []);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  useEffect(() => {
    const el = root.current;
    if (!el || !enabled) return;
    let pointer: number | null = null;
    let lastY = 0;
    const canvasTarget = (e: Event) => e.target instanceof HTMLCanvasElement;
    const wheel = (e: WheelEvent) => {
      if (!canvasTarget(e) || e.ctrlKey || e.metaKey) return;
      e.preventDefault(); e.stopPropagation();
      const pixels = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1);
      set(value.current + pixels / 2600);
    };
    const down = (e: PointerEvent) => {
      if (!canvasTarget(e)) return;
      if (pointer !== null) { pointer = null; return; }
      pointer = e.pointerId; lastY = e.clientY;
      (e.target as HTMLCanvasElement).setPointerCapture(e.pointerId);
      e.preventDefault(); e.stopPropagation();
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      e.preventDefault(); e.stopPropagation();
      set(value.current + (lastY - e.clientY) / 1300);
      lastY = e.clientY;
    };
    const up = (e: PointerEvent) => { if (e.pointerId === pointer) pointer = null; };
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest('button, a, input, select, textarea, [role="dialog"] [role="dialog"]')) return;
      const delta = e.key === 'ArrowDown' || e.key === 'PageDown' ? .05 : e.key === 'ArrowUp' || e.key === 'PageUp' ? -.05 : 0;
      if (!delta && e.key !== 'Home' && e.key !== 'End') return;
      e.preventDefault(); e.stopPropagation();
      set(e.key === 'Home' ? 0 : e.key === 'End' ? 1 : value.current + delta);
    };
    el.addEventListener('wheel', wheel, { capture: true, passive: false });
    el.addEventListener('pointerdown', down, true);
    el.addEventListener('pointermove', move, true);
    el.addEventListener('pointerup', up, true);
    el.addEventListener('pointercancel', up, true);
    el.addEventListener('keydown', key, true);
    return () => {
      cancelAnimationFrame(frame.current);
      el.removeEventListener('wheel', wheel, true);
      el.removeEventListener('pointerdown', down, true);
      el.removeEventListener('pointermove', move, true);
      el.removeEventListener('pointerup', up, true);
      el.removeEventListener('pointercancel', up, true);
      el.removeEventListener('keydown', key, true);
    };
  }, [enabled, root, set]);
  return { progress, setProgress: set };
}
