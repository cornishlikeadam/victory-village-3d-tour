// Usage: npm run check:splat-url [-- <url> [more urls]]
// With no URLs, checks every unique URL in src/data/splats.json.
// HEADs each splat URL and prints what the viewer needs: status, size, type, CORS and Range support.
import { readFileSync } from 'node:fs';
let urls = process.argv.slice(2);
if (!urls.length) {
  const registry = JSON.parse(readFileSync(new URL('../src/data/splats.json', import.meta.url), 'utf8'));
  urls = [...new Set(Object.values(registry).filter((v) => v && typeof v === 'object').map((v) => v.url).filter(Boolean))];
}
let bad = 0;
for (const url of urls) {
  // 1-byte Range GET: HEAD responses from Blob omit content-length/accept-ranges here.
  const res = await fetch(url, { method: 'GET', headers: { Origin: 'https://victory-village-3d-tour.vercel.app', Range: 'bytes=0-0' } });
  const h = (k) => res.headers.get(k) ?? '(missing)';
  const total = (res.headers.get('content-range') ?? '').split('/').pop();
  const ok = (res.ok || res.status === 206) && url.startsWith('https://') && h('access-control-allow-origin') !== '(missing)';
  if (!ok) bad++;
  console.log(`${ok ? 'OK  ' : 'FAIL'} ${url}\n  status ${res.status} | size ${total && total !== '*' ? `${total} (${(+total / 1e6).toFixed(2)} MB)` : '(not sent; the loader falls back to sizeMB, labeled approximate)'} | content-type ${h('content-type')}\n  access-control-allow-origin ${h('access-control-allow-origin')} | accept-ranges ${h('accept-ranges')} | cache-control ${h('cache-control')}`);
  await res.body?.cancel().catch(() => {});
}
process.exit(bad ? 1 : 0);
