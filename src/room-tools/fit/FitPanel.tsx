import { useMemo, useState, type PointerEvent } from 'react';
import type { ToolContext } from '../contract';
import { checkPiece, findSpot, type Piece, type RoomGrid, WALL } from './grid';
import { movePiece, useFit } from './store';
import { LIMIT, METRES, typedSize, verdictText } from './words';

const PRESETS = [
  { label: 'Mini fridge', w: 19, d: 20.5, h: 33.5 },
  { label: 'Futon', w: 72, d: 35, h: 32 },
  { label: 'TV stand', w: 44, d: 16, h: 24 },
];
const DIMENSIONS = [['w', 'Width'], ['d', 'Depth'], ['h', 'Height']] as const;

function floorPaths(grid: RoomGrid) {
  const floor: string[] = [], solids: string[] = [];
  for (let z = 0; z < grid.nz; z++) {
    for (let x = 0; x < grid.nx; x++) {
      const cell = z * grid.nx + x;
      const base = cell * grid.ny;
      const segment = `M${x} ${z}h1v1h-1z`;
      if (grid.floor[cell]) floor.push(segment);
      for (let y = 1; y < Math.min(grid.ny, 22); y++) {
        const box = grid.boxes[base + y];
        if (box & WALL || (grid.floor[cell] && box && y < 12)) { solids.push(segment); break; }
      }
    }
  }
  return [floor.join(''), solids.join('')];
}

function FitMap({ grid, piece, fits }: { grid: RoomGrid; piece: Piece; fits: boolean }) {
  const [floor, solids] = useMemo(() => floorPaths(grid), [grid]);
  const x = (piece.x - grid.x0) / grid.cell, z = (piece.z - grid.z0) / grid.cell;
  const w = piece.w / grid.cell, d = piece.d / grid.cell;
  const place = (event: PointerEvent<SVGSVGElement>) => {
    const inverse = event.currentTarget.getScreenCTM()?.inverse();
    if (!inverse) return;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(inverse);
    movePiece({ x: grid.x0 + grid.cell * Math.min(grid.nx, Math.max(0, point.x)), z: grid.z0 + grid.cell * Math.min(grid.nz, Math.max(0, point.y)) });
  };
  return (
    <svg className="fit-map" viewBox={`0 0 ${grid.nx} ${grid.nz}`} role="group" aria-label="Furniture placement map. Use arrow keys to move the piece." tabIndex={0}
      onPointerDown={(event) => { if (event.button !== 0) return; event.currentTarget.setPointerCapture(event.pointerId); place(event); }}
      onPointerMove={(event) => { if (event.currentTarget.hasPointerCapture(event.pointerId)) place(event); }}
      onKeyDown={(event) => {
        const delta = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
        if (!delta) return;
        event.preventDefault();
        movePiece({ x: Math.min(grid.x0 + grid.nx * grid.cell, Math.max(grid.x0, piece.x + delta[0] * 0.1)), z: Math.min(grid.z0 + grid.nz * grid.cell, Math.max(grid.z0, piece.z + delta[1] * 0.1)) });
      }}>
      <path d={floor} fill="#e9edf2" />
      <path d={solids} fill="#5c6677" />
      <rect x={x - w / 2} y={z - d / 2} width={w} height={d} transform={`rotate(${-piece.yaw * 180 / Math.PI} ${x} ${z})`} fill={fits ? '#157c5c' : '#b72947'} stroke="white" strokeWidth="1" />
    </svg>
  );
}

export default function FitPanel({ roomId, estimate }: ToolContext) {
  const { room, grid, piece } = useFit();
  const [preset, setPreset] = useState('Mini fridge');
  const [sizes, setSizes] = useState(['19', '20.5', '33.5']);
  const verdict = useMemo(() => grid && piece && checkPiece(grid, piece), [grid, piece]);
  const [noSpot, setNoSpot] = useState(false);
  const valid = sizes.every((value) => typedSize(value) !== null);
  function apply(next: string[]) {
    setSizes(next);
    setNoSpot(false);
    const values = next.map(typedSize);
    if (values.every((value) => value !== null)) {
      const [w, d, h] = (values as number[]).map((value) => value * METRES);
      movePiece({ w, d, h });
    }
  }
  return (
    <div className="tool-stack">
      <h5>Will it fit?</h5>
      <p>Drag the piece on the plan or use the arrow keys. Its position updates in the 3D room.</p>
      <label>Furniture
        <select disabled={room !== roomId || !piece} value={preset} onChange={(event) => {
          setPreset(event.target.value);
          const option = PRESETS.find(({ label }) => label === event.target.value);
          if (option) apply([option.w, option.d, option.h].map(String));
        }}>
          {PRESETS.map(({ label }) => <option key={label}>{label}</option>)}<option>Custom</option>
        </select>
      </label>
      <div className="fit-dimensions">
        {DIMENSIONS.map(([key, label], index) => <label key={key}>{label} (in)
          <input type="number" min={LIMIT.min} max={LIMIT.max} step="any" inputMode="decimal" value={sizes[index]} disabled={room !== roomId || !piece} aria-invalid={typedSize(sizes[index]) === null}
            onChange={(event) => { setPreset('Custom'); apply(sizes.map((value, i) => i === index ? event.target.value : value)); }} />
        </label>)}
      </div>
      {room !== roomId || grid === undefined ? <p role="status">Reading the room model…</p>
        : !grid || !piece ? <p role="status">There’s no usable floor surface in this model.</p>
        : <>
          <FitMap grid={grid} piece={piece} fits={Boolean(verdict?.fits)} />
          <div className="tool-actions">
            <button className="tool-button" type="button" onClick={() => { setNoSpot(false); movePiece({ yaw: (piece.yaw + Math.PI / 4) % (Math.PI * 2) }); }}>Rotate 45°</button>
            <button className="tool-button" type="button" disabled={!valid} onClick={() => {
              const spot = findSpot(grid, piece, piece);
              setNoSpot(!spot);
              if (spot) movePiece(spot);
            }}>Find a spot</button>
          </div>
          <p role="status">{!valid ? 'Enter dimensions from 1 to 240 inches.' : noSpot ? 'No clear spot was found.' : verdict?.fits && !grid.entry ? 'No overlap detected. The model has no identifiable entrance.' : verdict ? verdictText(verdict) : null}</p>
        </>}
      <p className="tool-note">{estimate ? 'This room is a floor-plan estimate. ' : ''}Measure the actual room and delivery route before moving furniture.</p>
    </div>
  );
}
