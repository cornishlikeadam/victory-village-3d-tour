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
const foil = { x: 0, y: 0 };
/** Where the light is now, for a foil that has just appeared. */
export const foilNow = () => ({ '--holo-x': foil.x.toFixed(3), '--holo-y': foil.y.toFixed(3) }) as Record<string, string>;

export function startFoil(): void {
  if (foiling || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  foiling = true;
  let raf = 0;
  const goal = { x: 0, y: 0 };
  // Eased toward the goal, so changing from scroll to finger never jumps, and it stops once it is there.
  const paint = () => {
    foil.x += (goal.x - foil.x) * 0.14;
    foil.y += (goal.y - foil.y) * 0.14;
    const there = Math.abs(goal.x - foil.x) + Math.abs(goal.y - foil.y) < 0.004;
    if (there) Object.assign(foil, goal);
    const now = Object.entries(foilNow());
    // Set on each foil, not on the page, so nothing else has its styles worked out again.
    document.querySelectorAll<HTMLElement>('.foil').forEach((el) => now.forEach(([name, value]) => el.style.setProperty(name, value)));
    raf = there ? 0 : requestAnimationFrame(paint);
  };
  const to = (nx: number, ny: number, least = 0) => {
    const x = Math.max(-1, Math.min(1, nx)), y = Math.max(-1, Math.min(1, ny));
    if (Math.abs(x - goal.x) + Math.abs(y - goal.y) <= least) return;
    goal.x = x; goal.y = y;
    raf ||= requestAnimationFrame(paint);
  };
  window.addEventListener('pointermove', (event) => to((event.clientX / window.innerWidth) * 2 - 1, (event.clientY / window.innerHeight) * 2 - 1), { passive: true });
  window.addEventListener('scroll', () => to(Math.sin(window.scrollY / 220), Math.sin(window.scrollY / 260)), { passive: true });
  window.addEventListener('deviceorientation', ({ beta, gamma }) => {
    if (beta === null || gamma === null) return;
    // Left-right and front-back trade places when the phone lies on its side.
    const angle = window.screen.orientation?.angle ?? 0;
    const [side, front] = angle === 90 ? [beta, -gamma] : angle === 270 ? [-beta, gamma] : [gamma, beta];
    to(side / 32, (front - 45) / 32, 0.04);
  }, { passive: true });
}
