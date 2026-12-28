// One highlight that slides between the buttons of a group. It only moves a clip
// on a single layer, so nothing in the page is laid out again.
import { useLayoutEffect, useRef } from 'react';

const ON = ':scope > [aria-pressed="true"], :scope > [aria-current="step"], :scope > [aria-current="page"]';

export function useGlide<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    let raf = 0;
    const place = () => {
      const on = box.querySelector<HTMLElement>(ON);
      if (!on || !on.offsetWidth) { box.dataset.glide = 'off'; return; }
      const set = (name: string, value: number) => box.style.setProperty(name, `${Math.max(0, value)}px`);
      set('--g-top', on.offsetTop);
      set('--g-left', on.offsetLeft);
      set('--g-right', box.clientWidth - on.offsetLeft - on.offsetWidth);
      set('--g-bottom', box.clientHeight - on.offsetTop - on.offsetHeight);
      if (box.dataset.glide === 'on') return;
      // The first position is not a move, so it is not animated.
      box.dataset.glide = 'set';
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => { raf = requestAnimationFrame(() => { box.dataset.glide = 'on'; }); });
    };
    place();
    const marks = new MutationObserver(place);
    marks.observe(box, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-pressed', 'aria-current'] });
    const size = new ResizeObserver(place);
    size.observe(box);
    return () => { cancelAnimationFrame(raf); marks.disconnect(); size.disconnect(); };
  }, []);
  return ref;
}
