import type { ExploreMode } from '../lib/journey';

export function ExploreControls({ mode, onMode, progress, onProgress, stopLabel, reduced }: {
  mode: ExploreMode; onMode: (mode: ExploreMode) => void; progress: number;
  onProgress: (progress: number) => void; stopLabel: string; reduced: boolean;
}) {
  return <div className="absolute left-3 top-[112px] z-[25] max-w-[calc(100vw-24px)] rounded-[16px] bg-[#1d1d1f]/75 backdrop-blur-xl p-2 text-[#f5f5f7] md:left-6" data-testid="explore-controls">
    <div role="group" aria-label="Exploration mode" className="flex gap-1">
      {(['guided', 'scroll', 'free'] as const).map((value) => <button type="button" key={value} aria-pressed={mode === value} onClick={() => onMode(value)} data-testid={`explore-${value}`}
        className={`min-h-11 rounded-full px-3 text-xs font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#ffffff] ${mode === value ? 'bg-[#ffffff] text-[#1d1d1f]' : 'hover:bg-white/10'}`}>
        {value === 'guided' ? 'Guided' : value === 'scroll' ? 'Scroll to explore' : 'Free explore'}
      </button>)}
    </div>
    {mode === 'scroll' && <div className="px-2 pb-1 pt-2">
      <label className="flex items-center justify-between gap-3 text-[11px]" htmlFor="room-journey-progress"><span>{stopLabel || 'Room journey'}</span><span>{Math.round(progress * 100)}%</span></label>
      <input id="room-journey-progress" className="min-h-11 w-full accent-[#ffffff]" type="range" min={0} max={1000} value={Math.round(progress * 1000)} onChange={(e) => onProgress(Number(e.target.value) / 1000)} aria-valuetext={`${Math.round(progress * 100)} percent, ${stopLabel}`} />
      <p className="max-w-[270px] text-[11px] leading-relaxed text-[#f5f5f7]/80">{reduced ? 'Reduced motion: scroll or use the slider to change stops without camera travel.' : 'Scroll or swipe upward on the scene. Reverse to go back. You can also use the slider.'}</p>
    </div>}
    {mode === 'guided' && <p className="max-w-[270px] px-2 pb-1 pt-2 text-[11px] text-[#f5f5f7]/80">{reduced ? 'Use Previous and Next to visit each stop.' : 'Use Play for the guided journey, or choose a stop.'}</p>}
  </div>;
}
