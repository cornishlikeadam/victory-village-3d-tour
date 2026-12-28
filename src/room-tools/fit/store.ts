import { useSyncExternalStore } from 'react';
import { makeStore } from '../sun/makeStore';
import { openMiddle, type Piece, type RoomGrid } from './grid';

const initialSize = { w: 0.48, d: 0.52, h: 0.85 };
export const fitStore = makeStore<{ room?: string; grid?: RoomGrid | null; piece?: Piece }>({});
export const useFit = () => useSyncExternalStore(fitStore.subscribe, fitStore.get);

export function setFitRoom(room: string, grid: RoomGrid | null) {
  fitStore.set({
    room,
    grid,
    piece: grid ? { ...openMiddle(grid), ...initialSize, yaw: 0 } : undefined,
  });
}

export function movePiece(change: Partial<Piece>) {
  const { piece } = fitStore.get();
  if (piece) fitStore.set({ piece: { ...piece, ...change } });
}
