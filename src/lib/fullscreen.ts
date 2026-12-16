// Fullscreen API with the WebKit-prefixed fallback (older iPadOS / Safari).
// iPhone Safari exposes neither for ordinary elements: callers then hide the
// button or switch to a CSS full-viewport mode instead.

type WebkitDocument = Document & {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
};
type WebkitElement = HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };

export function fullscreenSupported(): boolean {
  if (typeof document === 'undefined') return false;
  const d = document as WebkitDocument;
  const el = document.documentElement as WebkitElement;
  return Boolean((d.fullscreenEnabled && el.requestFullscreen) || (d.webkitFullscreenEnabled && el.webkitRequestFullscreen));
}

export function fullscreenElement(): Element | null {
  if (typeof document === 'undefined') return null;
  const d = document as WebkitDocument;
  return d.fullscreenElement ?? d.webkitFullscreenElement ?? null;
}

export async function enterFullscreen(el: HTMLElement): Promise<boolean> {
  const w = el as WebkitElement;
  try {
    if (el.requestFullscreen) await el.requestFullscreen();
    else if (w.webkitRequestFullscreen) await w.webkitRequestFullscreen();
    else return false;
    return true;
  } catch {
    return false;
  }
}

export async function exitFullscreen(): Promise<void> {
  const d = document as WebkitDocument;
  try {
    if (d.fullscreenElement && d.exitFullscreen) await d.exitFullscreen();
    else if (d.webkitFullscreenElement && d.webkitExitFullscreen) await d.webkitExitFullscreen();
  } catch { /* already out */ }
}

/** Subscribe to both event names; returns the unsubscribe. */
export function onFullscreenChange(cb: () => void): () => void {
  document.addEventListener('fullscreenchange', cb);
  document.addEventListener('webkitfullscreenchange', cb);
  return () => {
    document.removeEventListener('fullscreenchange', cb);
    document.removeEventListener('webkitfullscreenchange', cb);
  };
}
