// Moving the room with a hand in front of the camera. The start card, the camera, the tracker,
// and the hand drawn in front of the room. What the hand means is decided in rules.ts, and what
// it does to the room goes through the same mover as a finger or mouse.
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUpDown, Camera, Eye, EyeOff, Grab, Hand, Loader2, Orbit, RotateCw, SwitchCamera, X } from 'lucide-react';
import type { HandLandmarker } from '@mediapipe/tasks-vision';
import { theMover } from '../arrange/mover';
import { arrangeStore, setUnlocked } from '../arrange/store';
import { named } from '../arrange/words';
import { coverFit, HandRules, onStage, readHand, Steady, type Fit, type Point } from './rules';
import { closeHand, handStore, useHand } from './store';
import { cameraTrouble, closeCamera, loadTracker, openCamera } from './tracker';
import './hand.css';

const GESTURES = [
  { Icon: Grab, does: 'Pinch on a piece', means: 'Pick it up' },
  { Icon: Hand, does: 'Open your fingers', means: 'Put it down' },
  { Icon: RotateCw, does: 'Turn your wrist while pinching', means: 'Turn the piece' },
  { Icon: Orbit, does: 'Pinch empty space and move', means: 'Turn the room' },
  { Icon: ArrowUpDown, does: 'Two fingers up, move up or down', means: 'Scroll closer or further' },
];
/** At most 30 looks a second. A hand needs no more, and the fan stays quiet. */
const PACE = 1000 / 31;
const FINGERS = [[0, 1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];
const PALM = [0, 1, 2, 5, 9, 13, 17];

/** The hand itself, cut out of the camera picture along its bones, so it passes in front of the furniture. */
function drawHand(ctx: CanvasRenderingContext2D, points: Point[], video: HTMLVideoElement | undefined, fit: Fit) {
  const palm = Math.hypot(points[5].x - points[17].x, points[5].y - points[17].y, 1);
  const line = (ids: number[]) => { ctx.beginPath(); ids.forEach((id, i) => ctx[i ? 'lineTo' : 'moveTo'](points[id].x, points[id].y)); };
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (video) {
    ctx.strokeStyle = ctx.fillStyle = '#000';
    ctx.lineWidth = palm * 0.42;
    line(PALM); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.lineWidth = palm * 0.36;
    FINGERS.forEach((finger) => { line(finger); ctx.stroke(); });
    ctx.globalCompositeOperation = 'source-in';
    ctx.save();
    if (fit.mirrored) { ctx.translate(fit.left * 2 + fit.width, 0); ctx.scale(-1, 1); }
    ctx.drawImage(video, fit.left, fit.top, fit.width, fit.height);
    ctx.restore();
    ctx.globalCompositeOperation = 'source-over';
  } else {
    ctx.strokeStyle = 'rgb(255 255 255 / 0.85)';
    ctx.lineWidth = Math.max(2, palm * 0.07);
    line(PALM); ctx.closePath(); ctx.stroke();
    FINGERS.forEach((finger) => { line(finger); ctx.stroke(); });
  }
}
function drawAim(ctx: CanvasRenderingContext2D, { x, y }: Point, holding: boolean, near: boolean) {
  for (const [width, color] of [[6, 'rgb(0 0 0 / 0.55)'], [3, holding ? '#2ee6a2' : near ? '#ffd60a' : '#fff']] as const) {
    ctx.beginPath(); ctx.arc(x, y, holding ? 11 : 18, 0, Math.PI * 2);
    ctx.lineWidth = width; ctx.strokeStyle = color; ctx.stroke();
  }
}

const nameOf = (id?: string) => {
  const label = arrangeStore.get().plan?.pieces.find((piece) => piece.id === id)?.label;
  return label ? named(label) : 'the piece';
};

export function HandLayer({ roomId }: { roomId: string }) {
  const { phase, error, facing, hidden } = useHand();
  const frame = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const go = useRef<HTMLButtonElement>(null);
  const [says, setSays] = useState('');
  const running = phase === 'starting' || phase === 'loading' || phase === 'on';
  /** Set while tracking, so Escape can put a piece back. */
  const letGo = useRef<() => boolean>(() => false);

  const stop = useCallback(() => closeHand(), []);
  useEffect(() => { if (phase === 'intro' || phase === 'error') go.current?.focus({ preventScroll: true }); }, [phase]);
  useEffect(() => { letGo.current(); }, [roomId]);
  // The buttons that open this can be further down the page than the picture.
  useEffect(() => { if (phase === 'intro' || phase === 'on') frame.current?.parentElement?.scrollIntoView({ block: 'nearest' }); }, [phase]);

  useEffect(() => {
    if (phase === 'off') return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !letGo.current()) stop(); };
    // A camera nobody is looking at is turned off, not left running behind another tab.
    const onHide = () => { if (document.hidden && running) handStore.set({ phase: 'error', error: 'The camera was turned off when you left this page.' }); };
    window.addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', onHide);
    return () => { window.removeEventListener('keydown', onKey); document.removeEventListener('visibilitychange', onHide); };
  }, [phase, running, stop]);

  useEffect(() => {
    if (!running) return;
    const eye = video.current, sheet = canvas.current, box = frame.current, ctx = sheet?.getContext('2d');
    if (!eye || !sheet || !box || !ctx) return;
    // Opened again in the next room, the camera starts over.
    if (handStore.get().phase === 'on') handStore.set({ phase: 'starting' });
    let gone = false, stream: MediaStream | undefined, tracker: HandLandmarker | undefined, next = 0, seen = -1, looked = 0;
    const rules = new HandRules();
    const steady = { x: new Steady(), y: new Steady(), angle: new Steady(1, 0.4) };
    let doing: 'piece' | 'room' | undefined, was: Point = { x: 0, y: 0 }, turnFrom = 0;

    const fail = (reason: unknown) => { if (!gone) handStore.set({ phase: 'error', error: typeof reason === 'string' ? reason : cameraTrouble(reason) }); };
    const release = (keep: boolean) => {
      if (doing === 'piece') theMover()?.drop(keep);
      const had = doing === 'piece';
      doing = undefined;
      return had;
    };
    letGo.current = () => release(false);

    const look = (now: number) => {
      const size = box.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
      const w = Math.round(size.width * dpr), h = Math.round(size.height * dpr);
      if (sheet.width !== w || sheet.height !== h) { sheet.width = w; sheet.height = h; }
      const { mirrored, hidden: bare } = handStore.get();
      const fit = coverFit({ width: eye.videoWidth, height: eye.videoHeight }, size, mirrored);
      const found = tracker!.detectForVideo(eye, now).landmarks[0];
      const points = found?.map((point) => onStage(point, fit));
      const raw = points && readHand(points);
      // The angle is steadied from where it last was, so it never crosses from half a turn left to half a turn right.
      if (raw) turnFrom += Math.atan2(Math.sin(raw.angle - turnFrom), Math.cos(raw.angle - turnFrom));
      const hand = raw && { ...raw, x: steady.x.next(raw.x, now), y: steady.y.next(raw.y, now), angle: steady.angle.next(turnFrom, now) };
      const mover = theMover();
      const act = rules.update(hand ?? null, now);
      if (act?.type === 'grab') {
        const id = mover?.grab(act.x + size.left, act.y + size.top);
        doing = id ? 'piece' : 'room';
        was = act;
        setSays(id ? `Holding ${nameOf(id)}. Open your hand to put it down.` : 'Turning the room.');
      } else if (act?.type === 'move') {
        // Clockwise on the picture is clockwise seen from above, which three.js counts as negative.
        if (doing === 'piece') mover?.carry(act.x + size.left, act.y + size.top, -act.twist);
        else if (doing === 'room') { mover?.orbit(act.x - was.x, act.y - was.y); was = act; }
      } else if (act?.type === 'drop') {
        setSays(release(true) ? 'Put down.' : 'Pinch a piece to pick it up.');
      } else if (act?.type === 'scroll') {
        mover?.zoom(Math.exp(-act.dy * 0.006));
        mover?.orbit(act.dx * 0.6, 0);
        setSays('Scrolling the room.');
      }
      const near = hand && !rules.isHolding ? mover?.over(hand.x + size.left, hand.y + size.top) : undefined;
      if (!rules.isHolding && act?.type !== 'drop' && act?.type !== 'scroll') setSays(!hand ? 'Hold one hand up to the camera.' : near ? `Pinch to pick up ${nameOf(near)}.` : 'Move your hand over a piece, then pinch.');

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (points && hand) {
        drawHand(ctx, points, bare ? undefined : eye, fit);
        drawAim(ctx, hand, rules.isHolding, Boolean(near));
      }
      if (!bare) mover?.redraw();
    };
    const tick = (now: number) => {
      if (gone) return;
      next = requestAnimationFrame(tick);
      if (now - looked < PACE || eye.readyState < 2 || eye.currentTime === seen) return;
      looked = now; seen = eye.currentTime;
      try { look(now); } catch { fail('Hand tracking stopped. Start it again.'); }
    };
    void (async () => {
      try {
        const opened = await openCamera(facing);
        if (gone) { closeCamera(opened); return; }
        stream = opened;
        const [track] = stream.getVideoTracks();
        track.addEventListener('ended', () => fail('The camera was turned off.'));
        eye.srcObject = stream;
        await eye.play();
        if (gone) return;
        // Only a camera that says it looks away from you is shown the right way round.
        handStore.set({ phase: 'loading', mirrored: track.getSettings().facingMode !== 'environment' });
        const made = await loadTracker();
        if (gone) { made.close(); return; }
        tracker = made;
        setUnlocked(true);
        handStore.set({ phase: 'on', video: eye, frame: box });
        next = requestAnimationFrame(tick);
      } catch (reason) { fail(reason); }
    })();
    return () => {
      gone = true;
      cancelAnimationFrame(next);
      // Turned off with a piece in the hand: it stays where it was carried to.
      release(true);
      letGo.current = () => false;
      closeCamera(stream);
      tracker?.close();
      eye.srcObject = null;
      setSays('');
      handStore.set({ video: undefined, frame: undefined });
    };
  }, [facing, running]);

  if (phase === 'off') return null;
  return (
    <div ref={frame} className="hand-layer" data-phase={phase}>
      <video ref={video} className="hand-video" playsInline muted aria-hidden="true" />
      <canvas ref={canvas} className="hand-canvas" aria-hidden="true" />
      {phase === 'on' && (
        <div className="hand-bar">
          <p role="status">{says}</p>
          <div>
            <button type="button" aria-pressed={hidden} onClick={() => handStore.set({ hidden: !hidden })}>{hidden ? <Eye size={16} strokeWidth={1.5} aria-hidden="true" /> : <EyeOff size={16} strokeWidth={1.5} aria-hidden="true" />}<span>{hidden ? 'Show my picture' : 'Hide my picture'}</span></button>
            <button type="button" className="hand-flip" onClick={() => handStore.set({ phase: 'starting', facing: facing === 'user' ? 'environment' : 'user' })}><SwitchCamera size={16} strokeWidth={1.5} aria-hidden="true" /><span>Other camera</span></button>
            <button type="button" onClick={stop}><X size={16} strokeWidth={1.5} aria-hidden="true" /><span>Stop camera</span></button>
          </div>
        </div>
      )}
      {(phase === 'starting' || phase === 'loading') && (
        <div className="hand-wait"><p role="status"><Loader2 size={16} className="tower-spin" aria-hidden="true" />{phase === 'starting' ? 'Waiting for the camera…' : 'Loading hand tracking, about 22 MB the first time…'}</p><button type="button" onClick={stop}>Cancel</button></div>
      )}
      {(phase === 'intro' || phase === 'error') && (
        <div className="hand-card" role="dialog" aria-labelledby="hand-title">
          <h4 id="hand-title">Move things with your hand</h4>
          {error && <p className="hand-error" role="alert">{error}</p>}
          <ul>{GESTURES.map(({ Icon, does, means }) => <li key={does}><Icon size={18} strokeWidth={1.5} aria-hidden="true" /><span>{does}</span><b>{means}</b></li>)}</ul>
          <p>Furniture, kitchen and bathroom all unlock. The camera picture stays on this device. Nothing is recorded or sent.</p>
          <div className="hand-actions">
            <button ref={go} type="button" className="is-main" onClick={() => handStore.set({ phase: 'starting', error: undefined })}><Camera size={16} strokeWidth={1.5} aria-hidden="true" />{phase === 'error' ? 'Start again' : 'Start camera'}</button>
            <button type="button" onClick={stop}>Not now</button>
          </div>
        </div>
      )}
    </div>
  );
}
