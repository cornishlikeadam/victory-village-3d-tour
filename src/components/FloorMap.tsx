import type { TourFloor, TourItem } from '../data/tour3dPlan';
import type { TourItemProgress } from '../lib/tour3d';
import { itemComplete } from '../lib/tour3d';

/**
 * Floor plan (block plan from the architect sheet positions): a cream plate with
 * corridor bands, labeled apartment/common-room rectangles sized by type, and
 * stair/elevator cores. Completion tints a room green; selection outlines amber.
 */
const W = 1000;

export function itemTitle(item: TourItem): string {
  return item.kind === 'unit' ? `Room ${item.id}` : item.number ? `${item.name ?? 'Room'} ${item.number}` : (item.name ?? item.id);
}

function boxFor(item: TourItem, floor: TourFloor): { w: number; h: number; horizontal: boolean } {
  const sx = W / floor.widthFt;
  const sy = (W / floor.aspect) / floor.depthFt;
  let wFt = 26;
  let hFt = 20;
  switch (item.kind) {
    case 'unit': {
      const t = item.planType ?? '';
      if (t.includes('4 BED')) { wFt = 34; hFt = 26; }
      else if (t.includes('2 BED')) { wFt = 26; hFt = 22; }
      else if (t.includes('STUDIO')) { wFt = 22; hFt = 20; }
      else { wFt = 28; hFt = 22; }
      break;
    }
    case 'scan': wFt = 26; hFt = 18; break;
    case 'hallway': wFt = 34; hFt = 9; break;
    case 'staff': wFt = 18; hFt = 14; break;
    case 'plan': wFt = 14; hFt = 12; break;
    case 'stair': wFt = 16; hFt = 16; break;
    case 'elevator': wFt = 14; hFt = 14; break;
  }
  return { w: wFt * sx, h: hFt * sy, horizontal: true };
}

export interface MapMarker {
  count: number;
  tone: 'high' | 'medium' | 'low' | 'done';
}

export function FloorMap({
  floor,
  selectedId,
  progress,
  modelDone,
  onSelect,
  markers,
}: {
  floor: TourFloor;
  selectedId: string | null;
  progress: Record<string, TourItemProgress>;
  modelDone: (item: TourItem) => boolean;
  onSelect: (id: string) => void;
  /** Optional maintenance blips keyed by item id (the map is one floor). */
  markers?: Record<string, MapMarker>;
}) {
  const H = Math.round(W / floor.aspect);
  const items = [...floor.units, ...floor.spaces, ...floor.vertical];
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

  // Corridor orientation: along the direction to the nearest other corridor segment.
  const hallways = items.filter((i) => i.kind === 'hallway');
  const isHorizontal = (item: TourItem) => {
    let best: { d: number; dx: number; dy: number } | null = null;
    for (const other of hallways) {
      if (other.id === item.id) continue;
      const dx = other.x - item.x;
      const dy = other.y - item.y;
      const d = dx * dx + dy * dy;
      if (!best || d < best.d) best = { d, dx, dy };
    }
    return !best || Math.abs(best.dx) >= Math.abs(best.dy);
  };

  const placed = items.map((item) => {
    const { w, h } = boxFor(item, floor);
    const horizontal = item.kind === 'hallway' ? isHorizontal(item) : true;
    const bw = horizontal ? w : h;
    const bh = horizontal ? h : w;
    const cx = clamp(item.x * W, bw / 2 + 14, W - bw / 2 - 14);
    const cy = clamp(item.y * H, bh / 2 + 14, H - bh / 2 - 14);
    const selected = item.id === selectedId;
    const complete = itemComplete(item, floor.level, progress[item.id], modelDone(item)) || progress[item.id]?.skip === true;
    return { item, x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh, selected, complete };
  });

  const drawOrder = [...placed.filter((p) => p.item.kind === 'hallway'), ...placed.filter((p) => p.item.kind !== 'hallway')];
  const label = (p: (typeof placed)[number]) => {
    const { item } = p;
    if (item.kind === 'unit') return { main: item.id, sub: item.planType };
    if (item.kind === 'stair') return { main: 'STAIR' };
    if (item.kind === 'elevator') return { main: 'ELEV' };
    return { main: item.number ?? item.name ?? '', sub: undefined };
  };

  return (
    <div>
      <div className="overflow-x-auto">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full min-w-[680px] rounded-[10px] border hairline-border"
        role="group"
        aria-label={`${floor.building === 'sail' ? 'Sail' : 'Surf'} floor ${floor.level} plan`}
      >
        <rect x={10} y={10} width={W - 20} height={H - 20} rx={14} fill="#ffffff" stroke="#d2d2d7" strokeWidth={2.5} />
        {Array.from({ length: Math.floor(W / 50) - 1 }, (_, i) => (
          <line key={`v${i}`} x1={50 + i * 50} y1={12} x2={50 + i * 50} y2={H - 12} stroke="#f0f0f2" strokeWidth={1} />
        ))}
        {Array.from({ length: Math.floor(H / 50) - 1 }, (_, i) => (
          <line key={`h${i}`} x1={12} y1={50 + i * 50} x2={W - 12} y2={50 + i * 50} stroke="#f0f0f2" strokeWidth={1} />
        ))}
        {drawOrder.map((p) => {
          const { item } = p;
          const txt = label(p);
          const fill = item.kind === 'hallway' ? '#e8e8ed' : p.complete && !p.selected ? '#e3f7e8' : '#ffffff';
          return (
            <g key={item.id} data-map-item={item.id} data-selected={p.selected ? 'true' : 'false'}>
              <title>{itemTitle(item)}</title>
              {p.selected && <rect x={p.x - 6} y={p.y - 6} width={p.w + 12} height={p.h + 12} rx={8} fill="none" stroke="#ff9500" strokeWidth={3} strokeDasharray="8 5" />}
              <rect x={p.x} y={p.y} width={p.w} height={p.h} rx={5} fill={fill} stroke={p.selected ? '#ff9500' : '#8e8e93'} strokeWidth={p.selected ? 3.5 : 1.8} />
              {p.complete && <circle cx={p.x + p.w - 9} cy={p.y + 9} r={5.5} fill="#248a3d" stroke="#ffffff" strokeWidth={1.5} />}
              {txt.main && p.w >= 44 && (
                <>
                  <text x={p.x + p.w / 2} y={p.y + p.h / 2 + (txt.sub ? 0 : 5)} textAnchor="middle" fontSize={item.kind === 'unit' ? 16 : 12.5} fontWeight={600} fill="#1d1d1f">{txt.main}</text>
                  {txt.sub && p.h >= 34 && <text x={p.x + p.w / 2} y={p.y + p.h / 2 + 17} textAnchor="middle" fontSize={10} letterSpacing={1} fill="#68686d">{txt.sub}</text>}
                </>
              )}
            </g>
          );
        })}
        {placed.map((p) => {
          const marker = markers?.[p.item.id];
          if (!marker) return null;
          const cx = p.x + p.w - 10;
          const cy = p.y + 10;
          const fill = marker.tone === 'high' ? '#e0251b' : marker.tone === 'medium' ? '#b45300' : marker.tone === 'low' ? '#8944ab' : '#248a3d';
          return (
            <g key={`marker-${p.item.id}`} pointerEvents="none" aria-hidden="true" className={marker.tone === 'high' ? 'maint-blip maint-blip--high' : 'maint-blip'}>
              {marker.tone === 'high' && <circle className="maint-ring" cx={cx} cy={cy} r={11} fill="none" stroke={fill} strokeWidth={2} />}
              <circle cx={cx} cy={cy} r={11} fill={fill} stroke="#ffffff" strokeWidth={2.5} />
              {marker.count > 0
                ? <text x={cx} y={cy + 4} textAnchor="middle" fontSize={11} fontWeight={700} fill="#fff">{marker.count}</text>
                : <path d={`M ${cx - 4} ${cy} l 3 3 l 5 -6`} stroke="#fff" strokeWidth={2.4} fill="none" strokeLinecap="round" strokeLinejoin="round" />}
            </g>
          );
        })}
        {placed.map((p) => (
          <rect
            key={`hit-${p.item.id}`}
            x={Math.max(10, p.x - 5)}
            y={Math.max(10, p.y - 5)}
            width={Math.min(W - 20, p.w + 10)}
            height={Math.min(H - 20, p.h + 10)}
            fill="transparent"
            role="button"
            tabIndex={0}
            aria-label={itemTitle(p.item)}
            aria-pressed={p.selected}
            data-map-hit={p.item.id}
            onClick={() => onSelect(p.item.id)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelect(p.item.id);
              }
            }}
            className="map-hit"
            style={{ cursor: 'pointer' }}
          />
        ))}
      </svg>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1" aria-label="Plan legend">
        <span className="inline-flex items-center gap-1.5 text-[0.75rem] text-[rgb(var(--c-a1a1a6))]">
          <span className="inline-block h-2.5 w-3.5 rounded-[2px] border border-stone-500 bg-white" aria-hidden="true" /> Apartment / room
        </span>
        <span className="inline-flex items-center gap-1.5 text-[0.75rem] text-[rgb(var(--c-a1a1a6))]">
          <span className="inline-block h-2.5 w-3.5 rounded-[2px] border border-stone-400 bg-[rgb(221,213,189)]" aria-hidden="true" /> Corridor
        </span>
        <span className="inline-flex items-center gap-1.5 text-[0.75rem] text-[rgb(var(--c-a1a1a6))]">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-[rgb(22,163,74)]" aria-hidden="true" /> Ready
        </span>
        <span className="inline-flex items-center gap-1.5 text-[0.75rem] text-[rgb(var(--c-a1a1a6))]">
          <span className="inline-block h-2.5 w-3.5 rounded-[2px] border-2 border-dashed border-amber-600" aria-hidden="true" /> Selected
        </span>
      </div>
    </div>
  );
}
