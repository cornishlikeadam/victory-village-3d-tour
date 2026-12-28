// What the camera layer, the room behind it and the buttons share. They live in different React roots.
import { useSyncExternalStore } from 'react';
import { makeStore } from '../sun/makeStore.ts';

export type HandPhase = 'off' | 'intro' | 'starting' | 'loading' | 'on' | 'error';
export type Facing = 'user' | 'environment';
export interface HandState {
  phase: HandPhase;
  /** Why it stopped, in words for the visitor. */
  error?: string;
  facing: Facing;
  /** The camera picture is not drawn, only the hand's outline. The camera still runs. */
  hidden: boolean;
  /** Front cameras show a mirror picture, as people expect of themselves. */
  mirrored: boolean;
  /** The running camera, and the part of the page its picture fills. */
  video?: HTMLVideoElement;
  frame?: HTMLElement;
}
export const handStore = makeStore<HandState>({ phase: 'off', facing: 'user', hidden: false, mirrored: true, error: undefined, video: undefined, frame: undefined });
export const useHand = () => useSyncExternalStore(handStore.subscribe, handStore.get);

/** On a phone the camera on the back looks at the room, so the hand reaches into it. */
const holdsIt = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
export const openHand = () => handStore.set({ phase: 'intro', error: undefined, facing: holdsIt() ? 'environment' : 'user' });
export const closeHand = () => handStore.set({ phase: 'off', error: undefined });
export const handIsOpen = (phase: HandPhase) => phase !== 'off';
