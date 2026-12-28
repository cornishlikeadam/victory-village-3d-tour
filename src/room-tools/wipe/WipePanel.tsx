import { useEffect, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { splitHash } from '../../finish-studio/state';
import { sceneForRoom } from '../../data/tourRegistry';
import type { ToolContext } from '../contract';

export default function WipePanel({ roomId, poster, plan, estimate }: ToolContext) {
  const comparison = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (new URLSearchParams(splitHash(window.location.hash).query).get('tool') === 'wipe') {
      comparison.current?.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
  }, []);
  const [split, setSplit] = useState(50);
  const [photo, setPhoto] = useState<string>();
  const [error, setError] = useState('');
  const [planFailed, setPlanFailed] = useState(false);
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo); }, [photo]);

  const scan = sceneForRoom(roomId);
  const drawing = planFailed ? undefined : plan;
  const before = drawing ?? poster;
  const after = photo ?? (drawing ? poster : undefined);
  const beforeLabel = drawing ? '2D plan' : estimate ? 'Layout estimate' : 'Room model';
  const afterLabel = photo ? 'Your photo' : '3D render';

  return (
    <div className="tool-stack" ref={comparison}>
      <h5>Before and after</h5>
      <div className="wipe-preview">
        {before && <img src={before} alt={beforeLabel} onError={drawing ? () => setPlanFailed(true) : undefined} />}
        {after && <>
          <img src={after} alt={afterLabel} style={{ clipPath: `inset(0 0 0 ${split}%)` }} onError={photo ? () => { setPhoto(undefined); setError('This image could not be opened. Try a JPEG or PNG.'); } : undefined} />
          <span className="wipe-line" style={{ left: `${split}%` }} aria-hidden="true"><span>↔</span></span>
          <input type="range" min="0" max="100" value={split} aria-label="Before and after comparison" aria-valuetext={`${split}% ${beforeLabel}, ${100 - split}% ${afterLabel}`} onChange={(event) => setSplit(event.currentTarget.valueAsNumber)} />
        </>}
      </div>
      <div className="wipe-labels"><span>{beforeLabel}</span>{after && <span>{afterLabel}</span>}</div>
      <p>{after ? 'Slide to compare the two views.' : 'Add a photo of the finished room to compare it with the model.'} {drawing && !photo && 'Both views show the layout on file.'}</p>
      <div className="tool-actions">
        <label className="tool-button upload-button"><Upload size={16} aria-hidden="true" />{photo ? 'Replace photo' : 'Add finished-room photo'}
          <input type="file" accept="image/*" aria-label="Choose a finished-room photo" onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (!file) return;
            if (!file.type.startsWith('image/') || file.size > 25 * 1024 * 1024) {
              setError('Choose an image smaller than 25 MB.');
              return;
            }
            setPhoto(URL.createObjectURL(file)); setError(''); setSplit(50);
          }} />
        </label>
        {photo && <button type="button" className="tool-button" onClick={() => { setPhoto(undefined); setError(''); }}>Remove photo</button>}
        {scan && <a className="tool-button" href={`#/tour/${scan.id}`}>Open captured scan</a>}
      </div>
      {error && <p role="alert">{error}</p>}
      {photo && <p className="tool-note">Your photo stays in this comparison until you leave it.</p>}
    </div>
  );
}
