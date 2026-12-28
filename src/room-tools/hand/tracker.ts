// The hand tracker and the camera. Both files it needs come from this site, so nothing is asked of another one.
import type { HandLandmarker } from '@mediapipe/tasks-vision';
import type { Facing } from './store.ts';

const HOME = `${import.meta.env.BASE_URL}hands/`;

export async function loadTracker(): Promise<HandLandmarker> {
  const { HandLandmarker: Tracker } = await import('@mediapipe/tasks-vision');
  const files = { wasmLoaderPath: `${HOME}vision_wasm_internal.js`, wasmBinaryPath: `${HOME}vision_wasm_internal.wasm` };
  const make = (delegate: 'GPU' | 'CPU') => Tracker.createFromOptions(files, {
    baseOptions: { modelAssetPath: `${HOME}hand_landmarker.task`, delegate }, runningMode: 'VIDEO', numHands: 1,
  });
  try { return await make('GPU'); } catch { return make('CPU'); }
}

export const openCamera = (facing: Facing): Promise<MediaStream> => {
  if (!navigator.mediaDevices?.getUserMedia) return Promise.reject(new DOMException('', 'NotSupportedError'));
  return navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } } });
};
export const closeCamera = (stream?: MediaStream) => stream?.getTracks().forEach((track) => track.stop());

/** What went wrong, and what to do about it. */
export function cameraTrouble(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'The camera is blocked for this site. Allow it in the browser’s site settings, then start again.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No camera was found on this device.';
  if (name === 'NotReadableError' || name === 'AbortError') return 'Another app is using the camera. Close it, then start again.';
  if (name === 'NotSupportedError') return 'This browser does not let a page use the camera. Try Safari or Chrome.';
  return 'Hand tracking did not load. Check the connection, then start again.';
}
