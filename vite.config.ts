import { defineConfig, type ProxyOptions } from 'vite';
import react from '@vitejs/plugin-react';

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

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3457,
    host: true,
    proxy: readOnlyLiveApi,
  },
  preview: {
    proxy: readOnlyLiveApi,
  },
});
