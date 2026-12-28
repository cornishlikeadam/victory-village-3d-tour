import { createReadStream, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin, type ProxyOptions } from 'vite';
import react from '@vitejs/plugin-react';

// The live suite answers 402, so dev serves room files from a local Suite checkout when one is here.
const LOCAL_ASSET_ROOTS = [
  '/Users/kjcornish/.gemini/antigravity/scratch/victory-village-suite/public',
  '/Users/kjcornish/.t3/scratch/victory-village-suite/public',
];
const LOCAL_TYPES: Record<string, string> = {
  '.glb': 'model/gltf-binary',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

function localRoomAssets(): Plugin {
  return {
    name: 'local-room-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const raw = req.url?.split('?')[0] ?? '';
        if (!raw.startsWith('/renders/') && !raw.startsWith('/films/')) return next();
        let url = raw;
        try { url = decodeURIComponent(raw); } catch { return next(); }
        if (url.includes('..')) return next();
        for (const root of LOCAL_ASSET_ROOTS) {
          const file = path.join(root, url);
          if (!file.startsWith(root) || !existsSync(file) || !statSync(file).isFile()) continue;
          res.setHeader('Content-Type', LOCAL_TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream');
          res.setHeader('Cache-Control', 'no-cache');
          createReadStream(file).pipe(res);
          return;
        }
        next();
      });
    },
  };
}

const LIVE_API = 'https://victory-village-suite.vercel.app';

// Local runs read the live room records through this proxy, which forwards GET only. Saving a tick
// does not come this way: it posts to VITE_SUITE_URL and needs the edit key.
// When the live API is down (it answers 402 while the hosting account is disabled) the app gets the
// API's own "nothing saved yet" reply, so local work carries on; the real status is printed here.
let reported = '';
const report = (why: string) => {
  if (why !== reported) console.warn(`[tour] Live room records unavailable (${why}). Using local data only.`);
  reported = why;
};
const readOnlyLiveApi: Record<string, ProxyOptions> = {
  '/api': {
    target: LIVE_API,
    changeOrigin: true,
    selfHandleResponse: true,
    bypass: (req) => (req.method === 'GET' ? undefined : false),
    configure: (proxy) => {
      proxy.on('proxyRes', (upstream, _req, res) => {
        const status = upstream.statusCode ?? 502;
        if (status < 400) {
          res.writeHead(status, upstream.headers);
          upstream.pipe(res);
          return;
        }
        upstream.resume();
        report(`HTTP ${status}`);
        res.writeHead(200, { 'Content-Type': 'application/json', 'X-Live-Api-Status': String(status) });
        res.end('{"exists":false}');
      });
      proxy.on('error', (error, _req, res) => {
        report(error.message);
        if (!('writeHead' in res) || res.headersSent) return;
        res.writeHead(200, { 'Content-Type': 'application/json', 'X-Live-Api-Status': 'unreachable' });
        res.end('{"exists":false}');
      });
    },
  },
};

// Project Pages lives at /victory-village-3d-tour/. Local builds stay at /.
// This glass edition is published beside the original, at /victory-village-3d-tour/glass/, and
// reads the room files the original already serves (VITE_ASSET_BASE, set by npm run build:pages).
const base = process.env.GITHUB_PAGES === 'true' ? '/victory-village-3d-tour/glass/' : '/';

export default defineConfig({
  base,
  plugins: [react(), localRoomAssets()],
  server: {
    port: 3457,
    host: true,
    proxy: readOnlyLiveApi,
  },
  preview: {
    proxy: readOnlyLiveApi,
  },
});
