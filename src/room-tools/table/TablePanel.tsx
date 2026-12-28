import { useEffect, useRef, useState } from 'react';
import type { ToolContext } from '../contract';

export default function TablePanel({ glbUrl, estimate }: ToolContext) {
  const [quickLook] = useState(() => document.createElement('a').relList.supports('ar'));
  const [android] = useState(() => /Android/i.test(navigator.userAgent));
  const [file, setFile] = useState<string>();
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const active = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  useEffect(() => () => { if (file) URL.revokeObjectURL(file); }, [file]);

  async function prepare() {
    setWorking(true); setError('');
    try {
      const [{ GLTFLoader }, { MeshoptDecoder }, { USDZExporter }] = await Promise.all([
        import('three/examples/jsm/loaders/GLTFLoader.js'),
        import('three/examples/jsm/libs/meshopt_decoder.module.js'),
        import('three/examples/jsm/exporters/USDZExporter.js'),
      ]);
      const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(glbUrl);
      scene.traverse((object) => { if (/backdrop|ground_plane/i.test(object.name)) object.visible = false; });
      const bytes = await new USDZExporter().parseAsync(scene);
      if (active.current) setFile(URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'model/vnd.usdz+zip' })));
    } catch {
      if (active.current) setError('The AR model could not be prepared. You can still orbit the room above.');
    } finally {
      if (active.current) setWorking(false);
    }
  }

  const url = new URL(glbUrl, location.href).href;
  const intent = `intent://arvr.google.com/scene-viewer/1.0?file=${encodeURIComponent(url)}&mode=ar_preferred#Intent;scheme=https;package=com.google.android.googlequicksearchbox;S.browser_fallback_url=${encodeURIComponent(location.href)};end;`;
  return (
    <div className="tool-stack">
      <h5>Room on your table</h5>
      <p>{quickLook || android ? 'Point the camera at a flat surface, then pinch to resize the room.' : 'Open this room on an AR-compatible iPhone, iPad or Android phone. You can orbit the 3D room here.'}</p>
      <div className="tool-actions">
        {quickLook && (file
          ? <a className="tool-button is-main ar-launch" rel="ar" href={file} aria-label="Place room in AR"><img className="sr-only" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" alt="Place room in AR" /></a>
          : <button type="button" className="tool-button is-main" disabled={working} onClick={() => void prepare()}>{working ? 'Preparing room…' : 'Prepare AR model'}</button>)}
        {android && <a className="tool-button is-main" href={intent}>Open in AR</a>}
      </div>
      {error && <p role="alert">{error}</p>}
      {estimate && <p className="tool-note">This is a plan-based layout estimate.</p>}
    </div>
  );
}
