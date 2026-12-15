import { PLANS } from '../data/floorplanRegistry';
import { TOUR_FLOORS } from '../data/tour3dPlan';
import { TOUR, sceneForRoom } from '../data/tourRegistry';
import { readScanTimings } from '../lib/scanTimings';
import { scanBadge } from '../lib/spatialData';

export function DataReport() {
  const timings = readScanTimings();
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
                    <td className="whitespace-nowrap p-3">{scanBadge(scene?.kind) ?? 'Unscanned'}</td>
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
