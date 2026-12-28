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
