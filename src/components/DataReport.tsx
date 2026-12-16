import { PLANS } from '../data/floorplanRegistry';
import { TOUR_FLOORS } from '../data/tour3dPlan';
import { TOUR, sceneForRoom } from '../data/tourRegistry';
import { readScanTimings } from '../lib/scanTimings';
import { scanBadge } from '../lib/spatialData';

export function DataReport() {
  const timings = readScanTimings();
  const smoothedScene = sceneForRoom('sail-2106');
  const rooms = TOUR_FLOORS.flatMap((floor) => floor.units.map((unit) => ({
    label: `${floor.building === 'sail' ? 'Sail' : 'Surf'} ${unit.number ?? unit.id}`,
    key: `${floor.building}-${unit.id}`,
  })));

  return (
    <div data-theme="studio" className="min-h-dvh px-4 py-6 sm:px-8">
      <main className="mx-auto max-w-6xl space-y-5">
        <nav aria-label="Report navigation"><a className="st-pill" href="#/studio">Spatial Studio</a></nav>
        <h1 className="text-2xl font-semibold">Scan data &amp; reporting</h1>
        <p className="text-sm">First-frame times are the latest measurements from this browser. Unplaced features reflect the published plan records.</p>
        {smoothedScene?.smoothing && (
          <section aria-labelledby="smoothed-heading" className="rounded-xl border border-[var(--st-hair)] bg-[var(--st-surface)] p-4">
            <h2 id="smoothed-heading" className="text-lg font-semibold">Sail 2106 — point-cloud splat versions</h2>
            <p className="mt-1 text-sm text-[var(--st-text-2)]">
              Both files are conversions of the same 7 Dec 2026 Polycam LiDAR point cloud — neither is a trained
              Gaussian splat, so both are labeled <strong>Point-cloud scan</strong>, never PHOTOREAL. PHOTOREAL is
              reserved for a trained capture (e.g. a future Scaniverse/Brush export dropped in as a new file).
            </p>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead><tr>{['Version', 'Points', 'File size', 'Scale rule', 'Opacity'].map((n) => <th key={n} scope="col" className="p-2 font-medium">{n}</th>)}</tr></thead>
                <tbody>
                  <tr className="border-t border-[var(--st-hair)]">
                    <td className="p-2 font-medium">Raw (v1)</td>
                    <td className="p-2 tabular-nums">{(smoothedScene.splatCount ?? 0).toLocaleString('en-US')}</td>
                    <td className="p-2 tabular-nums">{smoothedScene.sizeMB.toFixed(2)} MB</td>
                    <td className="p-2">Uniform 0.005 m per point (median neighbour spacing 0.012 m — gaps read as speckle)</td>
                    <td className="p-2 tabular-nums">0.92</td>
                  </tr>
                  <tr className="border-t border-[var(--st-hair)]">
                    <td className="p-2 font-medium">Smoothed</td>
                    <td className="p-2 tabular-nums">{(smoothedScene.smoothedSplatCount ?? 0).toLocaleString('en-US')}</td>
                    <td className="p-2 tabular-nums">{(smoothedScene.smoothedSizeMB ?? 0).toFixed(2)} MB</td>
                    <td className="p-2">{smoothedScene.smoothing.scaleRule}</td>
                    <td className="p-2 tabular-nums">0.70</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-sm text-[var(--st-text-2)]">
              Smoothing pipeline: statistical outlier removal dropped {smoothedScene.smoothing.outliersRemoved.toLocaleString('en-US')} points
              (mean distance to 16 neighbours above mean + 2σ); crop to the traced 2106 footprint + 0.15 m removed{' '}
              {smoothedScene.smoothing.cropped.toLocaleString('en-US')} more; {smoothedScene.smoothing.voxelCm} cm voxel merge. Median
              per-splat scale after spacing-based sizing: 0.022 m. The Raw file is untouched and remains the A/B baseline.
            </p>
          </section>
        )}
        <section aria-labelledby="fair-heading" className="rounded-xl border border-[var(--st-hair)] bg-[var(--st-surface)] p-4">
          <h2 id="fair-heading" className="text-lg font-semibold">Fair speed check — production vs reference tour (16 Dec 2026)</h2>
          <p className="mt-1 text-sm text-[var(--st-text-2)]">
            Cold-cache fresh contexts, 3 runs each, median reported, same machine and network.
            Desktop 1440×900 unthrottled; phone 390×844 with 1.6 Mbps / 150 ms throttling (QUIC disabled).
            First pixels: our in-page first-frame timer vs their screencast brightness jump.
            Our mobile figure includes the one-tap Load-scan gate under throttling.
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr>{['', 'First pixels', 'Total transferred', 'Requests', 'Flight', 'FPS (page)'].map((n) => <th key={n} scope="col" className="p-2 font-medium">{n}</th>)}</tr></thead>
              <tbody>
                <tr className="border-t border-[var(--st-hair)]">
                  <td className="p-2 font-medium" colSpan={6}>Ours — victory-village-3d-tour.vercel.app (Sail 2106)</td>
                </tr>
                <tr>
                  <td className="p-2">Desktop</td>
                  <td className="p-2 tabular-nums">3.04 s</td>
                  <td className="p-2 tabular-nums">7.35 MB</td>
                  <td className="p-2 tabular-nums">19</td>
                  <td className="p-2 tabular-nums">1.38 s</td>
                  <td className="p-2 tabular-nums">60</td>
                </tr>
                <tr>
                  <td className="p-2">Phone (4G throttle)</td>
                  <td className="p-2 tabular-nums">37.3 s</td>
                  <td className="p-2 tabular-nums">7.35 MB</td>
                  <td className="p-2 tabular-nums">18</td>
                  <td className="p-2 tabular-nums">~1.3 s</td>
                  <td className="p-2 tabular-nums">60</td>
                </tr>
                <tr className="border-t border-[var(--st-hair)]">
                  <td className="p-2 font-medium" colSpan={6}>Reference tour — studio.realhorizons.ai (Blue Tokai)</td>
                </tr>
                <tr>
                  <td className="p-2">Desktop</td>
                  <td className="p-2 tabular-nums">3.64 s</td>
                  <td className="p-2 tabular-nums">20.37 MB</td>
                  <td className="p-2 tabular-nums">163</td>
                  <td className="p-2 tabular-nums">2.05 s</td>
                  <td className="p-2 tabular-nums">60</td>
                </tr>
                <tr>
                  <td className="p-2">Phone (4G throttle)</td>
                  <td className="p-2 tabular-nums">88.7 s</td>
                  <td className="p-2 tabular-nums">19.33 MB</td>
                  <td className="p-2 tabular-nums">162</td>
                  <td className="p-2 tabular-nums">2.05 s</td>
                  <td className="p-2 tabular-nums">60</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-sm text-[var(--st-text-2)]">
            Their mobile loader stays black until the 16.5 MB splat finishes downloading (no progressive paint);
            ours loads the whole 7.08 MB scan before first frame, hence 37 s at 1.6 Mbps. FPS here counts page
            frames over 5 s idle (not GPU render frames).
          </p>
        </section>
        <div className="overflow-x-auto rounded-xl border border-[var(--st-hair)] bg-[var(--st-surface)]">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Capture status, verification and performance by room</caption>
            <thead className="bg-[var(--st-surface-2)]">
              <tr>{['Room', 'Scan', 'Splats', 'File size', 'First frame', 'Saved stops', 'Unplaced', 'Last verified'].map((name) => (
                <th key={name} scope="col" className="whitespace-nowrap p-3">{name}</th>
              ))}</tr>
            </thead>
            <tbody>
              {rooms.map(({ label, key }) => {
                const scene = sceneForRoom(key);
                const plan = PLANS.find((p) => p.id === key);
                const time = timings[key];
                const unknown = plan?.pois.filter((p) => p.placed === false).map((p) => p.label).join(', ');
                return (
                  <tr key={key} className="border-t border-[var(--st-hair)] align-top">
                    <th scope="row" className="whitespace-nowrap p-3 font-medium">{scene ? <a className="st-pill" href={`#/tour/${scene.id}`}>{label}</a> : label}</th>
                    <td className="whitespace-nowrap p-3">{scene?.splatKind === 'pointcloud' ? 'Point-cloud scan' : (scanBadge(scene?.kind) ?? 'Unscanned')}</td>
                    <td className="p-3">{scene?.splatCount?.toLocaleString('en-US') ?? '—'}</td>
                    <td className="whitespace-nowrap p-3">{scene ? `${scene.sizeMB.toFixed(2)} MB` : '—'}</td>
                    <td className="whitespace-nowrap p-3">{time ? `${(time.ms / 1000).toFixed(2)} s` : 'Unmeasured'}</td>
                    <td className="p-3">{scene ? TOUR.hotspots.filter((h) => h.sceneId === scene.id).length : '—'}</td>
                    <td className="p-3">{unknown || '—'}</td>
                    <td className="whitespace-nowrap p-3">{scene?.lastVerified ?? 'Unknown'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </main>
    </div>
  );
}
