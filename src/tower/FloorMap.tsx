// A small plan of one floor: halls, rooms and shared places, with whatever the page wants marked on it.
import { memo } from 'react';
import type { FloorLayout } from './layout';
import { boundsOf, type PlacedCommon, type Rect } from './commons';

const FILL: Partial<Record<PlacedCommon['group'], string>> = { lobby: '#d8b98a', room: '#b7a5d6', outside: '#cfdcc5', stairs: '#c9c5be' };
const box = (r: Rect) => ({ x: r.x0, y: r.z0, width: r.x1 - r.x0, height: r.z1 - r.z0 });

export const MiniMap = memo(function MiniMap({ floor, hallWidth, active, onPlace, children }: { floor: FloorLayout; hallWidth: number; active?: string; onPlace?: (id: string) => void; children?: React.ReactNode }) {
  const b = boundsOf([...floor.outline, ...floor.commons.flatMap((c) => c.rects.flatMap((r): [number, number][] => [[r.x0, r.z0], [r.x1, r.z1]]))]);
  const half = hallWidth / 2;
  return (
    <svg className="mini-map" viewBox={`${b.x0 - 1} ${b.z0 - 1} ${b.x1 - b.x0 + 2} ${b.z1 - b.z0 + 2}`} role="img" aria-label={`Plan of floor ${floor.level}`}>
      {floor.commons.filter((c) => c.outdoor).map((c) => c.rects.map((r, i) => <rect key={`${c.id}${i}`} {...box(r)} fill={active === c.id ? '#8fc07a' : c.kind === 'parking' || c.kind === 'drive' ? '#d5d5d8' : FILL.outside} onClick={onPlace && (() => onPlace(c.id))} />))}
      {floor.rooms.map((r) => <rect key={r.id} x={r.x - r.width / 2} y={r.z - r.depth / 2} width={r.width} height={r.depth} fill="#ebebee" stroke="#c7c7cc" strokeWidth={0.25} />)}
      {floor.halls.map(([p, q], i) => <rect key={i} x={Math.min(p[0], q[0]) - half} y={Math.min(p[1], q[1]) - half} width={Math.abs(p[0] - q[0]) + hallWidth} height={Math.abs(p[1] - q[1]) + hallWidth} fill="#f3e4c8" />)}
      {floor.links.map((r, i) => <rect key={`l${i}`} {...box(r)} fill="#f3e4c8" />)}
      {floor.commons.filter((c) => !c.outdoor).map((c) => c.rects.map((r, i) => <rect key={`${c.id}${i}`} {...box(r)} fill={active === c.id ? '#8944ab' : FILL[c.group]} onClick={onPlace && c.walkable ? () => onPlace(c.id) : undefined} />))}
      {children}
    </svg>
  );
});
