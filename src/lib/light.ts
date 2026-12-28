// Glass catches the light where the pointer is. One listener for the whole page.
let started = false;

export function startLight(): void {
  if (started || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  started = true;
  let raf = 0;
  let last: PointerEvent | null = null;
  window.addEventListener('pointermove', (event) => {
    last = event;
    raf ||= requestAnimationFrame(() => {
      raf = 0;
      const glass = (last?.target as Element | null)?.closest?.<HTMLElement>('.lit');
      if (!glass || !last) return;
      const box = glass.getBoundingClientRect();
      glass.style.setProperty('--mx', `${(last.clientX - box.left).toFixed(0)}px`);
      glass.style.setProperty('--my', `${(last.clientY - box.top).toFixed(0)}px`);
    });
  }, { passive: true });
}

// Foil answers the pointer, the scroll and, where the phone shares it, the tilt of the hand.
let foiling = false;
export function startFoil(): void {
  if (foiling || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  foiling = true;
  let raf = 0;
  let x = 0;
  let y = 0;
  const paint = () => {
    raf = 0;
    // Set on each foil, not on the page, so nothing else has its styles worked out again.
    document.querySelectorAll<HTMLElement>('.foil').forEach((foil) => {
      foil.style.setProperty('--holo-x', x.toFixed(3));
      foil.style.setProperty('--holo-y', y.toFixed(3));
    });
  };
  const to = (nx: number, ny: number) => { x = Math.max(-1, Math.min(1, nx)); y = Math.max(-1, Math.min(1, ny)); raf ||= requestAnimationFrame(paint); };
  window.addEventListener('pointermove', (event) => to((event.clientX / window.innerWidth) * 2 - 1, (event.clientY / window.innerHeight) * 2 - 1), { passive: true });
  window.addEventListener('scroll', () => to(Math.sin(window.scrollY / 220), Math.cos(window.scrollY / 260)), { passive: true });
  window.addEventListener('deviceorientation', (event) => { if (event.gamma !== null && event.beta !== null) to(event.gamma / 32, (event.beta - 45) / 32); }, { passive: true });
}
