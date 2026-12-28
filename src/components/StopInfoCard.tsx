// Info card for one tour stop: real unit data from src/data/unitDetails.json.
// Every value shows how sure it is (verified / provisional / unknown), quietly.
// Anything no source states reads "unknown". Unplaced items are listed, never placed.
import { X } from 'lucide-react';
import { UNIT_DETAILS } from '../data/unitDetailsRegistry';
import { formatDims, getStopDetails, type DetailStatus } from '../lib/unitDetails';
import type { TourHotspot } from '../lib/tourData';

const STATUS_STYLE: Record<DetailStatus, { mark: string; text: string }> = {
  verified: { mark: 'bg-[#1d1d1f]', text: 'text-[#1d1d1f]' },
  provisional: { mark: 'border border-[#a84a00] bg-transparent', text: 'text-[#1d1d1f]' },
  unknown: { mark: 'bg-[#8e8e93]', text: 'text-[#68686d]' },
};

function Status({ s }: { s: DetailStatus }) {
  const st = STATUS_STYLE[s];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 text-[0.6875rem] ${st.text}`} data-status={s}>
      <span className={`h-1.5 w-1.5 rounded-full ${st.mark}`} aria-hidden="true" />
      {s}
    </span>
  );
}

const m = (n: number) => n.toFixed(2);

export function StopInfoCard({ sceneId, stop, onClose, className = '', style }: {
  sceneId: string;
  stop: TourHotspot;
  onClose: () => void;
  className?: string;
  style?: React.CSSProperties;
}) {
  const unit = UNIT_DETAILS.units[sceneId];
  const d = getStopDetails(UNIT_DETAILS, sceneId, stop.id);
  const title = d?.room ?? stop.title.replace(/^\d+\s·\s/, '');

  return (
    <section
      className={`flex flex-col overflow-hidden rounded-[16px] bg-[#ffffff] text-[#1d1d1f] shadow-[0_1px_2px_rgba(0,0,0,0.08),0_12px_32px_rgba(0,0,0,0.22)] ${className}`}
      style={style}
      aria-labelledby="stop-card-title"
      data-testid="hotspot-card"
    >
      <header className="flex items-start justify-between gap-2 border-b border-[#e5e5ea] px-4 pb-2.5 pt-3">
        <div className="min-w-0">
          {unit && (
            <p className="text-[0.6875rem] font-medium text-[#a84a00]">
              {unit.unit}{unit.drawingType ? ` · ${unit.drawingType.toLowerCase()}` : ''}{unit.drawingTag ? ` · drawing ${unit.drawingTag}` : ''}
            </p>
          )}
          <h3 id="stop-card-title" className="text-[0.9375rem] font-semibold leading-snug">{title}</h3>
          {d?.roomSize && (
            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[0.75rem] text-[#515154]">
              <span className="tabular-nums">Room {m(d.roomSize.m[0])} × {m(d.roomSize.m[1])} m</span>
              <Status s={d.roomSize.status} />
            </p>
          )}
        </div>
        <button type="button" onClick={onClose} aria-label="Close info card"
          className="-mr-2 -mt-1 grid h-11 w-11 shrink-0 place-items-center rounded-full text-[#515154] hover:bg-[#f2f2f4] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#a84a00]">
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-3 pt-2 text-[0.8125rem]">
        {!d ? (
          <p className="py-2 text-[#515154]">{stop.description || 'No unit details are recorded for this stop yet.'}</p>
        ) : (
          <>
            <dl className="py-1">
              <dt className="text-[0.6875rem] font-medium text-[#68686d]">Flooring</dt>
              <dd className="flex items-start justify-between gap-3">
                <span>{d.flooring.value}</span>
                <Status s={d.flooring.status} />
              </dd>
            </dl>
            <h4 className="mt-2 text-[0.6875rem] font-medium text-[#68686d]">In this room</h4>
            <ul className="divide-y divide-[#e5e5ea]" data-testid="stop-items">
              {d.items.map((it) => (
                <li key={it.id} className="py-2">
                  <div className="flex items-start justify-between gap-3">
                    <p className="font-medium leading-snug">{it.qty > 1 && <span className="tabular-nums text-[#515154]">{it.qty} × </span>}{it.name}</p>
                    <Status s={it.size.status} />
                  </div>
                  <p className="tabular-nums text-[0.75rem] text-[#515154]">{formatDims(it.size)}</p>
                  <p className="flex items-start justify-between gap-3 text-[0.75rem] text-[#515154]">
                    <span>Finish: {it.finish.value}</span>
                    {it.finish.status !== it.size.status && <Status s={it.finish.status} />}
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}
        {unit && unit.unplaced.length > 0 && (
          <p className="mt-2 border-t border-[#e5e5ea] pt-2 text-[0.75rem] text-[#68686d]" data-testid="stop-unplaced">
            Not placed in the scan: {unit.unplaced.map((u) => u.name).join(', ')}. No source gives their position or size.
          </p>
        )}
        <p className="mt-2 text-[0.6875rem] text-[#68686d]">Sizes are W × D × H. “?” means no source gives that dimension.</p>
      </div>
    </section>
  );
}
