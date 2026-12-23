// The small pop-out box: which pages it holds, and whether it is showing.
import { useSyncExternalStore } from 'react';

export interface PopState { open: boolean; big: boolean; tabs: string[]; tab: number }
let state: PopState = { open: false, big: false, tabs: ['#/tower/sail'], tab: 0 };
const listeners = new Set<() => void>();
export const popStore = {
  get: () => state,
  set(patch: Partial<PopState>) { state = { ...state, ...patch }; listeners.forEach((l) => l()); },
};
export const usePop = () => useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, popStore.get);
